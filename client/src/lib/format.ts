import { formatINR, monthLabel, todayISO } from '@ems/shared';

export { formatINR, monthLabel, todayISO };

const dateFmt = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
const shortFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function toUTC(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export const formatDate = (iso: string) => dateFmt.format(toUTC(iso));
export const formatShortDate = (iso: string) => shortFmt.format(toUTC(iso));

/** 22.5 -> "22.5", 22 -> "22" */
export const formatDays = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
