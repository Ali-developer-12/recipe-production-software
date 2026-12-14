import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { createApp } from '../app.js';
import { openDb } from '../db.js';

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-phase14-'));
  process.env.JWT_SECRET = 'phase14-secret';
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'gsn123';
  const app = createApp({ dbPath: path.join(dir, 'phase14.sqlite') });
  const server = app.listen(0);
  t.after(() => { server.close(); app.locals.db.close(); });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { base: `http://127.0.0.1:${server.address().port}`, db: app.locals.db };
}

async function login(base) {
  const response = await fetch(base + '/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'gsn123' })
  });
  return (await response.json()).token;
}

test('customers receive durable sequential numbers and lookup searches new fields', async t => {
  const { base } = setup(t);
  const token = await login(base);
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  const create = async (name, contact_name, phone = '0300-1234567') => {
    const response = await fetch(base + '/api/customers', {
      method: 'POST', headers, body: JSON.stringify({ name, contact_name, phone })
    });
    assert.equal(response.status, 201);
    return response.json();
  };
  const first = await create('ZAHEER PAINT STORE', 'ZAHEER', '999999');
  const second = await create('ALI HARDWARE', 'ALI RAZA', '888888');
  assert.equal(first.customer_no, 1);
  assert.equal(second.customer_no, 2);

  await fetch(base + `/api/customers/${first.id}`, { method: 'DELETE', headers });
  const third = await create('NEW PAINT STORE', 'TEST NAME', '777777');
  assert.equal(third.customer_no, 3);

  const response = await fetch(base + '/api/customers/lookup?search=3', { headers });
  const rows = await response.json();
  assert.deepEqual(rows.map(row => row.customer_no), [3]);
  assert.equal(rows[0].name, 'NEW PAINT STORE');
  assert.equal(rows[0].contact_name, 'TEST NAME');
});

test('customer voucher view returns only that customer sorted newest first with precise total qty', async t => {
  const { base, db } = setup(t);
  const token = await login(base);
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  const customer = db.prepare(
    'INSERT INTO customers(customer_no,name,contact_name,phone,opening_balance) VALUES(?,?,?,?,?)'
  ).run(1, 'SHOP A', 'PERSON A', '', 0);
  const other = db.prepare(
    'INSERT INTO customers(customer_no,name,contact_name,phone,opening_balance) VALUES(?,?,?,?,?)'
  ).run(2, 'SHOP B', '', '', 0);
  const insertVoucher = db.prepare(`
    INSERT INTO vouchers(voucher_no,voucher_date,customer_id,customer_name,remarks,total_amount)
    VALUES(?,?,?,?,?,?)
  `);
  const older = insertVoucher.run('2608001', '2026-08-01', customer.lastInsertRowid, 'SHOP A', 'Older', 0);
  const newer = insertVoucher.run('2608002', '2026-08-02', customer.lastInsertRowid, 'SHOP A', 'Newer', 0);
  insertVoucher.run('2608003', '2026-08-03', other.lastInsertRowid, 'SHOP B', 'Other', 0);
  const addLine = db.prepare(`
    INSERT INTO voucher_lines(voucher_id,item_name,shade,size,qty,amount,line_order)
    VALUES(?,?,?,?,?,?,?)
  `);
  addLine.run(older.lastInsertRowid, 'A', '', '', 0.1, 0, 1);
  addLine.run(older.lastInsertRowid, 'B', '', '', 0.2, 0, 2);
  addLine.run(newer.lastInsertRowid, 'C', '', '', 1.25, 0, 1);

  const response = await fetch(base + `/api/customers/${customer.lastInsertRowid}/vouchers`, { headers });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.customer.customer_no, 1);
  assert.deepEqual(result.vouchers.map(row => row.voucher_no), ['2608002', '2608001']);
  assert.equal(result.vouchers[1].total_qty, '0.300');
});

test('voucher items and shades create, replace, reject duplicates, and delete independently', async t => {
  const { base, db } = setup(t);
  const token = await login(base);
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  let response = await fetch(base + '/api/voucher-items', {
    method: 'POST', headers,
    body: JSON.stringify({ name: 'ECO WEATHER SHIELD(V)', shades: ['MIX SHADE(ROYAL)', 'WHITE'] })
  });
  assert.equal(response.status, 201);
  const item = await response.json();
  assert.deepEqual(item.shades.map(shade => shade.shade), ['MIX SHADE(ROYAL)', 'WHITE']);

  response = await fetch(base + '/api/voucher-items', {
    method: 'POST', headers,
    body: JSON.stringify({ name: 'eco weather shield(v)', shades: [] })
  });
  assert.equal(response.status, 409);

  response = await fetch(base + `/api/voucher-items/${item.id}`, {
    method: 'PUT', headers,
    body: JSON.stringify({ name: item.name, shades: ['GUARD', '1218'] })
  });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).shades.map(shade => shade.shade), ['GUARD', '1218']);

  response = await fetch(base + `/api/voucher-items/${item.id}`, {
    method: 'PUT', headers,
    body: JSON.stringify({ name: item.name, shades: ['White', 'white'] })
  });
  assert.equal(response.status, 409);

  const second = await fetch(base + '/api/voucher-items', {
    method: 'POST', headers,
    body: JSON.stringify({ name: 'OTHER ITEM', shades: ['SHADE A', 'SHADE B', 'SHADE C'] })
  });
  assert.equal(second.status, 201);
  const secondItem = await second.json();
  const third = await fetch(base + '/api/voucher-items', {
    method: 'POST', headers,
    body: JSON.stringify({ name: 'THIRD ITEM', shades: ['SHADE 1', 'SHADE 2', 'SHADE 3', 'SHADE 4'] })
  });
  assert.equal(third.status, 201);
  const thirdItem = await third.json();
  db.prepare('INSERT INTO vouchers(voucher_no,voucher_date,customer_name,total_amount) VALUES(?,?,?,?)')
    .run('2608001', '2026-08-01', 'Snapshot', 0);
  db.prepare(`
    INSERT INTO voucher_lines(voucher_id,item_name,shade,size,qty,amount,line_order)
    VALUES(1,?,?,?,?,?,1)
  `).run('ECO WEATHER SHIELD(V)', 'MIX SHADE(ROYAL)', 'GALLON', 1, 0);

  response = await fetch(base + `/api/voucher-items/${item.id}`, { method: 'DELETE', headers });
  assert.equal(response.status, 200);
  assert.equal(db.prepare('SELECT item_name FROM voucher_lines WHERE voucher_id=1').get().item_name, 'ECO WEATHER SHIELD(V)');
  response = await fetch(base + `/api/voucher-items/${secondItem.id}`, { method: 'DELETE', headers });
  assert.equal(response.status, 200);
  response = await fetch(base + `/api/voucher-items/${thirdItem.id}`, { method: 'DELETE', headers });
  assert.equal(response.status, 200);
});

test('voucher sizes seed from saved lines and upsert case-insensitively', async t => {
  const { base, db } = setup(t);
  const token = await login(base);
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  db.prepare('INSERT INTO vouchers(voucher_no,voucher_date,customer_name,total_amount) VALUES(?,?,?,?)')
    .run('2608001', '2026-08-01', 'Snapshot', 0);

  const sizesResponse = await fetch(base + '/api/voucher-sizes', { headers });
  assert.deepEqual(await sizesResponse.json(), []);

  let response = await fetch(base + '/api/voucher-sizes', {
    method: 'POST', headers, body: JSON.stringify({ name: 'BKT' })
  });
  assert.equal(response.status, 200);
  const first = await response.json();
  response = await fetch(base + '/api/voucher-sizes', {
    method: 'POST', headers, body: JSON.stringify({ name: ' bkt ' })
  });
  assert.equal((await response.json()).id, first.id);
  response = await fetch(base + `/api/voucher-sizes/${first.id}`, { method: 'DELETE', headers });
  assert.equal(response.status, 200);
});

test('migration backfills customers by id and is repeat-safe without changing vouchers', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-phase14-backfill-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dbPath = path.join(dir, 'legacy.sqlite');
  const db = new Database(dbPath);
  db.exec('CREATE TABLE schema_version(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)');
  const migrationDir = path.resolve('server/migrations');
  for (let version = 1; version <= 6; version += 1) {
    const file = fs.readdirSync(migrationDir).find(name => name.startsWith(String(version).padStart(3, '0')));
    db.exec(fs.readFileSync(path.join(migrationDir, file), 'utf8'));
    db.prepare('INSERT INTO schema_version(version,applied_at) VALUES(?,?)').run(version, 'legacy');
  }
  db.prepare('INSERT INTO customers(id,name) VALUES(?,?)').run(8, 'LATER ID');
  db.prepare('INSERT INTO customers(id,name) VALUES(?,?)').run(3, 'EARLIER ID');
  db.prepare('INSERT INTO vouchers(voucher_no,voucher_date,customer_name,total_amount) VALUES(?,?,?,?)')
    .run('2608001', '2026-08-01', 'Saved Snapshot', 0);
  db.prepare(`
    INSERT INTO voucher_lines(voucher_id,item_name,shade,size,qty,amount,line_order)
    VALUES(1,?,?,?,?,?,1)
  `).run('Old Item', '', 'GALLON', 1, 0);
  db.prepare(`
    INSERT INTO voucher_lines(voucher_id,item_name,shade,size,qty,amount,line_order)
    VALUES(1,?,?,?,?,?,2)
  `).run('Old Item', '', 'gallon', 1, 0);
  db.close();

  let upgraded = openDb(dbPath);
  assert.deepEqual(upgraded.prepare('SELECT id,customer_no FROM customers ORDER BY id').all(),
    [{ id: 3, customer_no: 1 }, { id: 8, customer_no: 2 }]);
  assert.equal(upgraded.prepare('SELECT customer_name FROM vouchers').get().customer_name, 'Saved Snapshot');
  assert.equal(upgraded.prepare('SELECT next_no FROM customer_no_sequence WHERE id=1').get().next_no, 3);
  assert.deepEqual(upgraded.prepare('SELECT name FROM voucher_sizes ORDER BY name').all(), [{ name: 'GALLON' }]);
  upgraded.close();
  upgraded = openDb(dbPath);
  assert.equal(upgraded.prepare('SELECT COUNT(*) AS count FROM schema_version').get().count, 7);
  assert.equal(upgraded.prepare('SELECT COUNT(*) AS count FROM customers').get().count, 2);
  upgraded.close();
});
