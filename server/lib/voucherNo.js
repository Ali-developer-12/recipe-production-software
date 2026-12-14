export function formatVoucherNo(dateText) {
  let date;
  if (/^\d{2}-\d{2}-\d{4}$/.test(String(dateText || ''))) {
    const [day, month, year] = dateText.split('-').map(Number);
    date = new Date(year, month - 1, day);
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(String(dateText || ''))) {
    const [year, month, day] = dateText.split('-').map(Number);
    date = new Date(year, month - 1, day);
  } else {
    date = new Date();
  }
  const prefix = `${String(date.getFullYear()).slice(-2)}${String(date.getMonth() + 1).padStart(2, '0')}`;
  return prefix;
}

export function formatNextVoucherNo(db, dateText) {
  const prefix = formatVoucherNo(dateText);
  const rows = db.prepare(
    'SELECT voucher_no FROM vouchers WHERE voucher_no LIKE ? ORDER BY voucher_no'
  ).all(`${prefix}%`);
  let next = 1;
  for (const row of rows) {
    const sequence = Number(String(row.voucher_no).slice(4));
    if (Number.isInteger(sequence) && sequence >= next) next = sequence + 1;
  }
  return `${prefix}${String(next).padStart(3, '0')}`;
}
