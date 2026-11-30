import { Router } from 'express';
import { calculateLines } from '../lib/calc.js';
import { addParticularCosts, amountForRateAndQuantity } from '../lib/cost.js';
import { nextProductionNo } from '../lib/prodNo.js';

export default function production(db) {
  const router = Router();

  router.get('/lookup/products', (_req, res) => {
    res.json(db.prepare('SELECT id,name FROM products ORDER BY id').all());
  });

  router.get('/lookup/products/:id/particulars', (req, res) => {
    const particulars = db.prepare(
      'SELECT id,type,f_code FROM particulars WHERE product_id=? AND valid=1 AND type IS NOT NULL ORDER BY sr'
    ).all(Number(req.params.id));
    res.json(addParticularCosts(db, particulars));
  });

  function formulaFor(productId, particularId) {
    const product = db.prepare('SELECT id,name FROM products WHERE id=?').get(productId);
    if (!product) return { error: 'Product not found' };
    let particular = particularId
      ? db.prepare(
          'SELECT id,type,valid FROM particulars WHERE id=? AND product_id=?'
        ).get(particularId, productId)
      : null;
    if (!particular) {
      particular = db.prepare(
        'SELECT id,type,valid FROM particulars WHERE product_id=? AND type IS NULL LIMIT 1'
      ).get(productId);
    }
    if (!particular) {
      particular = db.prepare(
        'SELECT id,type,valid FROM particulars WHERE product_id=? AND type IS NOT NULL AND valid=1 ORDER BY sr LIMIT 1'
      ).get(productId);
    }
    if (!particular) return { product, particular: null, lines: [] };
    if (particular.type !== null && particular.valid !== 1) return { product, particular, lines: [] };
    const lines = db.prepare(
      `SELECT i.name AS item_name, i.price AS rate, f.value_per_kg
       FROM formula_lines f JOIN items i ON i.id=f.item_id
       WHERE f.particular_id=? ORDER BY f.line_order,f.id`
    ).all(particular.id);
    return { product, particular, lines };
  }

  router.post('/calculate', (req, res) => {
    const quantity = req.body.quantity;
    const unit = req.body.unit === 'GALLON' ? 'GALLON' : 'KG';
    const formula = formulaFor(Number(req.body.product_id), req.body.particular_id || null);
    if (formula.error) return res.status(400).json({ error: formula.error });
    if (String(quantity) === '' || quantity === null || quantity === undefined ||
        !Number.isFinite(Number(quantity)) || Number(quantity) <= 0) {
      return res.status(400).json({ error: 'Enter quantity' });
    }
    if (formula.lines.length === 0) return res.status(400).json({ error: 'No formula defined' });
    res.json(calculateLines(formula.lines, quantity, unit));
  });

  router.get('/', (_req, res) => {
    res.json(db.prepare('SELECT * FROM productions ORDER BY id').all());
  });

  router.get('/next-no', (req, res) => {
    res.json({ prod_no: nextProductionNo(db, req.query.date) });
  });

  router.get('/:id', (req, res) => {
    const productionRow = db.prepare('SELECT * FROM productions WHERE id=?').get(Number(req.params.id));
    if (!productionRow) return res.status(404).json({ error: 'Production not found' });
    const lines = db.prepare(
      'SELECT item_name,qty,rate,line_order FROM production_lines WHERE production_id=? ORDER BY line_order'
    ).all(productionRow.id);
    res.json({
      ...productionRow,
      lines: lines.map(line => ({
        ...line,
        amount: amountForRateAndQuantity(line.rate, line.qty)
      }))
    });
  });

  router.post('/', (req, res) => {
    const quantity = req.body.quantity;
    const unit = req.body.unit === 'GALLON' ? 'GALLON' : 'KG';
    if (!req.body.product_id) return res.status(400).json({ error: 'Select a product' });
    if (String(quantity) === '' || quantity === null || quantity === undefined ||
        !Number.isFinite(Number(quantity)) || Number(quantity) <= 0) {
      return res.status(400).json({ error: 'Enter quantity' });
    }
    const formula = formulaFor(Number(req.body.product_id), req.body.particular_id || null);
    if (formula.error) return res.status(400).json({ error: formula.error });
    const realParticulars = db.prepare(
      'SELECT id FROM particulars WHERE product_id=? AND type IS NOT NULL AND valid=1'
    ).all(formula.product.id);
    if (realParticulars.length && (!formula.particular || formula.particular.type === null)) {
      return res.status(400).json({ error: 'Shade is required' });
    }
    if (formula.lines.length === 0) return res.status(400).json({ error: 'No formula defined' });
    const calculated = calculateLines(formula.lines, quantity, unit);

    const save = db.transaction(() => {
      let prodNo;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        prodNo = nextProductionNo(db, req.body.prod_date);
        try {
          const result = db.prepare(
            `INSERT INTO productions
             (prod_no,prod_date,product_id,product_name,particular_id,shade,quantity,unit,created_at)
             VALUES(?,?,?,?,?,?,?,?,?)`
          ).run(
            prodNo,
            req.body.prod_date || '',
            formula.product.id,
            formula.product.name,
            formula.particular?.id || null,
            formula.particular?.type || null,
            Number(quantity),
            unit,
            new Date().toISOString()
          );
          const insertLine = db.prepare(
            'INSERT INTO production_lines(production_id,item_name,qty,rate,line_order) VALUES(?,?,?,?,?)'
          );
          calculated.lines.forEach((line, index) =>
            insertLine.run(
              result.lastInsertRowid, line.item_name, Number(line.qty), line.rate, index + 1
            )
          );
          return result.lastInsertRowid;
        } catch (error) {
          if (!String(error.message).includes('UNIQUE')) throw error;
        }
      }
      throw new Error('Unable to allocate production number');
    });
    const id = save();
    res.status(201).json({ id, prod_no: db.prepare('SELECT prod_no FROM productions WHERE id=?').get(id).prod_no });
  });

  router.put('/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM productions WHERE id=?').get(id);
    if (!existing) return res.status(404).json({ error: 'Production not found' });
    const changed = req.body.changed !== false &&
      (Number(req.body.product_id) !== existing.product_id ||
       Number(req.body.particular_id || 0) !== (existing.particular_id || 0) ||
       Number(req.body.quantity) !== existing.quantity ||
       req.body.unit !== existing.unit);
    if (!changed) return res.json({ ok: true });

    const quantity = req.body.quantity;
    const unit = req.body.unit === 'GALLON' ? 'GALLON' : 'KG';
    if (!Number.isFinite(Number(quantity)) || Number(quantity) <= 0) {
      return res.status(400).json({ error: 'Enter quantity' });
    }
    const formula = formulaFor(Number(req.body.product_id), req.body.particular_id || null);
    if (formula.lines.length === 0) return res.status(400).json({ error: 'No formula defined' });
    const calculated = calculateLines(formula.lines, quantity, unit);
    db.transaction(() => {
      db.prepare(
        'UPDATE productions SET product_id=?,product_name=?,particular_id=?,shade=?,quantity=?,unit=?,prod_date=? WHERE id=?'
      ).run(
        formula.product.id,
        formula.product.name,
        formula.particular?.id || null,
        formula.particular?.type || null,
        Number(quantity),
        unit,
        req.body.prod_date || existing.prod_date,
        id
      );
      db.prepare('DELETE FROM production_lines WHERE production_id=?').run(id);
      const insertLine = db.prepare(
        'INSERT INTO production_lines(production_id,item_name,qty,rate,line_order) VALUES(?,?,?,?,?)'
      );
      calculated.lines.forEach((line, index) =>
        insertLine.run(id, line.item_name, Number(line.qty), line.rate, index + 1)
      );
    })();
    res.json({ ok: true });
  });

  router.delete('/:id', (req, res) => {
    const result = db.prepare('DELETE FROM productions WHERE id=?').run(Number(req.params.id));
    if (!result.changes) return res.status(404).json({ error: 'Production not found' });
    res.json({ ok: true });
  });

  return router;
}
