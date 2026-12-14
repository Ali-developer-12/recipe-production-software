function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function validateReceipt(db, body) {
  const customerId = Number(body.customer_id);
  const customer = db.prepare('SELECT id,name FROM customers WHERE id=?').get(customerId);
  if (!customer) return { error: 'Customer not found' };
  if (!validDate(body.receipt_date)) return { error: 'Valid receipt date is required' };

  const amountText = String(body.amount ?? '').trim();
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(amountText) ||
      !Number.isFinite(Number(amountText)) || Number(amountText) <= 0) {
    return { error: 'Amount must be greater than 0 and have at most 2 decimals' };
  }
  const mode = String(body.mode || 'CASH').toUpperCase();
  if (!['CASH', 'BANK', 'CHEQUE'].includes(mode)) return { error: 'Invalid receipt mode' };
  const reference = String(body.reference || '').trim();
  const remarks = String(body.remarks || '').trim();
  if (reference.length > 60) return { error: 'Reference must be at most 60 characters' };
  if (remarks.length > 200) return { error: 'Remarks must be at most 200 characters' };
  return {
    customer,
    receiptDate: String(body.receipt_date),
    amount: Number(amountText),
    mode,
    reference,
    remarks
  };
}
