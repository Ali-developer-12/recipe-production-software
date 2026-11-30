import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { fileURLToPath } from 'node:url';
import { createApp } from '../app.js';
import { openDb } from '../db.js';

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-phase5-'));
  process.env.JWT_SECRET = 'phase5-secret';
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'gsn123';
  const app = createApp({ dbPath: path.join(dir, 'phase5.sqlite') });
  const server = app.listen(0);
  t.after(() => { server.close(); app.locals.db.close(); });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { base: `http://127.0.0.1:${server.address().port}`, db: app.locals.db };
}

async function authorize(base) {
  const headers = { 'Content-Type': 'application/json' };
  let response = await fetch(base + '/api/login', {
    method: 'POST', headers,
    body: JSON.stringify({ username: 'admin', password: 'gsn123' })
  });
  const { token } = await response.json();
  response = await fetch(base + '/api/unlock', {
    method: 'POST', headers,
    body: JSON.stringify({ password: 'gsn123' })
  });
  const { token: unlock } = await response.json();
  return { ...headers, Authorization: `Bearer ${token}`, 'X-Unlock': unlock };
}

test('production cost calculations and saved line rates use decimal snapshots', async t => {
  const { base, db } = setup(t);
  const headers = await authorize(base);
  const firstItem = db.prepare('INSERT INTO items(name,code,price) VALUES(?,?,?)')
    .run('Pigment', 'PIG', 2.5);
  const secondItem = db.prepare('INSERT INTO items(name,code,price) VALUES(?,?,?)')
    .run('Base', 'BASE', 0.1);
  const product = db.prepare('INSERT INTO products(name) VALUES(?)').run('Paint');
  const particular = db.prepare(
    'INSERT INTO particulars(product_id,sr,type,f_code,valid) VALUES(?,1,?,?,1)'
  ).run(product.lastInsertRowid, 'White', `${product.lastInsertRowid}-1`);
  db.prepare(
    'INSERT INTO formula_lines(particular_id,item_id,value_per_kg,line_order) VALUES(?,?,?,?)'
  ).run(particular.lastInsertRowid, firstItem.lastInsertRowid, 0.125, 1);
  db.prepare(
    'INSERT INTO formula_lines(particular_id,item_id,value_per_kg,line_order) VALUES(?,?,?,?)'
  ).run(particular.lastInsertRowid, secondItem.lastInsertRowid, 0.25, 2);

  let response = await fetch(
    base + `/api/products/particular/${particular.lastInsertRowid}/formula`,
    { headers }
  );
  const formula = await response.json();
  assert.equal(formula[0].rate, 2.5);

  response = await fetch(base + `/api/products/${product.lastInsertRowid}/particulars`, { headers });
  assert.equal((await response.json())[0].cost_per_kg, 0.3375);
  response = await fetch(
    base + `/api/production/lookup/products/${product.lastInsertRowid}/particulars`,
    { headers }
  );
  assert.equal((await response.json())[0].cost_per_kg, 0.3375);

  response = await fetch(base + '/api/production/calculate', {
    method: 'POST', headers,
    body: JSON.stringify({
      product_id: product.lastInsertRowid,
      particular_id: particular.lastInsertRowid,
      quantity: 1,
      unit: 'GALLON'
    })
  });
  const calculated = await response.json();
  assert.equal(calculated.qty_in_kg, 100);
  assert.equal(calculated.total, '37.500');
  assert.equal(calculated.total_cost, 33.75);
  assert.deepEqual(calculated.lines.map(line => [line.rate, line.amount]), [
    [2.5, 31.25], [0.1, 2.5]
  ]);

  response = await fetch(base + '/api/production', {
    method: 'POST', headers,
    body: JSON.stringify({
      prod_date: '22-08-2026',
      product_id: product.lastInsertRowid,
      particular_id: particular.lastInsertRowid,
      quantity: 1,
      unit: 'GALLON'
    })
  });
  const saved = await response.json();
  assert.equal(response.status, 201);
  db.prepare('UPDATE items SET price=9 WHERE id=?').run(firstItem.lastInsertRowid);
  response = await fetch(base + `/api/products/particular/${particular.lastInsertRowid}/formula`, { headers });
  assert.equal((await response.json())[0].rate, 9);

  response = await fetch(base + `/api/production/${saved.id}`, { headers });
  const production = await response.json();
  assert.deepEqual(production.lines.map(line => [line.rate, line.amount]), [
    [2.5, 31.25], [0.1, 2.5]
  ]);

  const defaultProduct = db.prepare('INSERT INTO products(name) VALUES(?)').run('Default paint');
  response = await fetch(base + `/api/products/${defaultProduct.lastInsertRowid}/default-particular`, {
    method: 'POST', headers
  });
  const defaultParticular = await response.json();
  db.prepare(
    'INSERT INTO formula_lines(particular_id,item_id,value_per_kg,line_order) VALUES(?,?,?,1)'
  ).run(defaultParticular.id, firstItem.lastInsertRowid, 0.5);
  response = await fetch(base + `/api/products/${defaultProduct.lastInsertRowid}/default-particular`, {
    method: 'POST', headers
  });
  assert.equal((await response.json()).cost_per_kg, 4.5);

  const oldProduction = db.prepare(
    'INSERT INTO productions(prod_no,quantity,unit) VALUES(?,?,?)'
  ).run('OLD-ROW', 1, 'KG');
  db.prepare(
    'INSERT INTO production_lines(production_id,item_name,qty,line_order) VALUES(?,?,?,?)'
  ).run(oldProduction.lastInsertRowid, 'Legacy item', 2, 1);
  response = await fetch(base + `/api/production/${oldProduction.lastInsertRowid}`, { headers });
  const oldLine = (await response.json()).lines[0];
  assert.equal(oldLine.rate, null);
  assert.equal(oldLine.amount, null);
});

test('production line rate migration is idempotent and leaves existing rates null', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-phase5-migration-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dbPath = path.join(dir, 'before-migration.sqlite');
  const oldDb = new Database(dbPath);
  oldDb.exec('CREATE TABLE schema_version(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)');
  oldDb.exec(fs.readFileSync(
    fileURLToPath(new URL('../migrations/001_init.sql', import.meta.url)), 'utf8'
  ));
  oldDb.prepare('INSERT INTO schema_version(version,applied_at) VALUES(1,?)').run('old');
  oldDb.prepare('INSERT INTO productions(prod_no,quantity,unit) VALUES(?,?,?)')
    .run('LEGACY', 1, 'KG');
  oldDb.prepare(
    'INSERT INTO production_lines(production_id,item_name,qty,line_order) VALUES(1,?,?,?)'
  ).run('Legacy', 1, 1);
  oldDb.close();

  let db = openDb(dbPath);
  assert.equal(db.prepare('SELECT rate FROM production_lines WHERE id=1').get().rate, null);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM schema_version').get().count, 2);
  assert.equal(db.prepare(
    "SELECT COUNT(*) AS count FROM pragma_table_info('production_lines') WHERE name='rate'"
  ).get().count, 1);
  db.close();

  db = openDb(dbPath);
  assert.equal(db.prepare('SELECT rate FROM production_lines WHERE id=1').get().rate, null);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM schema_version').get().count, 2);
  db.close();
});

test('adding and removing particulars preserves the hidden direct formula', async t => {
  const { base, db } = setup(t);
  const headers = await authorize(base);
  const item = db.prepare('INSERT INTO items(name,code,price) VALUES(?,?,?)')
    .run('Direct item', 'DIRECT', 4);
  const product = db.prepare('INSERT INTO products(name) VALUES(?)').run('Direct product');
  let response = await fetch(base + `/api/products/${product.lastInsertRowid}/default-particular`, {
    method: 'POST', headers
  });
  const direct = await response.json();
  assert.equal(direct.cost_per_kg, null);
  db.prepare(
    'INSERT INTO formula_lines(particular_id,item_id,value_per_kg,line_order) VALUES(?,?,?,1)'
  ).run(direct.id, item.lastInsertRowid, 1);

  response = await fetch(base + `/api/products/${product.lastInsertRowid}/particulars`, {
    method: 'PUT', headers,
    body: JSON.stringify({ particulars: [{ type: 'White', valid: 1 }] })
  });
  assert.equal(response.status, 200);
  const updatedParticulars = await response.json();
  const real = updatedParticulars[0];
  assert.equal(real.cost_per_kg, null);
  const storedRows = db.prepare(
    'SELECT id,sr,type FROM particulars WHERE product_id=? ORDER BY sr'
  ).all(product.lastInsertRowid);
  assert.deepEqual(storedRows, [
    { id: direct.id, sr: 0, type: null },
    { id: real.id, sr: 1, type: 'White' }
  ]);
  assert.equal(db.prepare(
    'SELECT value_per_kg FROM formula_lines WHERE particular_id=? AND item_id=?'
  ).get(direct.id, item.lastInsertRowid).value_per_kg, 1);

  response = await fetch(base + `/api/products/${product.lastInsertRowid}/particulars`, {
    method: 'PUT', headers,
    body: JSON.stringify({ particulars: [] })
  });
  assert.deepEqual(await response.json(), []);
  const restoredDirect = db.prepare(
    'SELECT id,sr,type FROM particulars WHERE product_id=?'
  ).get(product.lastInsertRowid);
  assert.deepEqual(restoredDirect, { id: direct.id, sr: 1, type: null });
  response = await fetch(base + `/api/products/${product.lastInsertRowid}/default-particular`, {
    method: 'POST', headers
  });
  const restored = await response.json();
  assert.equal(restored.id, direct.id);
  assert.equal(restored.cost_per_kg, 4);
  response = await fetch(base + `/api/products/particular/${direct.id}/formula`, { headers });
  assert.equal((await response.json())[0].value_per_kg, 1);
});
