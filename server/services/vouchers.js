import Decimal from 'decimal.js';
import { calculateVoucherLine, calculateVoucherTotal } from '../lib/voucherCalc.js';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function validateVoucher(db, body) {
  const customerId = Number(body.customer_id);
  const customer = db.prepare('SELECT id,name FROM customers WHERE id=?').get(customerId);
  if (!customer) return { error: 'Customer not found' };
  if (!validDate(body.voucher_date)) return { error: 'Valid voucher date is required' };
  if (!Array.isArray(body.lines) || body.lines.length === 0) return { error: 'At least one voucher line is required' };

  const lines = [];
  for (let index = 0; index < body.lines.length; index += 1) {
    const line = body.lines[index];
    const itemName = String(line.item_name || '').trim();
    if (!itemName) return { error: 'Item name is required' };
    if (itemName.length > 200) return { error: 'Item name is too long' };
    const qtyText = String(line.qty ?? '').trim();
    if (!qtyText || !/^(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(qtyText) ||
        !Number.isFinite(Number(qtyText)) || Number(qtyText) <= 0) {
      return { error: 'Quantity must be greater than 0 and have at most 3 decimals' };
    }
    let rate = null;
    if (String(line.rate ?? '').trim() !== '') {
      const rateText = String(line.rate).trim();
      if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(rateText) ||
          !Number.isFinite(Number(rateText)) || Number(rateText) < 0) {
        return { error: 'Rate must be non-negative and have at most 2 decimals' };
      }
      rate = Number(rateText);
    }
    const shade = String(line.shade || '').trim();
    const size = String(line.size || '').trim();
    if (shade.length > 30 || size.length > 30) return { error: 'Shade and size must be at most 30 characters' };
    if (!size && !line.product_id) return { error: 'Size is required' };
    const calculated = calculateVoucherLine(qtyText, rate);
    lines.push({
      product_id: line.product_id ? Number(line.product_id) : null,
      item_name: itemName,
      shade,
      size,
      qty: Number(qtyText),
      rate: calculated.rate,
      amount: calculated.amount,
      line_order: index + 1
    });
  }
  return {
    customer,
    voucherDate: String(body.voucher_date),
    remarks: String(body.remarks || '').trim(),
    lines,
    totalAmount: calculateVoucherTotal(lines)
  };
}
