import Decimal from 'decimal.js';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export function round2(value) {
  try {
    return new Decimal(value || 0).toDecimalPlaces(2).toNumber();
  } catch {
    return 0;
  }
}

export function calculateVoucherLine(qty, rate) {
  if (rate === null || rate === undefined || String(rate).trim() === '') {
    return { amount: 0, rate: null };
  }
  const amount = new Decimal(qty).times(new Decimal(rate)).toDecimalPlaces(2).toNumber();
  return { amount, rate: round2(rate) };
}

export function calculateVoucherTotal(lines) {
  const total = (Array.isArray(lines) ? lines : []).reduce(
    (sum, line) => sum.plus(new Decimal(line.amount || 0)),
    new Decimal(0)
  );
  return total.toDecimalPlaces(2).toNumber();
}
