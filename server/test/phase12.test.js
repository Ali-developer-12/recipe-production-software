import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createApp } from '../app.js';
import { buildLedger, validateLedgerRange } from '../lib/ledger.js';
import { customerBalance } from '../lib/balance.js';

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-phase12-'));
  process.env.JWT_SECRET = 'phase12-secret';
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'gsn123';
  const app = createApp({ dbPath: path.join(dir, 'phase12.sqlite') });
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

test('ledger builds opening, running balance, receipts, goods and unpriced flag', () => {
  const customer = { id: 1, name: 'Test', city: 'RWP', phone: '', address: '' };
  const vouchers = [{
    id: 1,
    voucher_no: '2608001',
    voucher_date: '2026-08-03',
    total_amount: 300,
    lines: [
      { item_name: 'Aam Gutka', shade: 'WHITE', size: 'GALLON', qty: 5, rate: 60 },
      { item_name: 'Fruit Chat', shade: 'RED', size: 'BKT', qty: 2.5, rate: null }
    ]
  }];
  const receipts = [{
    id: 1,
    receipt_no: 'R2608001',
    receipt_date: '2026-08-10',
    amount: 200,
    mode: 'CASH',
    reference: 'REF-1',
    remarks: ''
  }];
  const report = buildLedger(customer, 12500, vouchers, receipts, '2026-08-01', '2026-08-31');
  assert.equal(report.opening, 12500);
  assert.equal(report.rows[0].balance, 12800);
  assert.equal(report.rows[1].balance, 12600);
  assert.equal(report.totals.debit, 300);
  assert.equal(report.totals.credit, 200);
  assert.equal(report.closing, 12600);
  assert.equal(report.has_unpriced_vouchers, true);
  assert.equal(report.goods.length, 2);
  assert.equal(report.goods[0].item_name, 'Aam Gutka');
});

test('ledger range validation rejects invalid and over-five-year ranges', () => {
  assert.equal(validateLedgerRange(1, '2026-08-01', '2026-08-31'), null);
  assert.equal(validateLedgerRange(0, '2026-08-01', '2026-08-31'), 'Customer is required');
  assert.equal(validateLedgerRange(1, '2026-08-31', '2026-08-01'), 'From date must not be after To date');
  assert.equal(validateLedgerRange(1, '2020-01-01', '2026-08-31'), 'Date range must not exceed 5 years');
});

test('ledger API uses opening before range and same-day voucher-before-receipt order', async t => {
  const { base, db } = setup(t);
  const token = await login(base);
  const headers = { Authorization: `Bearer ${token}` };
  const customer = db.prepare(
    'INSERT INTO customers(name,city,phone,address,opening_balance) VALUES(?,?,?,?,?)'
  ).run('LEDGER CUSTOMER', 'RWP', '0300-1234567', '', 100);
  const id = customer.lastInsertRowid;
  db.prepare(
    'INSERT INTO vouchers(voucher_no,voucher_date,customer_id,customer_name,total_amount) VALUES(?,?,?,?,?)'
  ).run('2608001', '2026-08-10', id, 'LEDGER CUSTOMER', 300);
  const voucherId = db.prepare('SELECT id FROM vouchers WHERE voucher_no=?').get('2608001').id;
  db.prepare(
    'INSERT INTO voucher_lines(voucher_id,item_name,shade,size,qty,rate,amount,line_order) VALUES(?,?,?,?,?,?,?,?)'
  ).run(voucherId, 'AAM GUTKA', 'WHITE', 'GALLON', 5, 60, 300, 1);
  db.prepare(
    'INSERT INTO receipts(receipt_no,receipt_date,customer_id,customer_name,amount,mode) VALUES(?,?,?,?,?,?)'
  ).run('R2608001', '2026-08-10', id, 'LEDGER CUSTOMER', 200, 'CASH');

  const response = await fetch(
    base + `/api/ledger?customer_id=${id}&from=2026-08-01&to=2026-08-31`,
    { headers }
  );
  assert.equal(response.status, 200);
  const report = await response.json();
  assert.equal(report.opening, 100);
  assert.equal(report.rows.length, 2);
  assert.equal(report.rows[0].type, 'VOUCHER');
  assert.equal(report.rows[0].balance, 400);
  assert.equal(report.rows[1].type, 'RECEIPT');
  assert.equal(report.rows[1].balance, 200);
  assert.equal(report.closing, customerBalance(db, id, '2026-08-31'));
  assert.equal(report.goods[0].total_qty, 5);
});

test('ledger supports overpayment and no activity', async t => {
  const { base, db } = setup(t);
  const token = await login(base);
  const headers = { Authorization: `Bearer ${token}` };
  const customer = db.prepare(
    'INSERT INTO customers(name,city,phone,address,opening_balance) VALUES(?,?,?,?,?)'
  ).run('OVERPAID', '', '', '', -100);
  const id = customer.lastInsertRowid;
  let response = await fetch(
    base + `/api/ledger?customer_id=${id}&from=2026-08-01&to=2026-08-31`,
    { headers }
  );
  assert.equal(response.status, 200);
  const empty = await response.json();
  assert.equal(empty.opening, -100);
  assert.equal(empty.closing, -100);
  assert.equal(empty.rows.length, 0);
  assert.equal(empty.goods.length, 0);
});
