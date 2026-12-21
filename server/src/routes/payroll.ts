import { Router } from 'express';
import {
  compareMonth,
  DEFAULT_ORGANIZATION_NAME,
  idSchema,
  isAdminRole,
  monthOf,
  monthRange,
  monthYearSchema,
  paiseToRupeesString,
  payPeriods,
  payrollGenerateSchema,
  prevMonth,
  todayISO,
  type MonthPayrollStatus,
  type PayrollDto,
  type PayrollListResponse,
  type PayrollStatus,
  type PayslipResponse,
  type SessionUser,
} from '@ems/shared';
import { prisma } from '../db';
import { config } from '../config';
import { badRequest, conflict, forbidden, notFound } from '../errors';
import { asyncHandler, parse } from '../middleware/common';
import { adminOnly, organizationScope, requireAuth, requireOrganization, superOnly } from '../middleware/auth';
import { calculatePayroll, carryForwardFrom } from '../lib/payroll';
import { toEmployeeDto, toPayrollDto } from '../lib/serialize';

export const payrollRouter = Router();
payrollRouter.use(requireAuth, requireOrganization);

const include = { employee: { select: { id: true, empCode: true, name: true, organization: true } } } as const;

function monthStatus(rows: Array<{ status: string }>): MonthPayrollStatus {
  if (rows.length === 0) return 'NOT_GENERATED';
  const first = rows[0].status;
  return rows.every((r) => r.status === first) ? (first as PayrollStatus) : 'MIXED';
}

function totals(items: PayrollDto[]): PayrollListResponse['totals'] {
  const t = { presentDays: 0, grossPaise: 0, advanceTotalPaise: 0, carryForwardPaise: 0, netPaise: 0, payablePaise: 0 };
  for (const p of items) {
    t.presentDays += p.presentDays;
    t.grossPaise += p.grossPaise;
    t.advanceTotalPaise += p.advanceTotalPaise;
    t.carryForwardPaise += p.carryForwardPaise;
    t.netPaise += p.netPaise;
    t.payablePaise += p.payablePaise;
  }
  return t;
}

/** Employees only ever see their own finalised (LOCKED/PAID) payslips. */
function visibilityWhere(user: SessionUser) {
  if (isAdminRole(user.role)) return {};
  return { employeeId: user.employeeId ?? -1, status: { in: ['LOCKED', 'PAID'] } };
}

payrollRouter.post(
  '/generate',
  adminOnly,
  asyncHandler(async (req, res) => {
    const input = parse(payrollGenerateSchema, req.body);
    const today = todayISO();
    const custom = input.from && input.to ? { from: input.from, to: input.to } : null;
    if (custom) {
      if (custom.from > custom.to) throw badRequest('From date must not be after the To date');
      if (custom.to > today) throw badRequest('Cannot generate payroll for future dates');
    }
    const startMonth = custom ? { year: Number(custom.from.slice(0, 4)), month: Number(custom.from.slice(5, 7)) } : { year: input.year!, month: input.month! };
    const { year, month } = startMonth;
    if (!custom && compareMonth({ year, month }, monthOf(today)) > 0) throw badRequest('Cannot generate payroll for a future month');

    const { from, to } = custom ?? monthRange(year, month);
    const prev = prevMonth(year, month);
    const employee = organizationScope(req);
    // A custom range is stored under its start month with period index 100 + start day.
    const customIndex = custom ? 100 + Number(custom.from.slice(8, 10)) : 0;
    const endMonth = custom ? monthOf(custom.to) : { year, month };

    const [employees, attendance, advances, existing, nearby] = await Promise.all([
      prisma.employee.findMany({ where: { status: 'ACTIVE', ...employee }, orderBy: { empCode: 'asc' } }),
      prisma.attendance.findMany({ where: { employee, date: { gte: from, lte: to } }, select: { employeeId: true, date: true, status: true } }),
      prisma.advance.findMany({ where: { employee, paidOn: { gte: from, lte: to } }, select: { employeeId: true, paidOn: true, amountPaise: true } }),
      prisma.payroll.findMany({ where: { employee, year, month } }),
      prisma.payroll.findMany({
        where: { employee, OR: [{ year: prev.year, month: prev.month }, { year, month }, { year: endMonth.year, month: endMonth.month }] },
        select: { employeeId: true, year: true, month: true, periodIndex: true, periodFrom: true, periodTo: true, netPaise: true },
      }),
    ]);

    // Carry-forward comes from the latest period that ended before this one starts.
    const effective = (p: (typeof nearby)[number]) => {
      const whole = monthRange(p.year, p.month);
      return { from: p.periodFrom ?? whole.from, to: p.periodTo ?? whole.to };
    };
    if (custom) {
      const clash = nearby.find((p) => {
        if (p.year === year && p.month === month && p.periodIndex === customIndex) return false;
        const r = effective(p);
        return r.from <= custom.to && r.to >= custom.from;
      });
      if (clash) {
        const r = effective(clash);
        throw conflict(`This range overlaps existing payroll for ${r.from} to ${r.to}`);
      }
    }
    const previousNet = new Map<number, { end: string; netPaise: number }>();
    for (const p of nearby) {
      const end = effective(p).to;
      if (end >= from) continue;
      const seen = previousNet.get(p.employeeId);
      if (!seen || end > seen.end) previousNet.set(p.employeeId, { end, netPaise: p.netPaise });
    }
    const existingBy = new Map(existing.map((p) => [`${p.employeeId}:${p.periodIndex}`, p]));

    let generated = 0;
    let skipped = 0;
    const writes = [];
    for (const emp of employees) {
      let carryNet: number | undefined = previousNet.get(emp.id)?.netPaise;
      const cycle = emp.payCycleDays;
      const periods = custom ? [{ index: customIndex, from: custom.from, to: custom.to }] : payPeriods(year, month, cycle);
      for (const period of periods) {
        // Only periods that have started, and that end on/after the join date.
        if (period.from > today || period.to < emp.joinDate) continue;
        const current = existingBy.get(`${emp.id}:${period.index}`);
        if (current && current.status !== 'DRAFT') {
          skipped++; // LOCKED / PAID payrolls are frozen
          carryNet = current.netPaise;
          continue;
        }
        let present = 0;
        let half = 0;
        let absent = 0;
        for (const a of attendance) {
          if (a.employeeId !== emp.id || a.date < period.from || a.date > period.to) continue;
          if (a.status === 'PRESENT') present++;
          else if (a.status === 'HALF_DAY') half++;
          else absent++;
        }
        const advanceTotal = advances
          .filter((a) => a.employeeId === emp.id && a.paidOn >= period.from && a.paidOn <= period.to)
          .reduce((sum, a) => sum + a.amountPaise, 0);
        const result = calculatePayroll({
          dailyRatePaise: emp.dailyRatePaise,
          presentCount: present,
          halfDayCount: half,
          advanceTotalPaise: advanceTotal,
          carryForwardPaise: carryForwardFrom(carryNet),
        });
        carryNet = result.netPaise;
        const data = {
          periodFrom: cycle || custom ? period.from : null,
          periodTo: cycle || custom ? period.to : null,
          presentCount: present,
          halfDayCount: half,
          absentCount: absent,
          presentDays: result.presentDays,
          dailyRateSnapshotPaise: emp.dailyRatePaise,
          grossPaise: result.grossPaise,
          advanceTotalPaise: result.advanceTotalPaise,
          carryForwardPaise: result.carryForwardPaise,
          netPaise: result.netPaise,
          payablePaise: result.payablePaise,
          generatedAt: new Date(),
        };
        writes.push(
          prisma.payroll.upsert({
            where: { employeeId_year_month_periodIndex: { employeeId: emp.id, year, month, periodIndex: period.index } },
            create: { employeeId: emp.id, year, month, periodIndex: period.index, status: 'DRAFT', ...data },
            update: data,
          }),
        );
        generated++;
      }
    }    await prisma.$transaction(writes);

    const rows = await prisma.payroll.findMany({ where: { employee, year, month }, select: { status: true } });
    res.json({ month, year, generated, skipped, status: monthStatus(rows) });
  }),
);

payrollRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { month, year } = parse(monthYearSchema, req.query);
    const rows = await prisma.payroll.findMany({
      where: { employee: organizationScope(req), month, year, ...visibilityWhere(req.user!) },
      include,
      orderBy: [{ employee: { empCode: 'asc' } }, { periodIndex: 'asc' }],
    });
    const items = rows.map(toPayrollDto);
    const body: PayrollListResponse = { month, year, status: monthStatus(rows), items, totals: totals(items) };
    res.json(body);
  }),
);

function csvText(value: string): string {
  // Neutralise spreadsheet formula injection, then quote.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

payrollRouter.get(
  '/export',
  adminOnly,
  asyncHandler(async (req, res) => {
    const { month, year } = parse(monthYearSchema, req.query);
    const rows = await prisma.payroll.findMany({
      where: { employee: organizationScope(req), month, year }, include, orderBy: [{ employee: { empCode: 'asc' } }, { periodIndex: 'asc' }],
    });
    if (rows.length === 0) throw notFound('No payroll has been generated for this month');
    const items = rows.map(toPayrollDto);
    const t = totals(items);

    const showOrganization = req.user!.role === 'SUPERNOVA';
    const header = [...(showOrganization ? ['Organization'] : []), 'Emp Code', 'Name', 'Period', 'Present', 'Half Days', 'Absent', 'Present Days', 'Daily Rate (INR)', 'Gross (INR)', 'Advances (INR)', 'Carry Forward (INR)', 'Net (INR)', 'Payable (INR)', 'Status'];
    const lines = [header.map((h) => `"${h}"`).join(',')];
    for (const p of items) {
      lines.push(
        [
          ...(showOrganization ? [csvText(p.employee.organization!.name)] : []),
          csvText(p.employee.empCode),
          csvText(p.employee.name),
          csvText(`${p.periodFrom} to ${p.periodTo}`),
          p.presentCount,
          p.halfDayCount,
          p.absentCount,
          p.presentDays,
          paiseToRupeesString(p.dailyRateSnapshotPaise),
          paiseToRupeesString(p.grossPaise),
          paiseToRupeesString(p.advanceTotalPaise),
          paiseToRupeesString(p.carryForwardPaise),
          paiseToRupeesString(p.netPaise),
          paiseToRupeesString(p.payablePaise),
          p.status,
        ].join(','),
      );
    }
    lines.push(
      [...(showOrganization ? ['""'] : []), '"TOTAL"', '""', '""', '', '', '', t.presentDays, '', paiseToRupeesString(t.grossPaise), paiseToRupeesString(t.advanceTotalPaise), paiseToRupeesString(t.carryForwardPaise), paiseToRupeesString(t.netPaise), paiseToRupeesString(t.payablePaise), '""'].join(','),
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="payroll-${year}-${String(month).padStart(2, '0')}.csv"`);
    // BOM so Excel opens UTF-8 correctly
    res.send(`\uFEFF${lines.join('\r\n')}\r\n`);
  }),
);

async function transition(id: number, employee: { organizationId?: number }, from: PayrollStatus, to: PayrollStatus, stamp: 'lockedAt' | 'paidAt') {
  const row = await prisma.payroll.findFirst({ where: { id, employee } });
  if (!row) throw notFound('Payroll not found');
  if (row.status !== from) {
    throw conflict(
      to === 'PAID' && row.status === 'DRAFT'
        ? 'Lock this payroll before marking it as paid'
        : `Payroll is ${row.status}; only ${from} payrolls can be moved to ${to}`,
    );
  }
  const updated = await prisma.payroll.update({ where: { id }, data: { status: to, [stamp]: new Date() }, include });
  return toPayrollDto(updated);
}

payrollRouter.patch(
  '/:id/lock',
  adminOnly,
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    res.json({ payroll: await transition(id, organizationScope(req), 'DRAFT', 'LOCKED', 'lockedAt') });
  }),
);

payrollRouter.patch(
  '/:id/pay',
  adminOnly,
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    res.json({ payroll: await transition(id, organizationScope(req), 'LOCKED', 'PAID', 'paidAt') });
  }),
);

payrollRouter.get(
  '/:id/payslip',
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const row = await prisma.payroll.findFirst({
      where: { id, employee: organizationScope(req) }, include: { employee: { include: { organization: true } } },
    });
    if (!row) throw notFound('Payroll not found');
    const user = req.user!;
    if (!isAdminRole(user.role)) {
      if (row.employeeId !== user.employeeId) throw forbidden();
      if (row.status === 'DRAFT') throw forbidden('This payslip is not available yet');
    }
    const dto = toPayrollDto(row);
    const from = dto.periodFrom;
    const to = dto.periodTo;
    const advances = await prisma.advance.findMany({
      where: { employeeId: row.employeeId, paidOn: { gte: from, lte: to } },
      orderBy: [{ paidOn: 'asc' }, { id: 'asc' }],
    });
    const body: PayslipResponse = {
      company: row.employee.organization.name === DEFAULT_ORGANIZATION_NAME ? config.companyName : row.employee.organization.name,
      payroll: toPayrollDto(row),
      employee: toEmployeeDto(row.employee),
      advances: advances.map((a) => ({ id: a.id, paidOn: a.paidOn, amountPaise: a.amountPaise, mode: a.mode as PayslipResponse['advances'][number]['mode'], note: a.note })),
    };
    res.json(body);
  }),
);

payrollRouter.delete(
  '/:id',
  superOnly,
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const deleted = await prisma.payroll.deleteMany({ where: { id } });
    if (!deleted.count) throw notFound('Payroll not found');
    res.json({ ok: true });
  }),
);

payrollRouter.post(
  '/:id/recalculate',
  superOnly,
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.payroll.findUnique({ where: { id }, include: { employee: true } });
      if (!row) throw notFound('Payroll not found');
      const whole = monthRange(row.year, row.month);
      const from = row.periodFrom ?? whole.from;
      const to = row.periodTo ?? whole.to;
      const previous = prevMonth(row.year, row.month);
      const previousPayroll =
        row.periodIndex >= 100
          ? (await tx.payroll.findMany({
              where: { employeeId: row.employeeId, OR: [{ year: previous.year, month: previous.month }, { year: row.year, month: row.month }] },
              select: { netPaise: true, year: true, month: true, periodTo: true },
            }))
              .map((p) => ({ netPaise: p.netPaise, end: p.periodTo ?? monthRange(p.year, p.month).to }))
              .filter((p) => p.end < from)
              .sort((a, b) => (a.end < b.end ? 1 : -1))[0]
          : row.periodIndex > 1
          ? await tx.payroll.findUnique({ where: { employeeId_year_month_periodIndex: { employeeId: row.employeeId, year: row.year, month: row.month, periodIndex: row.periodIndex - 1 } }, select: { netPaise: true } })
          : await tx.payroll.findFirst({ where: { employeeId: row.employeeId, ...previous }, orderBy: { periodIndex: 'desc' }, select: { netPaise: true } });
      const [attendance, advances] = await Promise.all([
        tx.attendance.findMany({ where: { employeeId: row.employeeId, date: { gte: from, lte: to } }, select: { status: true } }),
        tx.advance.aggregate({ where: { employeeId: row.employeeId, paidOn: { gte: from, lte: to } }, _sum: { amountPaise: true } }),
      ]);      const presentCount = attendance.filter((a) => a.status === 'PRESENT').length;
      const halfDayCount = attendance.filter((a) => a.status === 'HALF_DAY').length;
      const absentCount = attendance.filter((a) => a.status === 'ABSENT').length;
      const result = calculatePayroll({
        dailyRatePaise: row.employee.dailyRatePaise,
        presentCount,
        halfDayCount,
        advanceTotalPaise: advances._sum.amountPaise ?? 0,
        carryForwardPaise: carryForwardFrom(previousPayroll?.netPaise),
      });
      return tx.payroll.update({
        where: { id },
        data: {
          presentCount, halfDayCount, absentCount,
          presentDays: result.presentDays,
          dailyRateSnapshotPaise: row.employee.dailyRatePaise,
          grossPaise: result.grossPaise,
          advanceTotalPaise: result.advanceTotalPaise,
          carryForwardPaise: result.carryForwardPaise,
          netPaise: result.netPaise,
          payablePaise: result.payablePaise,
          generatedAt: new Date(),
        },
        include,
      });
    });
    res.json({ payroll: toPayrollDto(updated) });
  }),
);
