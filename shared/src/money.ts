const inr = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Format paise (integer) as ₹ with Indian digit grouping, e.g. 123456789 -> ₹12,34,567.89 */
export function formatINR(paise: number): string {
  const negative = paise < 0;
  const text = inr.format(Math.abs(paise) / 100);
  return `${negative ? '-' : ''}₹${text}`;
}

/** Plain number string with 2 decimals (for CSV), e.g. 150050 -> "1500.50" */
export function paiseToRupeesString(paise: number): string {
  const negative = paise < 0;
  const abs = Math.abs(Math.round(paise));
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${negative ? '-' : ''}${whole}.${frac}`;
}

/**
 * Parse a user-entered rupee amount ("1,250.5") to paise without float maths.
 * Returns null when the text is not a valid amount with at most 2 decimals.
 */
export function rupeesToPaise(input: string | number): number | null {
  const text = String(input).replace(/,/g, '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, frac = ''] = text.split('.');
  const paise = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return Number.isSafeInteger(paise) ? paise : null;
}

/** Convert paise to an editable rupee string for form inputs. */
export function paiseToInputValue(paise: number): string {
  return paiseToRupeesString(paise).replace(/\.00$/, '');
}
