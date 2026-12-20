import { FROZEN_PAYROLL_STATUSES, monthOf } from '@ems/shared';
import { prisma } from '../db';

/** Employees whose payroll for the given month is LOCKED or PAID (attendance/advances are frozen). */
export async function frozenEmployeeIds(year: number, month: number, employeeIds?: number[]): Promise<Set<number>> {
  const rows = await prisma.payroll.findMany({
    where: {
      year,
      month,
      status: { in: [...FROZEN_PAYROLL_STATUSES] },
      ...(employeeIds ? { employeeId: { in: employeeIds } } : {}),
    },
    select: { employeeId: true },
  });
  return new Set(rows.map((r) => r.employeeId));
}

export async function isMonthFrozenFor(employeeId: number, isoDate: string): Promise<boolean> {
  const { year, month } = monthOf(isoDate);
  return (await frozenEmployeeIds(year, month, [employeeId])).has(employeeId);
}
