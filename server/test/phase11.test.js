import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createApp } from '../app.js';
import { openDb } from '../db.js';
import { formatReceiptNo, formatNextReceiptNo } from '../lib/receiptNo.js';
import { customerBalance } from '../lib/balance.js';
import { deleteCustomer } from '../services/customers.js';

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-phase11-'));
  process.env.JWT_SECRET = 'phase11-secret';
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'gsn123';
  const app = createApp({ dbPath: path.join(dir, 'phase11.sqlite') });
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

test('receipt numbering formats and rolls per month', t => {
  assert.equal(formatReceiptNo('22-08-2026'), 'R2608');
  assert.equal(formatReceiptNo('2026-08-22'), 'R2608');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-receipt-no-'));
  const db = openDb(path.join(dir, 'receipts.sqlite'));
  assert.equal(formatNextReceiptNo(db, '2026-08-22'), 'R2608001');
  db.prepare(
    'INSERT INTO receipts(receipt_no,receipt_date,customer_name,amount,mode) VALUES(?,?,?,?,?)'
  ).run('R2608001', '2026-08-22', 'Test', 100, 'CASH');
  assert.equal(formatNextReceiptNo(db, '2026-08-22'), 'R2608002');
  assert.equal(formatNextReceiptNo(db, '2026-09-22'), 'R2609001');
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('customer balance uses opening, vouchers, receipts and inclusive dates', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-balance-'));
  const db = openDb(path.join(dir, 'balance.sqlite'));
  t.after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const customer = db.prepare(
    'INSERT INTO customers(name,city,phone,address,opening_balance) VALUES(?,?,?,?,?)'
  ).run('BALANCE CUSTOMER', '', '', '', 12500);
  const id = customer.lastInsertRowid;
  db.prepare(
    'INSERT INTO vouchers(voucher_no,voucher_date,customer_id,customer_name,total_amount) VALUES(?,?,?,?,?)'
  ).run('2608001', '2026-08-03', id, 'BALANCE CUSTOMER', 8000);
  db.prepare(
    'INSERT INTO vouchers(voucher_no,voucher_date,customer_id,customer_name,total_amount) VALUES(?,?,?,?,?)'
  ).run('2608002', '2026-08-31', id, 'BALANCE CUSTOMER', 300);
  db.prepare(
    'INSERT INTO receipts(receipt_no,receipt_date,customer_id,customer_name,amount,mode) VALUES(?,?,?,?,?,?)'
  ).run('R2608001', '2026-08-10', id, 'BALANCE CUSTOMER', 5300, 'CASH');
  assert.equal(customerBalance(db, id, '2026-08-02'), 12500);
  assert.equal(customerBalance(db, id, '2026-08-10'), 15200);
  assert.equal(customerBalance(db, id, '2026-08-31'), 15500);
  db.prepare(
    'UPDATE customers SET opening_balance=? WHERE id=?'
  ).run(-1000, id);
  db.prepare('DELETE FROM vouchers WHERE customer_id=?').run(id);
  db.prepare('DELETE FROM receipts WHERE customer_id=?').run(id);
  db.prepare(
    'INSERT INTO receipts(receipt_no,receipt_date,customer_id,customer_name,amount,mode) VALUES(?,?,?,?,?,?)'
  ).run('R2609001', '2026-09-01', id, 'BALANCE CUSTOMER', 200, 'BANK');
  assert.equal(customerBalance(db, id), -1200);
});

test('receipt CRUD, validation, snapshot and delete guard', async t => {
  const { base, db } = setup(t);
  const token = await login(base);
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  const customer = db.prepare(
    'INSERT INTO customers(name,city,phone,address,opening_balance) VALUES(?,?,?,?,?)'
  ).run('RECEIPT CUSTOMER', 'RWP', '0300-0000000', '', 1000);
  const payload = {
    receipt_date: '2026-08-22',
    customer_id: customer.lastInsertRowid,
    amount: '0.10',
    mode: 'CASH',
    reference: 'REF-1',
    remarks: 'Test receipt'
  };
  let response = await fetch(base + '/api/receipts', {
    method: 'POST', headers, body: JSON.stringify(payload)
  });
  assert.equal(response.status, 201);
  const created = await response.json();
  assert.equal(created.receipt_no, 'R2608001');

  response = await fetch(base + `/api/receipts/${created.id}`, { headers });
  assert.equal(response.status, 200);
  const loaded = await response.json();
  assert.equal(loaded.customer_name, 'RECEIPT CUSTOMER');
  assert.equal(loaded.amount, 0.1);

  db.prepare('UPDATE customers SET name=? WHERE id=?').run('RENAMED CUSTOMER', customer.lastInsertRowid);
  response = await fetch(base + `/api/receipts/${created.id}`, { headers });
  assert.equal((await response.json()).customer_name, 'RECEIPT CUSTOMER');
  assert.equal(deleteCustomer(db, Number(customer.lastInsertRowid)).status, 409);

  response = await fetch(base + `/api/customers/${customer.lastInsertRowid}/balance`, { headers });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { balance: 999.9, side: 'Dr' });

  for (const amount of ['0', '-1', '1.234', 'NaN']) {
    response = await fetch(base + '/api/receipts', {
      method: 'POST', headers,
      body: JSON.stringify({ ...payload, amount })
    });
    assert.equal(response.status, 400);
  }

  response = await fetch(base + `/api/receipts/${created.id}`, {
    method: 'PUT', headers,
    body: JSON.stringify({ ...payload, customer_id: customer.lastInsertRowid, amount: '0.20', mode: 'BANK' })
  });
  assert.equal(response.status, 200);
  response = await fetch(base + `/api/receipts/${created.id}`, { headers });
  assert.equal((await response.json()).mode, 'BANK');

  response = await fetch(base + `/api/receipts/${created.id}`, { method: 'DELETE', headers });
  assert.equal(response.status, 200);
  assert.equal(db.prepare('SELECT COUNT(*) FROM receipts').get()['COUNT(*)'], 0);
});

test('receipts migration is idempotent', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-phase11-migration-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dbPath = path.join(dir, 'phase11.sqlite');
  let db = openDb(dbPath);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM schema_version').get().count, 7);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE name='receipts'").get().count, 1);
  db.close();
  db = openDb(dbPath);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM schema_version').get().count, 7);
  db.close();
});
