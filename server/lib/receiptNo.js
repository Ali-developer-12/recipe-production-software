export function formatReceiptNo(dateText) {
  let date;
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(dateText || ''))) {
    const [year, month, day] = dateText.split('-').map(Number);
    date = new Date(year, month - 1, day);
  } else if (/^\d{2}-\d{2}-\d{4}$/.test(String(dateText || ''))) {
    const [day, month, year] = dateText.split('-').map(Number);
    date = new Date(year, month - 1, day);
  } else {
    date = new Date();
  }
  return `R${String(date.getFullYear()).slice(-2)}${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function formatNextReceiptNo(db, dateText) {
  const prefix = formatReceiptNo(dateText);
  const rows = db.prepare(
    'SELECT receipt_no FROM receipts WHERE receipt_no LIKE ? ORDER BY receipt_no'
  ).all(`${prefix}%`);
  let next = 1;
  for (const row of rows) {
    const sequence = Number(String(row.receipt_no).slice(5));
    if (Number.isInteger(sequence) && sequence >= next) next = sequence + 1;
  }
  return `${prefix}${String(next).padStart(3, '0')}`;
}
