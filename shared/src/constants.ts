export const ROLES = ['SUPERNOVA', 'ADMIN', 'EMPLOYEE'] as const;
export type Role = (typeof ROLES)[number];

/** SuperNova is the top role: everything an Admin can do, plus permanent deletion of any record. */
export const isAdminRole = (role: Role): boolean => role === 'ADMIN' || role === 'SUPERNOVA';

/** Phrase a SuperNova must type to wipe all business data. */
export const WIPE_CONFIRMATION = 'DELETE ALL DATA';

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

/** Locked and paid payrolls freeze attendance and advances. */
export const FROZEN_PAYROLL_STATUSES: readonly PayrollStatus[] = ['LOCKED', 'PAID'];

export const APP_TIMEZONE = 'Asia/Kolkata';
