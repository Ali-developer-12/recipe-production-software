import { Router } from 'express';
import { formatNextVoucherNo } from '../lib/voucherNo.js';
import { validateVoucher } from '../services/vouchers.js';

export default function vouchers(db) {
  const router = Router();

  router.get('/sizes', (_req, res) => {
    const rows = db.prepare(`
      SELECT DISTINCT size
      FROM voucher_lines
      WHERE TRIM(COALESCE(size,'')) <> ''
      ORDER BY size COLLATE NOCASE
    `).all();
    res.json(rows.map(row => row.size));
  });

  router.get('/lookup/products', (_req, res) => {
    res.json(db.prepare('SELECT id,name FROM products ORDER BY name').all());
  });

  router.get('/lookup/products/:id/shades', (req, res) => {
    res.json(db.prepare(`
      SELECT id,type
      FROM particulars
      WHERE product_id=? AND valid=1 AND type IS NOT NULL
      ORDER BY sr
    `).all(Number(req.params.id)));
  });

  router.get('/next-no', (req, res) => {
    res.json({ voucher_no: formatNextVoucherNo(db, req.query.date) });
  });

  router.get('/', (req, res) => {
    const from = String(req.query.from || '');
    const to = String(req.query.to || '');
    const customerId = req.query.customer_id ? Number(req.query.customer_id) : null;
    const search = String(req.query.search || '').trim();
    let sql = `
      SELECT v.id,v.voucher_no,v.voucher_date,v.customer_name,v.total_amount,
             COUNT(l.id) AS line_count
      FROM vouchers v
      LEFT JOIN voucher_lines l ON l.voucher_id=v.id
      WHERE 1=1
    `;
    const params = [];
    if (/^\d{4}-\d{2}-\d{2}$/.test(from)) { sql += ' AND v.voucher_date>=?'; params.push(from); }
    if (/^\d{4}-\d{2}-\d{2}$/.test(to)) { sql += ' AND v.voucher_date<=?'; params.push(to); }
    if (customerId) { sql += ' AND v.customer_id=?'; params.push(customerId); }
    if (search) {
      sql += ' AND (v.voucher_no LIKE ? COLLATE NOCASE OR v.customer_name LIKE ? COLLATE NOCASE)';
      params.push(`%${search}%`, `%${search}%`);
    }
    sql += ' GROUP BY v.id ORDER BY v.voucher_date DESC,v.id DESC';
    res.json(db.prepare(sql).all(...params));
  });

  router.get('/:id', (req, res) => {
    const voucher = db.prepare('SELECT * FROM vouchers WHERE id=?').get(Number(req.params.id));
    if (!voucher) return res.status(404).json({ error: 'Voucher not found' });
    const lines = db.prepare(
      'SELECT * FROM voucher_lines WHERE voucher_id=? ORDER BY line_order,id'
    ).all(voucher.id);
    const customer = voucher.customer_id
      ? db.prepare('SELECT customer_no,city,phone,address FROM customers WHERE id=?').get(voucher.customer_id)
      : null;
    res.json({
      ...voucher,
      customer_no: customer?.customer_no ?? null,
      customer_city: customer?.city || '',
      customer_phone: customer?.phone || '',
      lines
    });
  });

  router.post('/', (req, res) => {
    const result = validateVoucher(db, req.body);
    if (result.error) return res.status(400).json({ error: result.error });
    const save = db.transaction(() => {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const voucherNo = formatNextVoucherNo(db, result.voucherDate);
        try {
          const saved = db.prepare(`
            INSERT INTO vouchers(voucher_no,voucher_date,customer_id,customer_name,remarks,total_amount,created_at)
            VALUES(?,?,?,?,?,?,?)
          `).run(
            voucherNo,
            result.voucherDate,
            result.customer.id,
            result.customer.name,
            result.remarks,
            result.totalAmount,
            new Date().toISOString()
          );
          const insert = db.prepare(`
            INSERT INTO voucher_lines(voucher_id,product_id,item_name,shade,size,qty,rate,amount,line_order)
            VALUES(?,?,?,?,?,?,?,?,?)
          `);
          for (const line of result.lines) {
            insert.run(
              saved.lastInsertRowid,
              line.product_id,
              line.item_name,
              line.shade,
              line.size,
              line.qty,
              line.rate,
              line.amount,
              line.line_order
            );
          }
          return { id: saved.lastInsertRowid, voucher_no: voucherNo };
        } catch (error) {
          if (!String(error.message).includes('UNIQUE')) throw error;
        }
      }
      throw new Error('Unable to allocate voucher number');
    });
    res.status(201).json(save());
  });

  router.put('/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM vouchers WHERE id=?').get(id);
    if (!existing) return res.status(404).json({ error: 'Voucher not found' });
    const result = validateVoucher(db, req.body);
    if (result.error) return res.status(400).json({ error: result.error });
    db.transaction(() => {
      db.prepare(`
        UPDATE vouchers
        SET voucher_date=?,customer_id=?,customer_name=?,remarks=?,total_amount=?
        WHERE id=?
      `).run(
        result.voucherDate,
        result.customer.id,
        result.customer.name,
        result.remarks,
        result.totalAmount,
        id
      );
      db.prepare('DELETE FROM voucher_lines WHERE voucher_id=?').run(id);
      const insert = db.prepare(`
        INSERT INTO voucher_lines(voucher_id,product_id,item_name,shade,size,qty,rate,amount,line_order)
        VALUES(?,?,?,?,?,?,?,?,?)
      `);
      for (const line of result.lines) {
        insert.run(id, line.product_id, line.item_name, line.shade, line.size,
          line.qty, line.rate, line.amount, line.line_order);
      }
    })();
    res.json({ ok: true, voucher_no: existing.voucher_no });
  });

  router.delete('/:id', (req, res) => {
    const result = db.prepare('DELETE FROM vouchers WHERE id=?').run(Number(req.params.id));
    if (!result.changes) return res.status(404).json({ error: 'Voucher not found' });
    res.json({ ok: true });
  });

  return router;
}
