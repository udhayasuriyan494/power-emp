import type { Advance, Employee, Expense, Site } from '@prisma/client';
import type { AdvanceDto, EmployeeDto, EmployeeRef, ExpenseDto, OrganizationDto, PayrollDto, SiteDto } from '@ems/shared';
import { monthRange } from '@ems/shared';
import type { EmployeeStatus, ExpenseCategory, PaymentMode, PayrollStatus } from '@ems/shared';

type WithOrganization = { organization?: OrganizationDto };
export const toSiteDto = (s: Pick<Site, 'id' | 'name'> & WithOrganization): SiteDto => ({
  id: s.id, name: s.name, ...(s.organization ? { organization: s.organization } : {}),
});

export const toExpenseDto = (e: Expense & { site: Pick<Site, 'id' | 'name'> & WithOrganization; createdBy: { name: string } }): ExpenseDto => ({
  id: e.id,
  siteId: e.siteId,
  site: toSiteDto(e.site),
  category: e.category as ExpenseCategory,
  description: e.description,
  amountPaise: e.amountPaise,
  spentOn: e.spentOn,
  createdBy: e.createdBy.name,
});

export const toEmployeeDto = (e: Employee & WithOrganization, hasLogin?: boolean, loginEmail?: string | null): EmployeeDto => ({
  id: e.id,
  empCode: e.empCode,
  name: e.name,
  phone: e.phone,
  designation: e.designation,
  joinDate: e.joinDate,
  dailyRatePaise: e.dailyRatePaise,
  payCycleDays: e.payCycleDays,
  status: e.status as EmployeeStatus,
  ...(e.organization ? { organization: e.organization } : {}),
  ...(hasLogin === undefined ? {} : { hasLogin }),
  ...(loginEmail === undefined ? {} : { loginEmail }),
});

export const toEmployeeRef = (e: Pick<Employee, 'id' | 'empCode' | 'name'> & WithOrganization): EmployeeRef => ({
  id: e.id,
  empCode: e.empCode,
  name: e.name,
  ...(e.organization ? { organization: e.organization } : {}),
});

export const toAdvanceDto = (
  a: Advance & { employee: Pick<Employee, 'id' | 'empCode' | 'name'> & WithOrganization; createdBy: { name: string } },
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
  employee: Pick<Employee, 'id' | 'empCode' | 'name'> & WithOrganization;
  month: number;
  year: number;
  periodIndex: number;
  periodFrom: string | null;
  periodTo: string | null;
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
  periodIndex: p.periodIndex,
  periodFrom: p.periodFrom ?? monthRange(p.year, p.month).from,
  periodTo: p.periodTo ?? monthRange(p.year, p.month).to,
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
