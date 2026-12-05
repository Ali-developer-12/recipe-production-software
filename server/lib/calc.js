import Decimal from 'decimal.js';

Decimal.set({ precision: 40 });

export function enterQuantityError(quantity) {
  if (quantity === '' || quantity === null || quantity === undefined) return 'Enter quantity';
  const value = new Decimal(String(quantity));
  if (!value.isFinite() || value.lte(0)) return 'Enter quantity';
  return null;
}

export function calculateLines(formulaLines, quantity, unit) {
  const quantityError = enterQuantityError(quantity);
  if (quantityError) return { error: quantityError };
  if (!Array.isArray(formulaLines) || formulaLines.length === 0) {
    return { error: 'No formula defined' };
  }
  const qtyInKg = unit === 'GALLON'
    ? new Decimal(String(quantity)).times(100)
    : new Decimal(String(quantity));
  const lines = formulaLines.map(line => {
    const qty = new Decimal(String(line.value_per_kg)).times(qtyInKg).toFixed(3);
    return {
      item_name: line.item_name,
      qty
    };
  });
  const total = lines.reduce(
    (sum, line) => sum.plus(new Decimal(line.qty)),
    new Decimal(0)
  ).toFixed(3);
  return { lines, total, qty_in_kg: qtyInKg.toNumber() };
}
