import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createApp } from '../app.js';
import { openDb } from '../db.js';
import { formatVoucherNo, formatNextVoucherNo } from '../lib/voucherNo.js';
import { calculateVoucherLine, calculateVoucherTotal } from '../lib/voucherCalc.js';
import { deleteCustomer } from '../services/customers.js';

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-phase10-'));
  process.env.JWT_SECRET = 'phase10-secret';
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'gsn123';
  const app = createApp({ dbPath: path.join(dir, 'phase10.sqlite') });
  const server = app.listen(0);
  t.after(() => { server.close(); app.locals.db.close(); });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { base: `http://127.0.0.1:${server.address().port}`, app, db: app.locals.db };
}

async function login(base) {
  const response = await fetch(base + '/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'gsn123' })
  });
  return (await response.json()).token;
}

test('voucher numbering uses year-month prefix and rolls per month', t => {
  assert.equal(formatVoucherNo('22-08-2026'), '202608');
  assert.equal(formatVoucherNo('2026-08-22'), '202608');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-voucher-no-'));
  const db = openDb(path.join(dir, 'number.sqlite'));
  assert.equal(formatNextVoucherNo(db, '2026-08-22'), '202608001');
  db.prepare(
    'INSERT INTO vouchers(voucher_no,voucher_date,customer_name,total_amount) VALUES(?,?,?,?)'
  ).run('2608007', '2026-08-22', 'Legacy', 0);
  assert.equal(formatNextVoucherNo(db, '2026-08-22'), '202608008');
  db.prepare(
    'INSERT INTO vouchers(voucher_no,voucher_date,customer_name,total_amount) VALUES(?,?,?,?)'
  ).run('202608008', '2026-08-23', 'Current', 0);
  assert.equal(formatNextVoucherNo(db, '2026-08-22'), '202608009');
  assert.equal(formatNextVoucherNo(db, '2026-09-22'), '202609001');
  assert.equal(formatNextVoucherNo(db, '2027-01-01'), '202701001');
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('voucher calculations use 2-decimal half-up amounts', () => {
  assert.equal(calculateVoucherLine('0.5', '120').amount, 60);
  assert.equal(calculateVoucherLine('3', '99.99').amount, 299.97);
  assert.equal(calculateVoucherLine('1', '').amount, 0);
  assert.equal(calculateVoucherLine('1', null).rate, null);
  assert.equal(calculateVoucherTotal([
    { amount: 60 }, { amount: 299.97 }, { amount: 0 }
  ]), 359.97);
});

test('voucher CRUD, snapshots, update, delete and rollback', async t => {
  const { base, db } = setup(t);
  const token = await login(base);
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  const customer = db.prepare(
    'INSERT INTO customers(name,city,phone,address,opening_balance) VALUES(?,?,?,?,?)'
  ).run('SNAPSHOT CUSTOMER', 'RWP', '0300-1234567', '', 100);
  const product = db.prepare('INSERT INTO products(name) VALUES(?)').run('AAM GUTKA');
  const payload = {
    voucher_date: '2026-08-22',
    customer_id: customer.lastInsertRowid,
    remarks: 'Test issue',
    lines: [
      { product_id: product.lastInsertRowid, item_name: 'AAM GUTKA', shade: 'WHITE', size: 'GALLON', qty: '5', rate: '120' },
      { product_id: product.lastInsertRowid, item_name: 'AAM GUTKA', shade: 'WHITE', size: 'BAG', qty: '2.5', rate: '' }
    ]
  };

  let response = await fetch(base + '/api/vouchers', {
    method: 'POST', headers, body: JSON.stringify(payload)
  });
  assert.equal(response.status, 201);
  const created = await response.json();
  assert.equal(created.voucher_no, '202608001');

  response = await fetch(base + `/api/vouchers/${created.id}`, { headers });
  assert.equal(response.status, 200);
  const loaded = await response.json();
  assert.equal(loaded.customer_name, 'SNAPSHOT CUSTOMER');
  assert.equal(loaded.lines.length, 2);
  assert.equal(loaded.total_amount, 600);
  assert.equal(loaded.lines[1].rate, null);

  db.prepare('UPDATE customers SET name=? WHERE id=?').run('RENAMED CUSTOMER', customer.lastInsertRowid);
  response = await fetch(base + `/api/vouchers/${created.id}`, { headers });
  assert.equal((await response.json()).customer_name, 'SNAPSHOT CUSTOMER');
  assert.equal(deleteCustomer(db, Number(customer.lastInsertRowid)).status, 409);

  response = await fetch(base + `/api/vouchers/${created.id}`, {
    method: 'PUT', headers,
    body: JSON.stringify({
      ...payload,
      customer_id: customer.lastInsertRowid,
      lines: [{ ...payload.lines[0], qty: '3', rate: '99.99' }]
    })
  });
  assert.equal(response.status, 200);
  response = await fetch(base + `/api/vouchers/${created.id}`, { headers });
  const updated = await response.json();
  assert.equal(updated.lines.length, 1);
  assert.equal(updated.lines[0].qty, 3);
  assert.equal(updated.total_amount, 299.97);

  const bad = await fetch(base + '/api/vouchers', {
    method: 'POST', headers,
    body: JSON.stringify({
      ...payload,
      lines: [{ ...payload.lines[0], qty: '1.2344' }]
    })
  });
  assert.equal(bad.status, 400);
  response = await fetch(base + '/api/vouchers', { headers });
  assert.equal((await response.json()).length, 1);

  response = await fetch(base + `/api/vouchers/${created.id}`, {
    method: 'DELETE', headers
  });
  assert.equal(response.status, 200);
  assert.equal(db.prepare('SELECT COUNT(*) FROM voucher_lines WHERE voucher_id=?').get(created.id)['COUNT(*)'], 0);
});

test('voucher migration is idempotent', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-phase10-migration-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dbPath = path.join(dir, 'phase10.sqlite');
  let db = openDb(dbPath);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM schema_version').get().count, 7);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE name='vouchers'").get().count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE name='voucher_lines'").get().count, 1);
  db.close();
  db = openDb(dbPath);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM schema_version').get().count, 7);
  db.close();
});
