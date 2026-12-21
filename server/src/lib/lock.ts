import { FROZEN_PAYROLL_STATUSES, monthOf } from '@ems/shared';
import { prisma } from '../db';

interface FrozenRow {
  year: number;
  month: number;
  employeeId: number;
  periodFrom: string | null;
  periodTo: string | null;
}

async function frozenRows(organizationId: number | undefined, year: number, month: number, employeeIds?: number[]): Promise<FrozenRow[]> {
  return prisma.payroll.findMany({
    where: {
      year,
      month,
      employee: { organizationId },
      status: { in: [...FROZEN_PAYROLL_STATUSES] },
      ...(employeeIds ? { employeeId: { in: employeeIds } } : {}),
    },
    select: { year: true, month: true, employeeId: true, periodFrom: true, periodTo: true },
  });
}

function covers(row: FrozenRow, isoDate: string): boolean {
  // A null period means the payroll covers the whole month.
  if (!row.periodFrom || !row.periodTo) {
    const m = monthOf(isoDate);
    return m.year === row.year && m.month === row.month;
  }
  return isoDate >= row.periodFrom && isoDate <= row.periodTo;
}

/**
 * Employees whose attendance/advances are frozen by a LOCKED or PAID payroll.
 * With `isoDate`, only payrolls whose pay period contains that date count; without it, only
 * whole-month payrolls count (employees on a 10/15/20-day cycle are frozen per date).
 */
export async function frozenEmployeeIds(organizationId: number | undefined, year: number, month: number, employeeIds?: number[], isoDate?: string): Promise<Set<number>> {
  const rows = await frozenRows(organizationId, year, month, employeeIds);
  return new Set(rows.filter((r) => (isoDate ? covers(r, isoDate) : !r.periodFrom)).map((r) => r.employeeId));
}

export async function isMonthFrozenFor(organizationId: number | undefined, employeeId: number, isoDate: string): Promise<boolean> {
  const { year, month } = monthOf(isoDate);
  return (await frozenEmployeeIds(organizationId, year, month, [employeeId], isoDate)).has(employeeId);
}

/** Per-row freeze check for lists spanning many dates (one query per distinct month). */
export async function frozenChecker(organizationId: number | undefined, rows: Array<{ employeeId: number; date: string }>) {
  const months = new Map<string, { year: number; month: number }>();
  for (const r of rows) {
    const m = monthOf(r.date);
    months.set(`${m.year}-${m.month}`, m);
  }
  const all: FrozenRow[] = [];
  for (const { year, month } of months.values()) all.push(...(await frozenRows(organizationId, year, month)));
  return (r: { employeeId: number; date: string }) => all.some((f) => f.employeeId === r.employeeId && covers(f, r.date));
}