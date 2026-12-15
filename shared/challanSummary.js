import Decimal from 'decimal.js';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export function buildChallanSummary(lines) {
  const grouped = new Map();
  let total = new Decimal(0);

  for (const line of lines) {
    const normalize = value => String(value || '').trim().replace(/\s+/g, ' ');
    const itemName = normalize(line.item_name);
    const shade = normalize(line.shade);
    const size = normalize(line.size);
    const quantity = new Decimal(String(line.qty));
    const key = [itemName, shade, size].map(value => value.toLocaleLowerCase()).join('\u0000');
    const existing = grouped.get(key);
    if (existing) {
      existing.quantity = existing.quantity.plus(quantity);
    } else {
      grouped.set(key, { item_name: itemName, shade, size, quantity });
    }
    total = total.plus(quantity);
  }

  const rows = [...grouped.values()]
    .sort((left, right) => left.item_name.localeCompare(right.item_name, undefined, { sensitivity: 'base' }) ||
      left.shade.localeCompare(right.shade, undefined, { sensitivity: 'base' }) ||
      left.size.localeCompare(right.size, undefined, { sensitivity: 'base' }))
    .map(row => ({
      item_name: row.item_name,
      shade: row.shade,
      size: row.size,
      qty: row.quantity.toString()
    }));

  return { rows, total: total.toString() };
}
