import type {
  AttendanceStatus,
  EmployeeStatus,
  ExpenseCategory,
  PaymentMode,
  PayrollStatus,
  RentalUnit,
  Role,
} from './constants';

export interface MachineryRentalDto {
  id: number;
  billNo: string;
  machine: string;
  party: string;
  partyPhone: string | null;
  location: string | null;
  unit: RentalUnit;
  ratePaise: number;
  quantity: number;
  amountPaise: number;
  paidPaise: number;
  balancePaise: number;
  startDate: string;
  endDate: string | null;
  notes: string | null;
  createdAt: string;
  organization: OrganizationDto;
}

export interface MachineryListResponse {
  items: MachineryRentalDto[];
  totals: { amountPaise: number; paidPaise: number; balancePaise: number };
}

/** API response shapes shared by client and server. All money is in paise, dates are YYYY-MM-DD. */

export interface ApiErrorBody {
  error: string;
  details?: unknown;
}

export interface SessionUser {
  id: number;
  email: string;
  name: string;
  role: Role;
  employeeId: number | null;
  organization: OrganizationDto | null;
}

export interface OrganizationDto {
  id: number;
  name: string;
  contact?: string | null;
  plan?: string;
  subscriptionEndsAt?: string | null;
  employeeLimit?: number | null;
}

export interface AdminDto {
  id: number;
  email: string;
  name: string;
  createdAt: string;
  organization: OrganizationDto | null;
}

export interface SiteDto {
  id: number;
  name: string;
  organization?: OrganizationDto;
}

export interface ExpenseDto {
  id: number;
  siteId: number;
  site: SiteDto;
  category: ExpenseCategory;
  description: string;
  amountPaise: number;
  spentOn: string;
  createdBy: string;
}

export interface ExpenseListResponse {
  items: ExpenseDto[];
  totalPaise: number;
}

export interface EmployeeDto {
  id: number;
  empCode: string;
  name: string;
  phone: string;
  designation: string;
  joinDate: string;
  dailyRatePaise: number;
  /** null = paid monthly */
  payCycleDays: number | null;
  status: EmployeeStatus;
  hasLogin?: boolean;
  loginEmail?: string | null;
  organization?: OrganizationDto;
}

export interface EmployeeRef {
  id: number;
  empCode: string;
  name: string;
  organization?: OrganizationDto;
}

export interface AttendanceRecordDto {
  employeeId: number;
  date: string;
  status: AttendanceStatus;
}

export interface DayAttendanceResponse {
  date: string;
  records: AttendanceRecordDto[];
  lockedEmployeeIds: number[];
}

export interface MonthAttendanceResponse {
  month: number;
  year: number;
  daysInMonth: number;
  records: AttendanceRecordDto[];
  lockedEmployeeIds: number[];
}

export interface AdvanceDto {
  id: number;
  employeeId: number;
  employee: EmployeeRef;
  amountPaise: number;
  paidOn: string;
  mode: PaymentMode;
  note: string | null;
  createdBy: string;
  locked: boolean;
}

export interface AdvanceListResponse {
  items: AdvanceDto[];
  totalPaise: number;
}

export interface LedgerEntry extends AdvanceDto {
  runningTotalPaise: number;
}

export interface LedgerResponse {
  employee: EmployeeRef;
  entries: LedgerEntry[];
  totalPaise: number;
}

export interface PayrollDto {
  id: number;
  employeeId: number;
  employee: EmployeeRef;
  month: number;
  year: number;
  /** 1-based pay period within the month (always 1 for monthly staff) */
  periodIndex: number;
  periodFrom: string;
  periodTo: string;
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
  status: PayrollStatus;
  generatedAt: string;
  lockedAt: string | null;
  paidAt: string | null;
}

export type MonthPayrollStatus = 'NOT_GENERATED' | PayrollStatus | 'MIXED';

export interface PayrollTotals {
  presentDays: number;
  grossPaise: number;
  advanceTotalPaise: number;
  carryForwardPaise: number;
  netPaise: number;
  payablePaise: number;
}

export interface PayrollListResponse {
  month: number;
  year: number;
  status: MonthPayrollStatus;
  items: PayrollDto[];
  totals: PayrollTotals;
}

export interface PayslipResponse {
  company: string;
  payroll: PayrollDto;
  employee: EmployeeDto;
  advances: Array<{ id: number; paidOn: string; amountPaise: number; mode: PaymentMode; note: string | null }>;
}

export interface AdminDashboard {
  role: 'ADMIN';
  today: string;
  month: number;
  year: number;
  activeEmployees: number;
  presentToday: number;
  attendanceMarkedToday: number;
  advancesThisMonthPaise: number;
  payrollStatus: MonthPayrollStatus;
}

export interface EmployeeDashboard {
  role: 'EMPLOYEE';
  today: string;
  month: number;
  year: number;
  employee: EmployeeRef | null;
  presentDaysThisMonth: number;
  advancesThisMonthPaise: number;
  latestPayslip: { id: number; month: number; year: number; payablePaise: number; status: PayrollStatus } | null;
}

export type DashboardResponse = AdminDashboard | EmployeeDashboard;
