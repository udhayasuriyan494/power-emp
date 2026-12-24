import { APP_TIMEZONE } from './constants';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidISODate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/** Today's date (YYYY-MM-DD) in the business timezone. */
export function todayISO(now: Date = new Date(), timeZone: string = APP_TIMEZONE): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** The end date is the last usable day; no end date means the subscription never expires. */
export function isSubscriptionExpired(org: { subscriptionEndsAt?: string | null } | null | undefined, today = todayISO()): boolean {
  return Boolean(org?.subscriptionEndsAt && org.subscriptionEndsAt < today);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toISODate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/** Inclusive first/last ISO dates of a month. */
export function monthRange(year: number, month: number): { from: string; to: string } {
  return { from: toISODate(year, month, 1), to: toISODate(year, month, daysInMonth(year, month)) };
}

export function prevMonth(year: number, month: number): { year: number; month: number } {
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}

export function nextMonth(year: number, month: number): { year: number; month: number } {
  return month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
}

export interface PayPeriod {
  /** 1-based position within the month */
  index: number;
  from: string;
  to: string;
}

/**
 * Pay periods inside a month. Monthly staff (cycleDays null/0) have one period; staff paid every
 * N days get consecutive N-day blocks from the 1st, the last block ending on the month's last day.
 */
export function payPeriods(year: number, month: number, cycleDays: number | null | undefined): PayPeriod[] {
  const last = daysInMonth(year, month);
  if (!cycleDays) return [{ index: 1, from: toISODate(year, month, 1), to: toISODate(year, month, last) }];
  const periods: PayPeriod[] = [];
  let start = 1;
  while (start <= last) {
    let end = Math.min(start + cycleDays - 1, last);
    if (last - end === 1) end = last; // a single leftover day (the 31st) joins the final block
    periods.push({ index: periods.length + 1, from: toISODate(year, month, start), to: toISODate(year, month, end) });
    start = end + 1;
  }
  return periods;
}

export function monthOf(isoDate: string): { year: number; month: number } {
  return { year: Number(isoDate.slice(0, 4)), month: Number(isoDate.slice(5, 7)) };
}

/** Compare (year, month) pairs: negative if a is before b. */
export function compareMonth(a: { year: number; month: number }, b: { year: number; month: number }): number {
  return a.year * 12 + a.month - (b.year * 12 + b.month);
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function monthLabel(year: number, month: number): string {
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

/** Day-of-week (0 = Sunday) for an ISO date. */
export function weekdayOf(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
