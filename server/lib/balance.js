import Decimal from 'decimal.js';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export function customerBalance(db, customerId, asOfDate) {
  const customer = db.prepare(
    'SELECT opening_balance FROM customers WHERE id=?'
  ).get(Number(customerId));
  if (!customer) return null;
  let balance = new Decimal(customer.opening_balance || 0);

  let voucherSql = 'SELECT COALESCE(SUM(total_amount),0) AS total FROM vouchers WHERE customer_id=?';
  const voucherParams = [Number(customerId)];
  if (asOfDate) {
    voucherSql += ' AND voucher_date<=?';
    voucherParams.push(asOfDate);
  }
  const vouchers = db.prepare(voucherSql).get(...voucherParams);
  balance = balance.plus(new Decimal(vouchers.total || 0));

  let receiptSql = 'SELECT COALESCE(SUM(amount),0) AS total FROM receipts WHERE customer_id=?';
  const receiptParams = [Number(customerId)];
  if (asOfDate) {
    receiptSql += ' AND receipt_date<=?';
    receiptParams.push(asOfDate);
  }
  const receipts = db.prepare(receiptSql).get(...receiptParams);
  balance = balance.minus(new Decimal(receipts.total || 0));
  return balance.toDecimalPlaces(2).toNumber();
}
