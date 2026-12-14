import { Router } from 'express';
import { customerBalance } from '../lib/balance.js';
import { buildLedger, validateLedgerRange, previousDay } from '../lib/ledger.js';

export default function ledger(db) {
  const router = Router();

  router.get('/', (req, res) => {
    const customerId = Number(req.query.customer_id);
    const customer = db.prepare(
      'SELECT id,name,city,phone,address FROM customers WHERE id=?'
    ).get(customerId);
    if (!customer) return res.status(404).json({ error: 'Customer not found' });
    const from = String(req.query.from || '');
    const to = String(req.query.to || '');
    const error = validateLedgerRange(customerId, from, to);
    if (error) return res.status(400).json({ error });

    const opening = customerBalance(db, customerId, previousDay(from));
    const vouchers = db.prepare(`
      SELECT id,voucher_no,voucher_date,total_amount
      FROM vouchers
      WHERE customer_id=? AND voucher_date>=? AND voucher_date<=?
      ORDER BY voucher_date,id
    `).all(customerId, from, to);
    const lineMap = new Map();
    if (vouchers.length) {
      const placeholders = vouchers.map(() => '?').join(',');
      const lines = db.prepare(`
        SELECT voucher_id,item_name,shade,size,qty,rate,line_order
        FROM voucher_lines
        WHERE voucher_id IN (${placeholders})
        ORDER BY voucher_id,line_order,id
      `).all(...vouchers.map(row => row.id));
      for (const line of lines) {
        const list = lineMap.get(line.voucher_id) || [];
        list.push(line);
        lineMap.set(line.voucher_id, list);
      }
    }
    const vouchersWithLines = vouchers.map(voucher => ({
      ...voucher,
      lines: lineMap.get(voucher.id) || []
    }));
    const receipts = db.prepare(`
      SELECT id,receipt_no,receipt_date,amount,mode,reference,remarks
      FROM receipts
      WHERE customer_id=? AND receipt_date>=? AND receipt_date<=?
      ORDER BY receipt_date,id
    `).all(customerId, from, to);

    res.json(buildLedger(customer, opening, vouchersWithLines, receipts, from, to));
  });

  return router;
}
