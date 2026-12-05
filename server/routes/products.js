import { Router } from 'express';
import Decimal from 'decimal.js';
import { addParticularCosts, particularCostPerKg } from '../lib/cost.js';

export default function products(db) {
  const router = Router();

  router.get('/', (_req, res) => {
    res.json(db.prepare('SELECT * FROM products ORDER BY id').all());
  });

  router.post('/', (req, res) => {
    const name = String(req.body.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Product name is required' });
    if (db.prepare('SELECT id FROM products WHERE name=? COLLATE NOCASE').get(name)) {
      return res.status(400).json({ error: 'Product name already exists' });
    }
    const result = db.prepare('INSERT INTO products(name) VALUES(?)').run(name);
    res.status(201).json({ id: result.lastInsertRowid, name });
  });

  router.put('/:id', (req, res) => {
    const id = Number(req.params.id);
    const name = String(req.body.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Product name is required' });
    if (db.prepare('SELECT id FROM products WHERE name=? COLLATE NOCASE AND id<>?').get(name, id)) {
      return res.status(400).json({ error: 'Product name already exists' });
    }
    const result = db.prepare('UPDATE products SET name=? WHERE id=?').run(name, id);
    if (!result.changes) return res.status(404).json({ error: 'Product not found' });
    res.json({ ok: true });
  });

  router.delete('/:id', (req, res) => {
    const id = Number(req.params.id);
    const result = db.prepare('DELETE FROM products WHERE id=?').run(id);
    if (!result.changes) return res.status(404).json({ error: 'Product not found' });
    res.json({ ok: true });
  });

  router.get('/:id/particulars', (req, res) => {
    const id = Number(req.params.id);
    const particulars = db.prepare(
      'SELECT id,product_id,sr,type,f_code,valid FROM particulars WHERE product_id=? AND type IS NOT NULL ORDER BY sr'
    ).all(id);
    res.json(addParticularCosts(db, particulars));
  });

  router.post('/:id/default-particular', (req, res) => {
    const productId = Number(req.params.id);
    const real = db.prepare(
      'SELECT id FROM particulars WHERE product_id=? AND type IS NOT NULL LIMIT 1'
    ).get(productId);
    if (real) return res.status(400).json({ error: 'Product already has real particulars' });
    let particular = db.prepare(
      'SELECT id,sr FROM particulars WHERE product_id=? AND type IS NULL LIMIT 1'
    ).get(productId);
    if (!particular) {
      const fCode = `${productId}-1`;
      const result = db.prepare(
        'INSERT INTO particulars(product_id,sr,type,f_code,valid) VALUES(?,1,NULL,?,1)'
      ).run(productId, fCode);
      particular = { id: result.lastInsertRowid };
    } else if (particular.sr !== 1) {
      db.prepare('UPDATE particulars SET sr=1,f_code=?,valid=1 WHERE id=?')
        .run(`${productId}-1`, particular.id);
    }
    res.json({
      id: particular.id,
      product_id: productId,
      sr: 1,
      type: null,
      f_code: `${productId}-1`,
      valid: 1,
      cost_per_kg: particularCostPerKg(db, particular.id)
    });
  });

  router.put('/:id/particulars', (req, res) => {
    const productId = Number(req.params.id);
    if (!db.prepare('SELECT id FROM products WHERE id=?').get(productId)) {
      return res.status(404).json({ error: 'Product not found' });
    }
    const rows = Array.isArray(req.body.particulars) ? req.body.particulars : [];
    const realRows = rows.filter(row => String(row.type || '').trim());
    const types = new Set();
    for (const row of realRows) {
      const type = String(row.type).trim();
      if (!type) continue;
      const key = type.toLowerCase();
      if (types.has(key)) return res.status(400).json({ error: 'Particular type already exists' });
      types.add(key);
    }

    const save = db.transaction(() => {
      let direct = db.prepare(
        'SELECT id FROM particulars WHERE product_id=? AND type IS NULL LIMIT 1'
      ).get(productId);
      if (realRows.length) {
        if (direct) {
          db.prepare('UPDATE particulars SET sr=0,f_code=? WHERE id=?')
            .run(`${productId}-1`, direct.id);
        } else {
          const result = db.prepare(
            'INSERT INTO particulars(product_id,sr,type,f_code,valid) VALUES(?,0,NULL,?,1)'
          ).run(productId, `${productId}-1`);
          direct = { id: result.lastInsertRowid };
        }
      }
      db.prepare('DELETE FROM particulars WHERE product_id=? AND type IS NOT NULL').run(productId);
      if (!realRows.length && direct) {
        db.prepare('UPDATE particulars SET sr=1,f_code=?,valid=1 WHERE id=?')
          .run(`${productId}-1`, direct.id);
      }
      let sr = 1;
      for (const row of realRows) {
        const type = String(row.type).trim();
        const fCode = `${productId}-${sr}`;
        db.prepare(
          'INSERT INTO particulars(product_id,sr,type,f_code,valid) VALUES(?,?,?,?,?)'
        ).run(productId, sr, type, fCode, row.valid === false ? 0 : 1);
        sr += 1;
      }
    });
    save();
    const particulars = db.prepare(
      'SELECT id,product_id,sr,type,f_code,valid FROM particulars WHERE product_id=? AND type IS NOT NULL ORDER BY sr'
    ).all(productId);
    res.json(addParticularCosts(db, particulars));
  });

  router.get('/particular/:id/formula', (req, res) => {
    const id = Number(req.params.id);
    res.json(db.prepare(
      `SELECT f.id, f.item_id, i.name AS item_name, i.code AS item_code,
              i.price AS rate, f.value_per_kg, f.line_order
       FROM formula_lines f
       JOIN items i ON i.id=f.item_id
       WHERE f.particular_id=? ORDER BY f.line_order, f.id`
    ).all(id));
  });

  router.put('/particular/:id/formula', (req, res) => {
    const particularId = Number(req.params.id);
    if (!db.prepare('SELECT id FROM particulars WHERE id=?').get(particularId)) {
      return res.status(404).json({ error: 'Particular not found' });
    }
    const lines = Array.isArray(req.body.lines) ? req.body.lines : [];
    const itemIds = new Set();
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const itemId = Number(line.item_id);
      const text = String(line.value_per_kg ?? '').trim();
      if (!itemId) return res.status(400).json({ error: 'Formula item is required' });
      if (!db.prepare('SELECT id FROM items WHERE id=?').get(itemId)) {
        return res.status(400).json({ error: 'Formula item not found' });
      }
      if (!/^(?:\d+(?:\.\d{0,6})?|\.\d{1,6})$/.test(text) || new Decimal(text).lte(0)) {
        return res.status(400).json({ error: 'Value must be numeric, greater than 0, and have at most 6 decimals' });
      }
      if (itemIds.has(itemId)) return res.status(400).json({ error: 'Duplicate material in formula' });
      itemIds.add(itemId);
    }

    const save = db.transaction(() => {
      db.prepare('DELETE FROM formula_lines WHERE particular_id=?').run(particularId);
      const insert = db.prepare(
        'INSERT INTO formula_lines(particular_id,item_id,value_per_kg,line_order) VALUES(?,?,?,?)'
      );
      lines.forEach((line, index) => insert.run(
        particularId, Number(line.item_id), Number(line.value_per_kg), index + 1
      ));
    });
    save();
    res.json({ ok: true });
  });

  return router;
}
