import { describe, expect, it } from 'vitest';
import { calculatePayroll, carryForwardFrom } from '../src/lib/payroll';

const RATE = 100000; // ₹1,000.00 / day

describe('calculatePayroll', () => {
  it('full month: 26 present days at ₹1,000, no deductions', () => {
    const r = calculatePayroll({ dailyRatePaise: RATE, presentCount: 26, halfDayCount: 0, advanceTotalPaise: 0, carryForwardPaise: 0 });
    expect(r).toEqual({
      presentDays: 26,
      grossPaise: 2_600_000,
      advanceTotalPaise: 0,
      carryForwardPaise: 0,
      netPaise: 2_600_000,
      payablePaise: 2_600_000,
    });
  });

  it('counts a half day as 0.5 of a day', () => {
    const r = calculatePayroll({ dailyRatePaise: RATE, presentCount: 20, halfDayCount: 3, advanceTotalPaise: 0, carryForwardPaise: 0 });
    expect(r.presentDays).toBe(21.5);
    expect(r.grossPaise).toBe(2_150_000);
  });

  it('zero attendance gives zero gross; advances then make the net negative', () => {
    const none = calculatePayroll({ dailyRatePaise: RATE, presentCount: 0, halfDayCount: 0, advanceTotalPaise: 0, carryForwardPaise: 0 });
    expect(none).toMatchObject({ presentDays: 0, grossPaise: 0, netPaise: 0, payablePaise: 0 });

    const withAdvance = calculatePayroll({ dailyRatePaise: RATE, presentCount: 0, halfDayCount: 0, advanceTotalPaise: 50000, carryForwardPaise: 0 });
    expect(withAdvance.netPaise).toBe(-50000);
    expect(withAdvance.payablePaise).toBe(0);
  });

  it('advances exceeding gross produce a negative net that carries forward and is recovered next month', () => {
    const month1 = calculatePayroll({ dailyRatePaise: RATE, presentCount: 10, halfDayCount: 0, advanceTotalPaise: 1_500_000, carryForwardPaise: 0 });
    expect(month1.grossPaise).toBe(1_000_000);
    expect(month1.netPaise).toBe(-500_000);
    expect(month1.payablePaise).toBe(0);

    const carry = carryForwardFrom(month1.netPaise);
    expect(carry).toBe(500_000);

    const month2 = calculatePayroll({ dailyRatePaise: RATE, presentCount: 26, halfDayCount: 0, advanceTotalPaise: 0, carryForwardPaise: carry });
    expect(month2.netPaise).toBe(2_100_000);
    expect(month2.payablePaise).toBe(2_100_000);
  });

  it('can keep carrying a deficit across several months', () => {
    const m1 = calculatePayroll({ dailyRatePaise: RATE, presentCount: 2, halfDayCount: 0, advanceTotalPaise: 1_000_000, carryForwardPaise: 0 });
    const m2 = calculatePayroll({ dailyRatePaise: RATE, presentCount: 3, halfDayCount: 0, advanceTotalPaise: 0, carryForwardPaise: carryForwardFrom(m1.netPaise) });
    expect(m1.netPaise).toBe(-800_000);
    expect(m2.netPaise).toBe(-500_000);
    expect(m2.payablePaise).toBe(0);
    expect(carryForwardFrom(m2.netPaise)).toBe(500_000);
  });

  it('rate change mid-history: each month uses its own snapshot rate', () => {
    const oldRate = calculatePayroll({ dailyRatePaise: 80000, presentCount: 25, halfDayCount: 0, advanceTotalPaise: 0, carryForwardPaise: 0 });
    const newRate = calculatePayroll({ dailyRatePaise: 95000, presentCount: 25, halfDayCount: 0, advanceTotalPaise: 0, carryForwardPaise: 0 });
    expect(oldRate.grossPaise).toBe(2_000_000);
    expect(newRate.grossPaise).toBe(2_375_000);
    // Re-running with the old snapshot still reproduces the old result exactly
    expect(calculatePayroll({ dailyRatePaise: 80000, presentCount: 25, halfDayCount: 0, advanceTotalPaise: 0, carryForwardPaise: 0 })).toEqual(oldRate);
  });

  it('avoids floating-point drift with odd paise rates', () => {
    // ₹725.55 × 22.5 days = ₹16,324.875 → rounds half up to ₹16,324.88
    const r = calculatePayroll({ dailyRatePaise: 72555, presentCount: 22, halfDayCount: 1, advanceTotalPaise: 0, carryForwardPaise: 0 });
    expect(r.grossPaise).toBe(1_632_488);
    const full = calculatePayroll({ dailyRatePaise: 33333, presentCount: 30, halfDayCount: 0, advanceTotalPaise: 0, carryForwardPaise: 0 });
    expect(full.grossPaise).toBe(999_990);
  });

  it('rejects invalid input', () => {
    const ok = { dailyRatePaise: RATE, presentCount: 1, halfDayCount: 0, advanceTotalPaise: 0, carryForwardPaise: 0 };
    expect(() => calculatePayroll({ ...ok, dailyRatePaise: -1 })).toThrow(RangeError);
    expect(() => calculatePayroll({ ...ok, presentCount: 1.5 })).toThrow(RangeError);
    expect(() => calculatePayroll({ ...ok, carryForwardPaise: -10 })).toThrow(RangeError);
  });
});

describe('carryForwardFrom', () => {
  it('only carries a deficit', () => {
    expect(carryForwardFrom(-1234)).toBe(1234);
    expect(carryForwardFrom(0)).toBe(0);
    expect(carryForwardFrom(5000)).toBe(0);
    expect(carryForwardFrom(null)).toBe(0);
    expect(carryForwardFrom(undefined)).toBe(0);
  });
});
