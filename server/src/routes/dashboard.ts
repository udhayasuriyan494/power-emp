import { Router } from 'express';
import { isAdminRole, monthOf, monthRange, todayISO, type AdminDashboard, type DashboardResponse, type EmployeeDashboard, type MonthPayrollStatus } from '@ems/shared';
import { prisma } from '../db';
import { asyncHandler } from '../middleware/common';
import { filteredScope, organizationScope, requireAuth, requireOrganization } from '../middleware/auth';
import { toEmployeeRef } from '../lib/serialize';

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth, requireOrganization);

function monthStatus(rows: Array<{ status: string }>): MonthPayrollStatus {
  if (rows.length === 0) return 'NOT_GENERATED';
  return rows.every((r) => r.status === rows[0].status) ? (rows[0].status as MonthPayrollStatus) : 'MIXED';
}

dashboardRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const today = todayISO();
    const { year, month } = monthOf(today);
    const { from, to } = monthRange(year, month);
    const user = req.user!;
    const scope = filteredScope(req);

    if (isAdminRole(user.role)) {
      const [activeEmployees, todays, advances, payrolls] = await Promise.all([
        prisma.employee.count({ where: { ...scope, status: 'ACTIVE' } }),
        prisma.attendance.findMany({ where: { date: today, employee: { ...scope, status: 'ACTIVE' } }, select: { status: true } }),
        prisma.advance.aggregate({ where: { employee: scope, paidOn: { gte: from, lte: to } }, _sum: { amountPaise: true } }),
        prisma.payroll.findMany({ where: { employee: scope, year, month }, select: { status: true } }),
      ]);
      const body: AdminDashboard = {
        role: 'ADMIN',
        today,
        month,
        year,
        activeEmployees,
        presentToday: todays.filter((a) => a.status === 'PRESENT').length,
        attendanceMarkedToday: todays.length,
        advancesThisMonthPaise: advances._sum.amountPaise ?? 0,
        payrollStatus: monthStatus(payrolls),
      };
      return res.json(body satisfies DashboardResponse);
    }

    const employeeId = user.employeeId;
    const employee = employeeId ? await prisma.employee.findFirst({ where: { id: employeeId, ...scope } }) : null;
    if (!employee) {
      const empty: EmployeeDashboard = { role: 'EMPLOYEE', today, month, year, employee: null, presentDaysThisMonth: 0, advancesThisMonthPaise: 0, latestPayslip: null };
      return res.json(empty);
    }
    const [attendance, advances, latest] = await Promise.all([
      prisma.attendance.findMany({ where: { employeeId: employee.id, date: { gte: from, lte: to } }, select: { status: true } }),
      prisma.advance.aggregate({ where: { employeeId: employee.id, paidOn: { gte: from, lte: to } }, _sum: { amountPaise: true } }),
      prisma.payroll.findFirst({
        where: { employeeId: employee.id, status: { in: ['LOCKED', 'PAID'] } },
        orderBy: [{ year: 'desc' }, { month: 'desc' }],
      }),
    ]);
    const units = attendance.reduce((n, a) => n + (a.status === 'PRESENT' ? 2 : a.status === 'HALF_DAY' ? 1 : 0), 0);
    const body: EmployeeDashboard = {
      role: 'EMPLOYEE',
      today,
      month,
      year,
      employee: toEmployeeRef(employee),
      presentDaysThisMonth: units / 2,
      advancesThisMonthPaise: advances._sum.amountPaise ?? 0,
      latestPayslip: latest
        ? { id: latest.id, month: latest.month, year: latest.year, payablePaise: latest.payablePaise, status: latest.status as 'LOCKED' | 'PAID' }
        : null,
    };
    res.json(body);
  }),
);
