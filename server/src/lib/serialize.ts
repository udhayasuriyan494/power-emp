import type { Advance, Employee, Expense, Site } from '@prisma/client';
import type { AdvanceDto, EmployeeDto, EmployeeRef, ExpenseDto, PayrollDto, SiteDto } from '@ems/shared';
import type { EmployeeStatus, ExpenseCategory, PaymentMode, PayrollStatus } from '@ems/shared';

export const toSiteDto = (s: Pick<Site, 'id' | 'name'>): SiteDto => ({ id: s.id, name: s.name });

export const toExpenseDto = (e: Expense & { site: Pick<Site, 'id' | 'name'>; createdBy: { name: string } }): ExpenseDto => ({
  id: e.id,
  siteId: e.siteId,
  site: toSiteDto(e.site),
  category: e.category as ExpenseCategory,
  description: e.description,
  amountPaise: e.amountPaise,
  spentOn: e.spentOn,
  createdBy: e.createdBy.name,
});

export const toEmployeeDto = (e: Employee, hasLogin?: boolean): EmployeeDto => ({
  id: e.id,
  empCode: e.empCode,
  name: e.name,
  phone: e.phone,
  designation: e.designation,
  joinDate: e.joinDate,
  dailyRatePaise: e.dailyRatePaise,
  status: e.status as EmployeeStatus,
  ...(hasLogin === undefined ? {} : { hasLogin }),
});

export const toEmployeeRef = (e: Pick<Employee, 'id' | 'empCode' | 'name'>): EmployeeRef => ({
  id: e.id,
  empCode: e.empCode,
  name: e.name,
});

export const toAdvanceDto = (
  a: Advance & { employee: Pick<Employee, 'id' | 'empCode' | 'name'>; createdBy: { name: string } },
  locked: boolean,
): AdvanceDto => ({
  id: a.id,
  employeeId: a.employeeId,
  employee: toEmployeeRef(a.employee),
  amountPaise: a.amountPaise,
  paidOn: a.paidOn,
  mode: a.mode as PaymentMode,
  note: a.note,
  createdBy: a.createdBy.name,
  locked,
});

export interface PayrollRow {
  id: number;
  employeeId: number;
  employee: Pick<Employee, 'id' | 'empCode' | 'name'>;
  month: number;
  year: number;
  presentCount: number;
  halfDayCount: number;
  absentCount: number;
  presentDays: number;
  dailyRateSnapshotPaise: number;
  grossPaise: number;
  advanceTotalPaise: number;
  carryForwardPaise: number;
  netPaise: number;
  payablePaise: number;
  status: string;
  generatedAt: Date;
  lockedAt: Date | null;
  paidAt: Date | null;
}

export const toPayrollDto = (p: PayrollRow): PayrollDto => ({
  id: p.id,
  employeeId: p.employeeId,
  employee: toEmployeeRef(p.employee),
  month: p.month,
  year: p.year,
  presentCount: p.presentCount,
  halfDayCount: p.halfDayCount,
  absentCount: p.absentCount,
  presentDays: p.presentDays,
  dailyRateSnapshotPaise: p.dailyRateSnapshotPaise,
  grossPaise: p.grossPaise,
  advanceTotalPaise: p.advanceTotalPaise,
  carryForwardPaise: p.carryForwardPaise,
  netPaise: p.netPaise,
  payablePaise: p.payablePaise,
  status: p.status as PayrollStatus,
  generatedAt: p.generatedAt.toISOString(),
  lockedAt: p.lockedAt?.toISOString() ?? null,
  paidAt: p.paidAt?.toISOString() ?? null,
});
