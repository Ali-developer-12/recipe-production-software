import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createApp } from '../app.js';
import { calculateLines } from '../lib/calc.js';
import { nextProductionNo } from '../lib/prodNo.js';

test('production calculation uses decimal 1 gallon = 100 kg rule', () => {
  assert.equal(calculateLines([{ item_name: 'WATER', value_per_kg: 0.296 }], 5, 'KG').lines[0].qty, '1.480');
  assert.equal(calculateLines([{ item_name: 'WATER', value_per_kg: 0.296 }], 2, 'GALLON').lines[0].qty, '59.200');
  assert.equal(calculateLines([{ item_name: 'A', value_per_kg: 1 }], 1, 'GALLON').total, '100.000');
  assert.equal(calculateLines([], 1, 'KG').error, 'No formula defined');
  assert.equal(calculateLines([{ item_name: 'A', value_per_kg: 1 }], 0, 'KG').error, 'Enter quantity');
  assert.equal(calculateLines([{ item_name: 'A', value_per_kg: 1 }], '', 'KG').error, 'Enter quantity');
});

test('production number rolls by month and increments sequence', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-prodno-'));
  process.env.JWT_SECRET = 'phase3-test';
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'gsn123';
  const app = createApp({ dbPath: path.join(dir, 'prod.sqlite') });
  const db = app.locals.db;
  assert.equal(nextProductionNo(db, '22-08-2026'), '2608001');
  db.prepare(
    'INSERT INTO productions(prod_no,prod_date,quantity,unit) VALUES(?,?,?,?)'
  ).run('2608024', '22-08-2026', 1, 'KG');
  assert.equal(nextProductionNo(db, '22-08-2026'), '2608025');
  assert.equal(nextProductionNo(db, '08-09-2026'), '2609001');
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('production API calculates, saves snapshots and navigates', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-phase3-'));
  process.env.JWT_SECRET = 'phase3-test';
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'gsn123';
  const app = createApp({ dbPath: path.join(dir, 'phase3.sqlite') });
  const server = app.listen(0);
  t.after(() => { server.close(); app.locals.db.close(); });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const db = app.locals.db;

  const login = await fetch(base + '/api/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'gsn123' })
  });
  const { token } = await login.json();
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  const item = db.prepare('INSERT INTO items(name,code,price) VALUES(?,?,?)')
    .run('WATER', 'WATER', 0);
  const product = db.prepare('INSERT INTO products(name) VALUES(?)').run('AAM GUTKA');
  const particular = db.prepare(
    'INSERT INTO particulars(product_id,sr,type,f_code,valid) VALUES(?,?,?,?,1)'
  ).run(product.lastInsertRowid, 1, 'WHITE', `${product.lastInsertRowid}-1`);
  db.prepare(
    'INSERT INTO formula_lines(particular_id,item_id,value_per_kg,line_order) VALUES(?,?,?,?)'
  ).run(particular.lastInsertRowid, item.lastInsertRowid, 1, 1);

  const gallon = await fetch(base + '/api/production/calculate', {
    method: 'POST', headers,
    body: JSON.stringify({
      product_id: product.lastInsertRowid,
      particular_id: particular.lastInsertRowid,
      quantity: 1,
      unit: 'GALLON'
    })
  });
  assert.equal(gallon.status, 200);
  assert.equal((await gallon.json()).total, '100.000');

  const saved = await fetch(base + '/api/production', {
    method: 'POST', headers,
    body: JSON.stringify({
      prod_date: '22-08-2026',
      product_id: product.lastInsertRowid,
      particular_id: particular.lastInsertRowid,
      quantity: 1,
      unit: 'GALLON'
    })
  });
  assert.equal(saved.status, 201);
  const savedData = await saved.json();
  assert.equal(savedData.prod_no, '2608001');

  const reopened = await fetch(base + `/api/production/${savedData.id}`, { headers });
  assert.equal(reopened.status, 200);
  const snapshot = await reopened.json();
  assert.equal(snapshot.product_name, 'AAM GUTKA');
  assert.equal(snapshot.shade, 'WHITE');
  assert.equal(snapshot.lines[0].item_name, 'WATER');
});
