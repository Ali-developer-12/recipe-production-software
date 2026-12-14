import { Router } from 'express';
import Decimal from 'decimal.js';
import { collapseSpaces, parseOpeningBalance, deleteCustomer } from '../services/customers.js';
import { customerBalance } from '../lib/balance.js';

export default function customers(db) {
  const router = Router();

  router.get('/:id/balance', (req, res) => {
    const balance = customerBalance(db, Number(req.params.id));
    if (balance === null) return res.status(404).json({ error: 'Customer not found' });
    res.json({
      balance,
      side: balance > 0 ? 'Dr' : balance < 0 ? 'Cr' : ''
    });
  });

  router.get('/lookup', (req, res) => {
    const search = collapseSpaces(req.query.search);
    const pattern = `%${search}%`;
    const rows = db.prepare(`
      SELECT id,customer_no,name,contact_name,phone
      FROM customers
      WHERE CAST(customer_no AS TEXT) LIKE ? COLLATE NOCASE
         OR name LIKE ? COLLATE NOCASE
         OR contact_name LIKE ? COLLATE NOCASE
         OR phone LIKE ? COLLATE NOCASE
      ORDER BY name
      LIMIT 200
    `).all(pattern, pattern, pattern, pattern);
    res.json(rows);
  });

  router.get('/', (req, res) => {
    const search = collapseSpaces(req.query.search);
    const pattern = `%${search}%`;
    const rows = db.prepare(`
      SELECT id,customer_no,name,contact_name,phone,opening_balance
      FROM customers
      WHERE CAST(customer_no AS TEXT) LIKE ? COLLATE NOCASE
         OR name LIKE ? COLLATE NOCASE
         OR contact_name LIKE ? COLLATE NOCASE
         OR phone LIKE ? COLLATE NOCASE
      ORDER BY customer_no
    `).all(pattern, pattern, pattern, pattern);
    res.json(rows);
  });

  router.get('/:id/vouchers', (req, res) => {
    const id = Number(req.params.id);
    const customer = db.prepare(`
      SELECT id,customer_no,name,contact_name,phone,opening_balance
      FROM customers WHERE id=?
    `).get(id);
    if (!customer) return res.status(404).json({ error: 'Customer not found' });
    const vouchers = db.prepare(`
      SELECT v.id,v.voucher_no,v.voucher_date,v.remarks
      FROM vouchers AS v
      WHERE v.customer_id=?
      ORDER BY v.voucher_date DESC,v.id DESC
    `).all(id);
    const qtyByVoucher = db.prepare(
      'SELECT qty FROM voucher_lines WHERE voucher_id=? ORDER BY line_order,id'
    );
    res.json({
      customer,
      vouchers: vouchers.map(voucher => ({
        ...voucher,
        total_qty: qtyByVoucher.all(voucher.id)
          .reduce((sum, line) => sum.plus(String(line.qty)), new Decimal(0))
          .toFixed(3)
      }))
    });
  });

  function validate(body, id = 0) {
    const name = collapseSpaces(body.name);
    if (!name) return { status: 400, error: 'Name is required' };
    if (name.length > 200) return { status: 400, error: 'Name is too long' };

    const contactName = collapseSpaces(body.contact_name);
    if (contactName.length > 200) return { status: 400, error: 'Customer name is too long' };
    const phone = collapseSpaces(body.phone);
    if (phone && !/^[0-9 +\-]+$/.test(phone)) {
      return { status: 400, error: 'Phone may contain only digits, spaces, + and -' };
    }
    const openingBalance = parseOpeningBalance(body.opening_balance);
    if (openingBalance === null) {
      return { status: 400, error: 'Opening balance must have at most 2 decimals' };
    }
    if (db.prepare('SELECT id FROM customers WHERE name=? COLLATE NOCASE AND id<>?').get(name, id)) {
      return { status: 409, error: 'Customer already exists' };
    }
    return { status: 200, value: {
      name,
      contact_name: contactName,
      phone,
      opening_balance: openingBalance
    } };
  }

  router.post('/', (req, res) => {
    const result = validate(req.body);
    if (result.status !== 200) return res.status(result.status).json({ error: result.error });
    const value = result.value;
    const saved = db.transaction(() => {
      const currentMax = db.prepare('SELECT COALESCE(MAX(customer_no),0) AS max_no FROM customers').get().max_no;
      const sequence = db.prepare('SELECT next_no FROM customer_no_sequence WHERE id=1').get();
      const customerNo = Math.max(Number(sequence?.next_no || 1), Number(currentMax) + 1);
      db.prepare(`
        INSERT INTO customer_no_sequence(id,next_no) VALUES(1,?)
        ON CONFLICT(id) DO UPDATE SET next_no=excluded.next_no
      `).run(customerNo + 1);
      const result = db.prepare(`
        INSERT INTO customers(customer_no,name,contact_name,phone,opening_balance)
        VALUES(?,?,?,?,?)
      `).run(customerNo, value.name, value.contact_name, value.phone, value.opening_balance);
      return { id: result.lastInsertRowid, customer_no: customerNo };
    })();
    res.status(201).json(saved);
  });

  router.put('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!db.prepare('SELECT id FROM customers WHERE id=?').get(id)) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    const result = validate(req.body, id);
    if (result.status !== 200) return res.status(result.status).json({ error: result.error });
    const value = result.value;
    db.prepare(`
      UPDATE customers
      SET name=?,contact_name=?,phone=?,opening_balance=?
      WHERE id=?
    `).run(value.name, value.contact_name, value.phone, value.opening_balance, id);
    res.json({ ok: true });
  });

  router.delete('/:id', (req, res) => {
    const result = deleteCustomer(db, Number(req.params.id));
    if (result.status !== 200) return res.status(result.status).json({ error: result.error });
    res.json({ ok: true });
  });

  return router;
}
