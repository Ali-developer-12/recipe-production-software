import { Router } from 'express';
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
      SELECT id,name,city
      FROM customers
      WHERE name LIKE ? COLLATE NOCASE OR city LIKE ? COLLATE NOCASE
      ORDER BY name
      LIMIT 200
    `).all(pattern, pattern);
    res.json(rows);
  });

  router.get('/', (req, res) => {
    const search = collapseSpaces(req.query.search);
    const pattern = `%${search}%`;
    const rows = db.prepare(`
      SELECT id,name,city,phone,address,opening_balance
      FROM customers
      WHERE name LIKE ? COLLATE NOCASE
         OR city LIKE ? COLLATE NOCASE
         OR phone LIKE ? COLLATE NOCASE
      ORDER BY name
    `).all(pattern, pattern, pattern);
    res.json(rows);
  });

  function validate(body, id = 0) {
    const name = collapseSpaces(body.name);
    if (!name) return { status: 400, error: 'Name is required' };
    if (name.length > 200) return { status: 400, error: 'Name is too long' };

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
      city: collapseSpaces(body.city),
      phone,
      address: collapseSpaces(body.address),
      opening_balance: openingBalance
    } };
  }

  router.post('/', (req, res) => {
    const result = validate(req.body);
    if (result.status !== 200) return res.status(result.status).json({ error: result.error });
    const value = result.value;
    const saved = db.prepare(`
      INSERT INTO customers(name,city,phone,address,opening_balance)
      VALUES(?,?,?,?,?)
    `).run(value.name, value.city, value.phone, value.address, value.opening_balance);
    res.status(201).json({ id: saved.lastInsertRowid });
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
      SET name=?,city=?,phone=?,address=?,opening_balance=?
      WHERE id=?
    `).run(value.name, value.city, value.phone, value.address, value.opening_balance, id);
    res.json({ ok: true });
  });

  router.delete('/:id', (req, res) => {
    const result = deleteCustomer(db, Number(req.params.id));
    if (result.status !== 200) return res.status(result.status).json({ error: result.error });
    res.json({ ok: true });
  });

  return router;
}
