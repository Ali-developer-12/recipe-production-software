import Decimal from 'decimal.js';

Decimal.set({ precision: 40 });

export function particularCostPerKg(db, particularId) {
  const rows = db.prepare(
    `SELECT f.value_per_kg, i.price AS rate
     FROM formula_lines f
     JOIN items i ON i.id=f.item_id
     WHERE f.particular_id=?`
  ).all(particularId);
  if (!rows.length) return null;
  return rows.reduce(
    (total, row) => total.plus(
      new Decimal(String(row.value_per_kg)).times(String(row.rate))
    ),
    new Decimal(0)
  ).toNumber();
}

export function amountForRateAndQuantity(rate, quantity) {
  if (rate === null || rate === undefined) return null;
  return new Decimal(String(rate))
    .times(String(quantity))
    .toDecimalPlaces(2)
    .toNumber();
}

export function addParticularCosts(db, particulars) {
  return particulars.map(particular => ({
    ...particular,
    cost_per_kg: particularCostPerKg(db, particular.id)
  }));
}
