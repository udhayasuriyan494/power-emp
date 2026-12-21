import { Router } from 'express';
import {
  attendanceBulkSchema,
  attendanceQuerySchema,
  daysInMonth,
  idSchema,
  isAdminRole,
  isoDateSchema,
  monthOf,
  monthRange,
  todayISO,
  type AttendanceRecordDto,
  type AttendanceStatus,
  type DayAttendanceResponse,
  type MonthAttendanceResponse,
} from '@ems/shared';
import { prisma } from '../db';
import { badRequest, conflict, notFound } from '../errors';
import { asyncHandler, parse } from '../middleware/common';
import { requireAuth, adminOnly, organizationScope, requireOrganization, superOnly } from '../middleware/auth';
import { frozenEmployeeIds } from '../lib/lock';

export const attendanceRouter = Router();
attendanceRouter.use(requireAuth, requireOrganization);

const toDto = (r: { employeeId: number; date: string; status: string }): AttendanceRecordDto => ({
  employeeId: r.employeeId,
  date: r.date,
  status: r.status as AttendanceStatus,
});

attendanceRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = parse(attendanceQuerySchema, req.query);
    const employee = organizationScope(req);
    const isAdmin = isAdminRole(req.user!.role);
    const scopedEmployeeId = isAdmin ? q.employeeId : (req.user!.employeeId ?? -1);
    const visible = { employee, ...(scopedEmployeeId ? { employeeId: scopedEmployeeId } : {}) };
    const lockIds = isAdmin ? undefined : [req.user!.employeeId ?? -1];

    if (q.date) {
      const records = await prisma.attendance.findMany({
        where: { date: q.date, ...visible },
        orderBy: { employeeId: 'asc' },
      });
      const { year, month } = monthOf(q.date);
      const locked = await frozenEmployeeIds(employee.organizationId, year, month, lockIds, q.date);
      const body: DayAttendanceResponse = {
        date: q.date,
        records: records.map(toDto),
        lockedEmployeeIds: [...locked],
      };
      return res.json(body);
    }

    const { from, to } = monthRange(q.year!, q.month!);
    const records = await prisma.attendance.findMany({
      where: { date: { gte: from, lte: to }, ...visible },
      orderBy: [{ employeeId: 'asc' }, { date: 'asc' }],
    });
    const locked = await frozenEmployeeIds(employee.organizationId, q.year!, q.month!, lockIds);
    const body: MonthAttendanceResponse = {
      month: q.month!,
      year: q.year!,
      daysInMonth: daysInMonth(q.year!, q.month!),
      records: records.map(toDto),
      lockedEmployeeIds: [...locked],
    };
    res.json(body);
  }),
);

attendanceRouter.post(
  '/bulk',
  adminOnly,
  asyncHandler(async (req, res) => {
    const { date, entries } = parse(attendanceBulkSchema, req.body);
    if (date > todayISO()) throw badRequest('Attendance cannot be marked for a future date');

    // Last entry wins if an employee appears twice.
    const byEmployee = new Map(entries.map((e) => [e.employeeId, e.status]));
    const ids = [...byEmployee.keys()];

    const scope = organizationScope(req);
    const employees = await prisma.employee.findMany({
      where: { id: { in: ids }, ...scope }, select: { id: true, status: true },
    });
    const known = new Map(employees.map((e) => [e.id, e]));
    const unknown = ids.filter((id) => !known.has(id));
    if (unknown.length) throw badRequest('Unknown employee(s)', { employeeIds: unknown });
    const inactive = employees.filter((e) => e.status !== 'ACTIVE');
    if (inactive.length && req.user!.role !== 'SUPERNOVA') {
      throw badRequest('Attendance can only be marked for ACTIVE employees', { employeeIds: inactive.map((e) => e.id) });
    }

    const { year, month } = monthOf(date);
    const frozen = await frozenEmployeeIds(scope.organizationId, year, month, ids, date);
    if (frozen.size && req.user!.role !== 'SUPERNOVA') {
      throw conflict('Payroll for this month is locked; attendance can no longer be changed', {
        employeeIds: [...frozen],
      });
    }

    const adminId = req.user!.id;
    await prisma.$transaction(
      ids.map((employeeId) =>
        prisma.attendance.upsert({
          where: { employeeId_date: { employeeId, date } },
          create: { employeeId, date, status: byEmployee.get(employeeId)!, markedById: adminId },
          update: { status: byEmployee.get(employeeId)!, markedById: adminId },
        }),
      ),
    );

    attendanceRouter.delete(
      '/:employeeId/:date',
      superOnly,
      asyncHandler(async (req, res) => {
        const employeeId = parse(idSchema, req.params.employeeId);
        const date = parse(isoDateSchema, req.params.date);
        const deleted = await prisma.attendance.deleteMany({ where: { employeeId, date } });
        if (!deleted.count) throw notFound('Attendance not found');
        res.json({ ok: true });
      }),
    );

    res.json({ saved: ids.length, date });
  }),
);
