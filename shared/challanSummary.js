import Decimal from 'decimal.js';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export function buildChallanSummary(lines) {
  const grouped = new Map();
  let total = new Decimal(0);

  for (const line of lines) {
    const itemName = String(line.item_name || '').trim();
    const size = String(line.size || '').trim();
    const quantity = new Decimal(String(line.qty));
    const key = `${itemName.toLocaleLowerCase()}\u0000${size.toLocaleLowerCase()}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.quantity = existing.quantity.plus(quantity);
    } else {
      grouped.set(key, { item_name: itemName, size, quantity });
    }
    total = total.plus(quantity);
  }

  const rows = [...grouped.values()]
    .sort((left, right) => left.item_name.localeCompare(right.item_name, undefined, { sensitivity: 'base' }) ||
      left.size.localeCompare(right.size, undefined, { sensitivity: 'base' }))
    .map(row => ({
      item_name: row.item_name,
      size: row.size,
      qty: row.quantity.toString()
    }));

  return { rows, total: total.toString() };
}
