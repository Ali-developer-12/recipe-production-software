import { Router } from 'express';

export default function items(db) {
  const r = Router();

  r.get('/', (req, res) => {
    const search = String(req.query.search || '').trim();
    const pattern = `%${search}%`;
    res.json(db.prepare(
      'SELECT * FROM items WHERE name LIKE ? COLLATE NOCASE OR code LIKE ? COLLATE NOCASE ORDER BY id'
    ).all(pattern, pattern));
  });

  function validate(body, id = 0) {
    const name = String(body.name || '').trim();
    const code = String(body.code || '').trim();
    const priceText = String(body.price ?? '').trim();
    if (!name || !code) return 'Name and code are required';
    if (!priceText || !Number.isFinite(Number(priceText)) ||
        Number(priceText) < 0 || !/^(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(priceText)) {
      return 'Price must be numeric, non-negative, and have at most 3 decimals';
    }
    if (db.prepare('SELECT id FROM items WHERE name = ? COLLATE NOCASE AND id <> ?').get(name, id)) {
      return 'Item name already exists';
    }
    if (db.prepare('SELECT id FROM items WHERE code = ? COLLATE NOCASE AND id <> ?').get(code, id)) {
      return 'Item code already exists';
    }
    return null;
  }

  r.post('/', (req, res) => {
    const error = validate(req.body);
    if (error) return res.status(400).json({ error });
    const result = db.prepare('INSERT INTO items(name, code, price) VALUES(?, ?, ?)')
      .run(req.body.name.trim(), req.body.code.trim(), Number(req.body.price));
    res.status(201).json({ id: result.lastInsertRowid });
  });

  r.put('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!db.prepare('SELECT id FROM items WHERE id=?').get(id)) {
      return res.status(404).json({ error: 'Item not found' });
    }
    const error = validate(req.body, id);
    if (error) return res.status(400).json({ error });
    db.prepare('UPDATE items SET name=?, code=?, price=? WHERE id=?')
      .run(req.body.name.trim(), req.body.code.trim(), Number(req.body.price), id);
    res.json({ ok: true });
  });

  r.delete('/:id', (req, res) => {
    const id = Number(req.params.id);
    const used = db.prepare(
      `SELECT p.name, pa.type
       FROM formula_lines f
       JOIN particulars pa ON pa.id=f.particular_id
       JOIN products p ON p.id=pa.product_id
       WHERE f.item_id=?`
    ).get(id);
    if (used) {
      return res.status(409).json({
        error: `Item is used in formula of ${used.name} / ${used.type || 'default'}`
      });
    }
    db.prepare('DELETE FROM items WHERE id=?').run(id);
    res.json({ ok: true });
  });
  return r;
}
