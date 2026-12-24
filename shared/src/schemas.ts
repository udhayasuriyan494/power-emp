import { z } from 'zod';
import {
  ATTENDANCE_STATUSES,
  EMPLOYEE_STATUSES,
  EXPENSE_CATEGORIES,
  PAY_CYCLE_DAYS,
  PAYMENT_MODES,
  PLANS,
  RENTAL_UNITS,
} from './constants';
import { isValidISODate, todayISO } from './dates';

export const isoDateSchema = z
  .string({ required_error: 'Date is required' })
  .refine(isValidISODate, 'Must be a valid date (YYYY-MM-DD)');

const MAX_PAISE = 1_000_000_000; // ₹1 crore

export const paiseSchema = z
  .number({ invalid_type_error: 'Amount is required', required_error: 'Amount is required' })
  .int('Amount must be in whole paise')
  .positive('Amount must be greater than 0')
  .max(MAX_PAISE, 'Amount is too large');

export const idSchema = z.coerce.number().int().positive();

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required').max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

const phoneSchema = z
  .string()
  .trim()
  .regex(/^[0-9+\-\s()]{7,20}$/, 'Enter a valid phone number');

export const employeeInputSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  phone: phoneSchema,
  designation: z.string().trim().min(1, 'Designation is required').max(100),
  joinDate: isoDateSchema,
  dailyRatePaise: paiseSchema,
  // null/omitted = paid monthly; 10, 15 or 20 = paid every that many days
  payCycleDays: z
    .number()
    .int()
    .nullish()
    .refine((v) => v == null || (PAY_CYCLE_DAYS as readonly number[]).includes(v), 'Choose monthly, 10, 15 or 20 days')
    .transform((v) => v ?? null),
});
export type EmployeeInput = z.infer<typeof employeeInputSchema>;

export const employeeCreateSchema = employeeInputSchema.extend({
  status: z.enum(EMPLOYEE_STATUSES).default('ACTIVE'),
  organizationId: z.number().int().positive().optional(),
});
export type EmployeeCreateInput = z.input<typeof employeeCreateSchema>;

export const employeeStatusSchema = z.object({ status: z.enum(EMPLOYEE_STATUSES) });

export const employeeListQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(EMPLOYEE_STATUSES).optional(),
});

export const employeeAccountSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
});
export type EmployeeAccountInput = z.infer<typeof employeeAccountSchema>;

const passwordSchema = z.string().min(8, 'Password must be at least 8 characters').max(100);

export const adminCreateSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: passwordSchema,
  organizationId: z.number({ required_error: 'Choose an organization' }).int().positive(),
});
export type AdminCreateInput = z.input<typeof adminCreateSchema>;

/** Leaving the password out keeps the current one. */
export const adminUpdateSchema = adminCreateSchema.extend({ password: passwordSchema.optional() });
export type AdminUpdateInput = z.input<typeof adminUpdateSchema>;

/** Admins and SuperNova changing their own sign-in details; the current password must be confirmed. */
export const accountUpdateSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  currentPassword: z.string().min(1, 'Enter your current password').max(100),
  newPassword: passwordSchema.optional(),
});
export type AccountUpdateInput = z.input<typeof accountUpdateSchema>;

export const attendanceStatusSchema = z.enum(ATTENDANCE_STATUSES);

export const attendanceQuerySchema = z
  .object({
    date: isoDateSchema.optional(),
    month: z.coerce.number().int().min(1).max(12).optional(),
    year: z.coerce.number().int().min(2000).max(2100).optional(),
    employeeId: idSchema.optional(),
  })
  .refine((q) => q.date || (q.month && q.year), {
    message: 'Provide either date or both month and year',
  });

export const attendanceBulkSchema = z.object({
  date: isoDateSchema,
  entries: z
    .array(z.object({ employeeId: z.number().int().positive(), status: attendanceStatusSchema }))
    .min(1, 'At least one entry is required')
    .max(2000),
});
export type AttendanceBulkInput = z.infer<typeof attendanceBulkSchema>;

export const advanceInputSchema = z.object({
  employeeId: z.number({ required_error: 'Employee is required', invalid_type_error: 'Employee is required' }).int().positive(),
  amountPaise: paiseSchema,
  paidOn: isoDateSchema.refine((d) => d <= todayISO(), 'Advance date cannot be in the future'),
  mode: z.enum(PAYMENT_MODES),
  note: z
    .string()
    .trim()
    .max(500)
    .nullish()
    .transform((v) => (v ? v : null)),
});
export type AdvanceInput = z.input<typeof advanceInputSchema>;

export const advanceListQuerySchema = z.object({
  employeeId: idSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});

export const siteInputSchema = z.object({
  name: z.string().trim().min(2, 'Site name must be at least 2 characters').max(100),
  organizationId: z.number().int().positive().optional(),
});
export const organizationInputSchema = z.object({
  name: z.string().trim().min(2, 'Organization name must be at least 2 characters').max(100),
    contact: z.string().trim().max(300).optional().transform((v) => v || null),
});
export type SiteInput = z.infer<typeof siteInputSchema>;

export const subscriptionInputSchema = z.object({
  plan: z.enum(PLANS),
  subscriptionEndsAt: isoDateSchema.nullable(),
  employeeLimit: z.number().int().positive('Employee limit must be at least 1').max(100000).nullable(),
});
export type SubscriptionInput = z.infer<typeof subscriptionInputSchema>;

export const expenseInputSchema = z.object({
  siteId: z.number({ required_error: 'Site is required', invalid_type_error: 'Site is required' }).int().positive(),
  category: z.enum(EXPENSE_CATEGORIES, { errorMap: () => ({ message: 'Choose a category' }) }),
  description: z.string().trim().min(2, 'Description must be at least 2 characters').max(200),
  amountPaise: paiseSchema,
  spentOn: isoDateSchema.refine((d) => d <= todayISO(), 'Expense date cannot be in the future'),
});
export type ExpenseInput = z.input<typeof expenseInputSchema>;

export const expenseListQuerySchema = z.object({
  siteId: idSchema.optional(),
  category: z.enum(EXPENSE_CATEGORIES).optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  search: z.string().trim().max(100).optional(),
});

export const monthYearSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
});

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date');
export const payrollGenerateSchema = z
  .object({
    month: z.number().int().min(1).max(12).optional(),
    year: z.number().int().min(2000).max(2100).optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
  })
  .refine((v) => (v.from && v.to) || (!v.from && !v.to && v.month && v.year), 'Choose a month or a date range');
export type PayrollGenerateInput = z.infer<typeof payrollGenerateSchema>;

export const machineryRentalInputSchema = z
  .object({
    machine: z.string().trim().min(2, 'Machine name must be at least 2 characters').max(100),
    party: z.string().trim().min(2, 'Customer name must be at least 2 characters').max(100),
    partyPhone: z.string().trim().max(20).nullish().transform((v) => (v ? v : null)),
    location: z.string().trim().max(150).nullish().transform((v) => (v ? v : null)),
    unit: z.enum(RENTAL_UNITS),
    ratePaise: paiseSchema,
    quantity: z
      .number({ invalid_type_error: 'Enter the hours/days used', required_error: 'Enter the hours/days used' })
      .positive('Quantity must be greater than 0')
      .max(100000)
      .refine((q) => Math.abs(q * 100 - Math.round(q * 100)) < 1e-6, 'Use at most 2 decimal places'),
    startDate: isoDateSchema,
    endDate: isoDateSchema.nullish().transform((v) => (v ? v : null)),
    notes: z.string().trim().max(500).nullish().transform((v) => (v ? v : null)),
    organizationId: z.number().int().positive().optional(),
  })
  .refine((v) => !v.endDate || v.endDate >= v.startDate, { message: 'End date cannot be before the start date', path: ['endDate'] });
export type MachineryRentalInput = z.input<typeof machineryRentalInputSchema>;

export const machineryPaymentSchema = z.object({ amountPaise: paiseSchema });

export const machineryListQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  payment: z.enum(['PAID', 'PARTIAL', 'UNPAID']).optional(),
});
