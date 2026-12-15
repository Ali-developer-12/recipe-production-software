import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createApp } from '../app.js';
import { buildChallanSummary } from '../../shared/challanSummary.js';

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-phase15-'));
  process.env.JWT_SECRET = 'phase15-secret';
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'gsn123';
  const app = createApp({ dbPath: path.join(dir, 'phase15.sqlite') });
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

test('challan summary merges only matching item, shade and size with exact sorted totals', () => {
  const summary = buildChallanSummary([
    { item_name: 'ECO EMULSION(V)', shade: 'MIX  SHADE(GUARD)', size: 'BLK BKT', qty: '10' },
    { item_name: 'eco   emulsion(v)', shade: 'mix shade(guard)', size: 'blk  bkt', qty: '5.000' },
    { item_name: 'ECO EMULSION(V)', shade: 'MIX SHADE(GUARD)', size: 'BAG', qty: '2.500' },
    { item_name: 'ECO EMULSION(V)', shade: 'BLK BKT', size: 'BLK BKT', qty: '3' },
    { item_name: 'ACRYLIC', shade: 'WHITE', size: 'PER KG', qty: '0.1' },
    { item_name: 'acrylic', shade: 'black', size: 'per kg', qty: '0.2' },
    { item_name: ' BASE ', shade: '', size: 'BKT', qty: '0.254' }
  ]);
  assert.deepEqual(summary, {
    rows: [
      { item_name: 'acrylic', shade: 'black', size: 'per kg', qty: '0.2' },
      { item_name: 'ACRYLIC', shade: 'WHITE', size: 'PER KG', qty: '0.1' },
      { item_name: 'BASE', shade: '', size: 'BKT', qty: '0.254' },
      { item_name: 'ECO EMULSION(V)', shade: 'BLK BKT', size: 'BLK BKT', qty: '3' },
      { item_name: 'ECO EMULSION(V)', shade: 'MIX SHADE(GUARD)', size: 'BAG', qty: '2.5' },
      { item_name: 'ECO EMULSION(V)', shade: 'MIX SHADE(GUARD)', size: 'BLK BKT', qty: '15' }
    ],
    total: '21.054'
  });
  assert.deepEqual(buildChallanSummary([]), { rows: [], total: '0' });
});

test('voucher saves upsert sizes and invalid vouchers create no rows or sizes', async t => {
  const { base, db } = setup(t);
  const token = await login(base);
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  const customer = db.prepare('INSERT INTO customers(name) VALUES(?)').run('CHALLAN CUSTOMER');
  const payload = {
    voucher_date: '2026-12-06',
    customer_id: customer.lastInsertRowid,
    lines: [{ item_name: 'ACRYLIC', shade: 'WHITE', size: 'PER KG', qty: '0.1', rate: 'not-a-rate' }]
  };

  let response = await fetch(base + '/api/vouchers', {
    method: 'POST', headers, body: JSON.stringify(payload)
  });
  assert.equal(response.status, 201);
  const created = await response.json();
  assert.equal(created.voucher_no, '202612001');
  response = await fetch(base + '/api/voucher-sizes', { headers });
  assert.deepEqual((await response.json()).map(row => row.name), ['PER KG']);

  response = await fetch(base + `/api/vouchers/${created.id}`, {
    method: 'PUT', headers,
    body: JSON.stringify({
      ...payload,
      lines: [
        { item_name: 'ACRYLIC', shade: 'BLACK', size: 'per kg', qty: '0.2' },
        { item_name: 'ACRYLIC', shade: '', size: 'NEW SIZE', qty: '1' }
      ]
    })
  });
  assert.equal(response.status, 200);
  response = await fetch(base + '/api/voucher-sizes', { headers });
  assert.deepEqual((await response.json()).map(row => row.name), ['NEW SIZE', 'PER KG']);

  for (const lines of [
    [{ item_name: 'ACRYLIC', size: 'UNSAVED SIZE', qty: '0' }],
    [{ item_name: 'ACRYLIC', size: '', qty: '1' }]
  ]) {
    response = await fetch(base + '/api/vouchers', {
      method: 'POST', headers, body: JSON.stringify({ ...payload, lines })
    });
    assert.equal(response.status, 400);
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM vouchers').get().count, 1);
  response = await fetch(base + '/api/voucher-sizes', { headers });
  assert.deepEqual((await response.json()).map(row => row.name), ['NEW SIZE', 'PER KG']);
});
