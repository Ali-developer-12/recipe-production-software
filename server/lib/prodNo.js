import Decimal from 'decimal.js';

export function nextProductionNo(db, dateText) {
  const date = dateText && /^\d{2}-\d{2}-\d{4}$/.test(dateText)
    ? dateText
    : null;
  const now = date ? new Date(
    Number(date.slice(6, 10)),
    Number(date.slice(3, 5)) - 1,
    Number(date.slice(0, 2))
  ) : new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const prefix = `${yy}${mm}`;

  const rows = db.prepare(
    'SELECT prod_no FROM productions WHERE prod_no LIKE ? ORDER BY prod_no'
  ).all(`${prefix}%`);
  const numbers = rows
    .map(row => Number(String(row.prod_no).slice(4)))
    .filter(Number.isInteger);
  const next = numbers.length ? Math.max(...numbers) + 1 : 1;
  return `${prefix}${String(next).padStart(3, '0')}`;
}
