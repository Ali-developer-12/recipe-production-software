import { Router } from 'express';
import { collapseSpaces } from '../services/customers.js';

function normalizeShades(value) {
  if (!Array.isArray(value)) return { error: 'Shades must be a list' };
  const shades = value.map(collapseSpaces);
  if (shades.some(shade => !shade || shade.length > 30)) {
    return { error: 'Each shade must be 1 to 30 characters' };
  }
  const unique = new Set(shades.map(shade => shade.toLocaleLowerCase()));
  if (unique.size !== shades.length) return { status: 409, error: 'Shade already exists' };
  return { shades };
}

function itemName(value) {
  const name = collapseSpaces(value);
  if (!name) return { error: 'Item name is required' };
  if (name.length > 200) return { error: 'Item name is too long' };
  return { name };
}

function conflictResponse(error, res) {
  if (String(error.message).includes('UNIQUE constraint failed')) {
    return res.status(409).json({ error: 'An item, shade, or size with that name already exists' });
  }
  throw error;
}

export default function voucherItems(db) {
  const router = Router();

  function getItem(id) {
    const item = db.prepare('SELECT id,name FROM voucher_items WHERE id=?').get(id);
    if (!item) return null;
    return {
      ...item,
      shades: db.prepare(
        'SELECT id,shade FROM voucher_item_shades WHERE item_id=? ORDER BY id'
      ).all(id)
    };
  }

  router.get('/', (req, res) => {
    const search = `%${collapseSpaces(req.query.search)}%`;
    const items = db.prepare(`
      SELECT id,name FROM voucher_items
      WHERE name LIKE ? COLLATE NOCASE
      ORDER BY name COLLATE NOCASE
    `).all(search);
    res.json(items.map(item => ({
      ...item,
      shades: db.prepare(
        'SELECT id,shade FROM voucher_item_shades WHERE item_id=? ORDER BY id'
      ).all(item.id).map(row => row.shade)
    })));
  });

  router.post('/', (req, res) => {
    const nameResult = itemName(req.body.name);
    const shadesResult = normalizeShades(req.body.shades);
    if (nameResult.error) return res.status(400).json({ error: nameResult.error });
    if (shadesResult.error) return res.status(shadesResult.status || 400).json({ error: shadesResult.error });
    try {
      const id = db.transaction(() => {
        const inserted = db.prepare('INSERT INTO voucher_items(name) VALUES(?)')
          .run(nameResult.name);
        const addShade = db.prepare('INSERT INTO voucher_item_shades(item_id,shade) VALUES(?,?)');
        for (const shade of shadesResult.shades) addShade.run(inserted.lastInsertRowid, shade);
        return inserted.lastInsertRowid;
      })();
      res.status(201).json(getItem(id));
    } catch (error) {
      conflictResponse(error, res);
    }
  });

  router.put('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1 || !getItem(id)) {
      return res.status(404).json({ error: 'Voucher item not found' });
    }
    const nameResult = itemName(req.body.name);
    const shadesResult = normalizeShades(req.body.shades);
    if (nameResult.error) return res.status(400).json({ error: nameResult.error });
    if (shadesResult.error) return res.status(shadesResult.status || 400).json({ error: shadesResult.error });
    try {
      db.transaction(() => {
        db.prepare('UPDATE voucher_items SET name=? WHERE id=?').run(nameResult.name, id);
        db.prepare('DELETE FROM voucher_item_shades WHERE item_id=?').run(id);
        const addShade = db.prepare('INSERT INTO voucher_item_shades(item_id,shade) VALUES(?,?)');
        for (const shade of shadesResult.shades) addShade.run(id, shade);
      })();
      res.json(getItem(id));
    } catch (error) {
      conflictResponse(error, res);
    }
  });

  router.delete('/:id', (req, res) => {
    const result = db.prepare('DELETE FROM voucher_items WHERE id=?').run(Number(req.params.id));
    if (!result.changes) return res.status(404).json({ error: 'Voucher item not found' });
    res.json({ ok: true });
  });

  return router;
}

export function voucherSizes(db) {
  const router = Router();
  router.get('/', (_req, res) => {
    res.json(db.prepare('SELECT id,name FROM voucher_sizes ORDER BY name COLLATE NOCASE').all());
  });

  router.post('/', (req, res) => {
    const name = collapseSpaces(req.body.name);
    if (!name) return res.status(400).json({ error: 'Size name is required' });
    if (name.length > 30) return res.status(400).json({ error: 'Size name must be at most 30 characters' });
    db.prepare('INSERT INTO voucher_sizes(name) VALUES(?) ON CONFLICT(name) DO NOTHING').run(name);
    res.status(200).json(db.prepare(
      'SELECT id,name FROM voucher_sizes WHERE name=? COLLATE NOCASE'
    ).get(name));
  });

  router.delete('/:id', (req, res) => {
    const result = db.prepare('DELETE FROM voucher_sizes WHERE id=?').run(Number(req.params.id));
    if (!result.changes) return res.status(404).json({ error: 'Voucher size not found' });
    res.json({ ok: true });
  });

  return router;
}
