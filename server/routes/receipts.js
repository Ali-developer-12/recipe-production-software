import { Router } from 'express';
import { formatNextReceiptNo } from '../lib/receiptNo.js';
import { validateReceipt } from '../services/receipts.js';

export default function receipts(db) {
  const router = Router();

  router.get('/', (req, res) => {
    const from = String(req.query.from || '');
    const to = String(req.query.to || '');
    const customerId = req.query.customer_id ? Number(req.query.customer_id) : null;
    const search = String(req.query.search || '').trim();
    let sql = `SELECT id,receipt_no,receipt_date,customer_name,amount,mode,reference,remarks
               FROM receipts WHERE 1=1`;
    const params = [];
    if (/^\d{4}-\d{2}-\d{2}$/.test(from)) { sql += ' AND receipt_date>=?'; params.push(from); }
    if (/^\d{4}-\d{2}-\d{2}$/.test(to)) { sql += ' AND receipt_date<=?'; params.push(to); }
    if (customerId) { sql += ' AND customer_id=?'; params.push(customerId); }
    if (search) {
      sql += ' AND (reference LIKE ? COLLATE NOCASE OR remarks LIKE ? COLLATE NOCASE)';
      params.push(`%${search}%`, `%${search}%`);
    }
    sql += ' ORDER BY receipt_date DESC,id DESC';
    res.json(db.prepare(sql).all(...params));
  });

  router.get('/next-no', (req, res) => {
    res.json({ receipt_no: formatNextReceiptNo(db, req.query.date) });
  });

  router.get('/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM receipts WHERE id=?').get(Number(req.params.id));
    if (!row) return res.status(404).json({ error: 'Receipt not found' });
    res.json(row);
  });

  router.post('/', (req, res) => {
    const result = validateReceipt(db, req.body);
    if (result.error) return res.status(400).json({ error: result.error });
    const save = db.transaction(() => {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const receiptNo = formatNextReceiptNo(db, result.receiptDate);
        try {
          const saved = db.prepare(`
            INSERT INTO receipts(receipt_no,receipt_date,customer_id,customer_name,amount,mode,reference,remarks,created_at)
            VALUES(?,?,?,?,?,?,?,?,?)
          `).run(
            receiptNo,
            result.receiptDate,
            result.customer.id,
            result.customer.name,
            result.amount,
            result.mode,
            result.reference,
            result.remarks,
            new Date().toISOString()
          );
          return { id: saved.lastInsertRowid, receipt_no: receiptNo };
        } catch (error) {
          if (!String(error.message).includes('UNIQUE')) throw error;
        }
      }
      throw new Error('Unable to allocate receipt number');
    });
    res.status(201).json(save());
  });

  router.put('/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM receipts WHERE id=?').get(id);
    if (!existing) return res.status(404).json({ error: 'Receipt not found' });
    const result = validateReceipt(db, req.body);
    if (result.error) return res.status(400).json({ error: result.error });
    db.prepare(`
      UPDATE receipts
      SET receipt_date=?,customer_id=?,customer_name=?,amount=?,mode=?,reference=?,remarks=?
      WHERE id=?
    `).run(
      result.receiptDate,
      result.customer.id,
      result.customer.name,
      result.amount,
      result.mode,
      result.reference,
      result.remarks,
      id
    );
    res.json({ ok: true, receipt_no: existing.receipt_no });
  });

  router.delete('/:id', (req, res) => {
    const result = db.prepare('DELETE FROM receipts WHERE id=?').run(Number(req.params.id));
    if (!result.changes) return res.status(404).json({ error: 'Receipt not found' });
    res.json({ ok: true });
  });

  return router;
}
