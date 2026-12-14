import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createApp } from '../app.js';
import { openDb } from '../db.js';
import { parseOpeningBalance, deleteCustomer } from '../services/customers.js';

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-phase9-'));
  process.env.JWT_SECRET = 'phase9-secret';
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'gsn123';
  const app = createApp({ dbPath: path.join(dir, 'phase9.sqlite') });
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

test('customer opening balance parser accepts signed 2-decimal values', () => {
  assert.equal(parseOpeningBalance('5000'), 5000);
  assert.equal(parseOpeningBalance('-1200.50'), -1200.5);
  assert.equal(parseOpeningBalance('+125.25'), 125.25);
  assert.equal(parseOpeningBalance(''), 0);
  assert.equal(parseOpeningBalance('1.234'), null);
  assert.equal(parseOpeningBalance('NaN'), null);
});

test('customer CRUD, unique names, search, and lookup work', async t => {
  const { base } = setup(t);
  const token = await login(base);
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  let response = await fetch(base + '/api/customers', {
    method: 'POST', headers,
    body: JSON.stringify({
      name: 'ABDULLAH TRADERS ADYALA ROAD – RWP',
      city: 'RAWALPINDI',
      phone: '+92-300-0000000',
      address: 'Adyala Road',
      opening_balance: '5000.00'
    })
  });
  assert.equal(response.status, 201);
  const customer = await response.json();

  response = await fetch(base + '/api/customers', {
    method: 'POST', headers,
    body: JSON.stringify({
      name: 'abdullah traders adyala road – rwp',
      city: 'Rawalpindi',
      phone: '',
      address: '',
      opening_balance: '0'
    })
  });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, 'Customer already exists');

  response = await fetch(base + '/api/customers', {
    method: 'POST', headers,
    body: JSON.stringify({
      name: 'AL-ASIM PAINT STORE D-12 – ISLAMABAD',
      city: 'Islamabad',
      phone: '0300-1111111',
      address: 'D-12',
      opening_balance: '-1200'
    })
  });
  assert.equal(response.status, 201);

  response = await fetch(base + '/api/customers?search=asim', { headers });
  assert.equal(response.status, 200);
  const search = await response.json();
  assert.equal(search.length, 1);
  assert.equal(search[0].name, 'AL-ASIM PAINT STORE D-12 – ISLAMABAD');

  response = await fetch(base + '/api/customers/lookup?search=abdullah', { headers });
  const lookup = await response.json();
  assert.equal(lookup.length, 1);
  assert.deepEqual(Object.keys(lookup[0]).sort(),
    ['contact_name', 'customer_no', 'id', 'name', 'phone']);

  response = await fetch(base + `/api/customers/${customer.id}`, {
    method: 'PUT', headers,
    body: JSON.stringify({
      name: 'ABDULLAH TRADERS',
      city: 'RWP',
      phone: '0300-0000000',
      address: 'Adyala Road',
      opening_balance: '-12.34'
    })
  });
  assert.equal(response.status, 200);

  response = await fetch(base + `/api/customers/${customer.id}`, {
    method: 'DELETE', headers
  });
  assert.equal(response.status, 200);
});

test('customer delete is blocked when a future vouchers table references it', async t => {
  const { base, db } = setup(t);
  const token = await login(base);
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  const customer = db.prepare(`
    INSERT INTO customers(name,city,phone,address,opening_balance)
    VALUES(?,?,?,?,?)
  `).run('TEST CUSTOMER', 'RWP', '', '', 0);

  db.prepare(`
    INSERT INTO vouchers(voucher_no,voucher_date,customer_id,customer_name,remarks,total_amount)
    VALUES(?,?,?,?,?,?)
  `).run('2608001', '2026-08-22', customer.lastInsertRowid, 'TEST CUSTOMER', '', 0);

  const result = deleteCustomer(db, Number(customer.lastInsertRowid));
  assert.equal(result.status, 409);
  assert.equal(result.error, 'Customer has vouchers or receipts');

  db.prepare('DELETE FROM vouchers WHERE customer_id=?').run(customer.lastInsertRowid);
  const deleted = await fetch(base + `/api/customers/${customer.lastInsertRowid}`, {
    method: 'DELETE', headers
  });
  assert.equal(deleted.status, 200);
});

test('customers migration is idempotent and creates required indexes', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-phase9-migration-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dbPath = path.join(dir, 'phase9-migration.sqlite');
  let db = openDb(dbPath);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM schema_version').get().count, 7);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM pragma_table_info('customers')").get().count, 8);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='index' AND tbl_name='customers'").get().count >= 1, true);
  db.close();

  db = openDb(dbPath);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM schema_version').get().count, 7);
  db.close();
});
