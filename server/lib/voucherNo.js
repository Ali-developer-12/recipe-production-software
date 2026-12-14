function parseVoucherDate(dateText) {
  let year;
  let month;
  let day;
  const text = String(dateText || '');
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const display = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text);
  if (iso) {
    [, year, month, day] = iso;
  } else if (display) {
    [, day, month, year] = display;
  } else {
    const now = new Date();
    year = String(now.getFullYear());
    month = String(now.getMonth() + 1).padStart(2, '0');
    day = String(now.getDate()).padStart(2, '0');
  }
  const parsed = new Date(Number(year), Number(month) - 1, Number(day));
  if (parsed.getFullYear() !== Number(year) ||
      parsed.getMonth() !== Number(month) - 1 ||
      parsed.getDate() !== Number(day)) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  }
  return { year: Number(year), month: Number(month) };
}

export function formatVoucherNo(dateText) {
  const { year, month } = parseVoucherDate(dateText);
  return `${String(year).padStart(4, '0')}${String(month).padStart(2, '0')}`;
}

export function formatNextVoucherNo(db, dateText) {
  const { year, month } = parseVoucherDate(dateText);
  const prefix = `${String(year).padStart(4, '0')}${String(month).padStart(2, '0')}`;
  const legacyPrefix = `${String(year).slice(-2)}${String(month).padStart(2, '0')}`;
  const from = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
  const nextMonth = new Date(year, month, 1);
  const to = `${String(nextMonth.getFullYear()).padStart(4, '0')}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}-01`;
  const rows = db.prepare(`
    SELECT voucher_no FROM vouchers
    WHERE voucher_date>=? AND voucher_date<?
  `).all(from, to);
  let next = 1;
  for (const row of rows) {
    const number = String(row.voucher_no || '');
    const numberPrefix = number.startsWith(prefix) ? prefix
      : number.startsWith(legacyPrefix) ? legacyPrefix : '';
    if (!numberPrefix) continue;
    const suffix = number.slice(numberPrefix.length);
    if (!/^\d+$/.test(suffix)) continue;
    const sequence = Number(suffix);
    if (Number.isSafeInteger(sequence) && sequence >= next) next = sequence + 1;
  }
  return `${prefix}${String(next).padStart(3, '0')}`;
}
