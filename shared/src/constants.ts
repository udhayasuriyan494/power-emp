export const ROLES = ['SUPERNOVA', 'ADMIN', 'EMPLOYEE'] as const;
export type Role = (typeof ROLES)[number];

export const isAdminRole = (role: Role): boolean => role === 'ADMIN' || role === 'SUPERNOVA';
export const DEFAULT_ORGANIZATION_NAME = 'Default Organization';

export const EMPLOYEE_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export const ATTENDANCE_STATUSES = ['PRESENT', 'HALF_DAY', 'ABSENT'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

/** Day weight in half-day units (PRESENT = 2 units = 1 day). Integers avoid float drift. */
export const ATTENDANCE_UNITS: Record<AttendanceStatus, number> = {
  PRESENT: 2,
  HALF_DAY: 1,
  ABSENT: 0,
};

export const PAYMENT_MODES = ['CASH', 'UPI', 'BANK'] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const EXPENSE_CATEGORIES = [
  'MATERIALS',
  'TRANSPORT',
  'FUEL',
  'UTILITIES',
  'RENT',
  'MAINTENANCE',
  'FOOD',
  'OFFICE',
  'OTHER',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const PAYROLL_STATUSES = ['DRAFT', 'LOCKED', 'PAID'] as const;
export type PayrollStatus = (typeof PAYROLL_STATUSES)[number];

/** Optional pay cycles (in days) for employees who are paid more often than monthly. */
export const PAY_CYCLE_DAYS = [10, 15, 20] as const;

export const RENTAL_UNITS = ['HOUR', 'DAY'] as const;
export type RentalUnit = (typeof RENTAL_UNITS)[number];

/** Locked and paid payrolls freeze attendance and advances. */
export const FROZEN_PAYROLL_STATUSES: readonly PayrollStatus[] = ['LOCKED', 'PAID'];

export const APP_TIMEZONE = 'Asia/Kolkata';

export const PLANS = ['TRIAL', 'BASIC', 'PRO', 'BUSINESS'] as const;
export type Plan = (typeof PLANS)[number];
export const TRIAL_DAYS = 14;
