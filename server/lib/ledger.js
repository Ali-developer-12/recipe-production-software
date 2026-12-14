import Decimal from 'decimal.js';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

function validIso(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function previousDay(value) {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day - 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function compactParticulars(lines) {
  const text = lines.map(line =>
    `${line.item_name}${line.shade ? ` ${line.shade}` : ''}${line.size ? ` ${line.size}` : ''} ×${new Decimal(line.qty || 0).toDecimalPlaces(3).toString()}`
  ).join('; ');
  return text.length > 140 ? `${text.slice(0, 139)}…` : text;
}

export function validateLedgerRange(customerId, from, to) {
  if (!customerId) return 'Customer is required';
  if (!validIso(from) || !validIso(to)) return 'Valid date range is required';
  if (from > to) return 'From date must not be after To date';
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const diff = (new Date(ty, tm - 1, td) - new Date(fy, fm - 1, fd)) / 86400000;
  if (diff > 365 * 5 + 2) return 'Date range must not exceed 5 years';
  return null;
}

export function buildLedger(customer, opening, vouchers, receipts, from, to) {
  let running = new Decimal(opening || 0);
  let debit = new Decimal(0);
  let credit = new Decimal(0);
  let hasUnpriced = false;
  const events = [];

  for (const voucher of vouchers) {
    if (voucher.voucher_date < from || voucher.voucher_date > to) continue;
    const lines = Array.isArray(voucher.lines) ? voucher.lines : [];
    const unpriced = lines.some(line => line.rate == null);
    if (unpriced) hasUnpriced = true;
    const amount = new Decimal(voucher.total_amount || 0).toDecimalPlaces(2);
    debit = debit.plus(amount);
    running = running.plus(amount);
    events.push({
      date: voucher.voucher_date,
      type: 'VOUCHER',
      doc_no: voucher.voucher_no,
      particulars: compactParticulars(lines),
      debit: amount.toNumber(),
      credit: null,
      balance: running.toDecimalPlaces(2).toNumber(),
      id: voucher.id
    });
  }

  for (const receipt of receipts) {
    if (receipt.receipt_date < from || receipt.receipt_date > to) continue;
    const amount = new Decimal(receipt.amount || 0).toDecimalPlaces(2);
    credit = credit.plus(amount);
    running = running.minus(amount);
    const parts = [`${receipt.mode ? receipt.mode[0] + receipt.mode.slice(1).toLowerCase() : 'Cash'}`];
    if (receipt.reference) parts.push(receipt.reference);
    if (receipt.remarks) parts.push(receipt.remarks);
    events.push({
      date: receipt.receipt_date,
      type: 'RECEIPT',
      doc_no: receipt.receipt_no,
      particulars: parts.join(' · '),
      debit: null,
      credit: amount.toNumber(),
      balance: running.toDecimalPlaces(2).toNumber(),
      id: receipt.id
    });
  }

  events.sort((a, b) => a.date.localeCompare(b.date) ||
    (a.type === 'VOUCHER' ? 0 : 1) - (b.type === 'VOUCHER' ? 0 : 1) ||
    a.doc_no.localeCompare(b.doc_no));

  let sortedRunning = new Decimal(opening || 0);
  for (const event of events) {
    if (event.debit != null) sortedRunning = sortedRunning.plus(new Decimal(event.debit));
    if (event.credit != null) sortedRunning = sortedRunning.minus(new Decimal(event.credit));
    event.balance = sortedRunning.toDecimalPlaces(2).toNumber();
  }

  const goodsMap = new Map();
  for (const voucher of vouchers) {
    if (voucher.voucher_date < from || voucher.voucher_date > to) continue;
    for (const line of voucher.lines || []) {
      const key = [String(line.item_name || '').toLowerCase(),
        String(line.shade || '').toLowerCase(), String(line.size || '').toLowerCase()].join('|');
      const prior = goodsMap.get(key);
      if (prior) prior.total_qty = new Decimal(prior.total_qty).plus(new Decimal(line.qty || 0)).toNumber();
      else goodsMap.set(key, {
        item_name: line.item_name,
        shade: line.shade || '',
        size: line.size || '',
        total_qty: new Decimal(line.qty || 0).toNumber()
      });
    }
  }
  const goods = [...goodsMap.values()].sort((a, b) =>
    a.item_name.localeCompare(b.item_name, undefined, { sensitivity: 'base' }) ||
    a.shade.localeCompare(b.shade, undefined, { sensitivity: 'base' }) ||
    a.size.localeCompare(b.size, undefined, { sensitivity: 'base' }));
  for (const row of goods) row.total_qty = new Decimal(row.total_qty).toDecimalPlaces(3).toNumber();

  return {
    customer: {
      id: customer.id,
      name: customer.name,
      city: customer.city || '',
      phone: customer.phone || '',
      address: customer.address || ''
    },
    from,
    to,
    opening: new Decimal(opening || 0).toDecimalPlaces(2).toNumber(),
    rows: events,
    totals: {
      debit: debit.toDecimalPlaces(2).toNumber(),
      credit: credit.toDecimalPlaces(2).toNumber()
    },
    closing: sortedRunning.toDecimalPlaces(2).toNumber(),
    goods,
    has_unpriced_vouchers: hasUnpriced
  };
}

export { previousDay, validIso };
