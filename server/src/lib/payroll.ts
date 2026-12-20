export interface PayrollInput {
  /** Rate for the month, in paise (snapshot taken at generation time). */
  dailyRatePaise: number;
  presentCount: number;
  halfDayCount: number;
  /** Sum of advances paid in the month, in paise. */
  advanceTotalPaise: number;
  /** Amount still owed from the previous month's negative net, in paise (>= 0). */
  carryForwardPaise: number;
}

export interface PayrollResult {
  presentDays: number;
  grossPaise: number;
  advanceTotalPaise: number;
  carryForwardPaise: number;
  /** May be negative; a negative net is carried into the next month. */
  netPaise: number;
  /** What is actually paid out: never below zero. */
  payablePaise: number;
}

function assertWholeNonNegative(name: string, value: number) {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative integer (got ${value})`);
  }
}

/**
 * Pure payroll maths in integer paise (no floating point).
 *   present_days = present + 0.5 × half_days
 *   gross        = present_days × daily_rate   (half a paisa rounds up)
 *   net          = gross − advances − carry_forward
 *   payable      = max(net, 0)
 */
export function calculatePayroll(input: PayrollInput): PayrollResult {
  const { dailyRatePaise, presentCount, halfDayCount, advanceTotalPaise, carryForwardPaise } = input;
  assertWholeNonNegative('dailyRatePaise', dailyRatePaise);
  assertWholeNonNegative('presentCount', presentCount);
  assertWholeNonNegative('halfDayCount', halfDayCount);
  assertWholeNonNegative('advanceTotalPaise', advanceTotalPaise);
  assertWholeNonNegative('carryForwardPaise', carryForwardPaise);

  // Work in half-day units so the arithmetic stays integral.
  const halfDayUnits = presentCount * 2 + halfDayCount;
  const grossPaise = Math.floor((halfDayUnits * dailyRatePaise + 1) / 2);
  const netPaise = grossPaise - advanceTotalPaise - carryForwardPaise;

  return {
    presentDays: halfDayUnits / 2,
    grossPaise,
    advanceTotalPaise,
    carryForwardPaise,
    netPaise,
    payablePaise: Math.max(netPaise, 0),
  };
}

/** Amount carried into the next month from a month's net (only a deficit carries). */
export function carryForwardFrom(previousNetPaise: number | null | undefined): number {
  return previousNetPaise !== null && previousNetPaise !== undefined && previousNetPaise < 0 ? -previousNetPaise : 0;
}
