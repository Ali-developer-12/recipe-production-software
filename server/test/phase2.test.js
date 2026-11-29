import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createApp } from '../app.js';

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-phase2-'));
  process.env.JWT_SECRET = 'phase2-secret';
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'gsn123';
  const app = createApp({ dbPath: path.join(dir, 'phase2.sqlite') });
  const server = app.listen(0);
  t.after(() => { server.close(); app.locals.db.close(); });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { base: `http://127.0.0.1:${server.address().port}`, db: app.locals.db };
}

async function loginAndUnlock(base) {
  let response = await fetch(base + '/api/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'gsn123' })
  });
  const login = await response.json();
  response = await fetch(base + '/api/unlock', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'gsn123' })
  });
  const unlock = await response.json();
  return { loginToken: login.token, unlockToken: unlock.token };
}

test('Items All endpoints require unlock and wrong password is rejected', async t => {
  const { base } = setup(t);
  const noUnlock = await fetch(base + '/api/products');
  assert.equal(noUnlock.status, 403);

  const wrong = await fetch(base + '/api/unlock', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'wrong' })
  });
  assert.equal(wrong.status, 401);

  const tokens = await loginAndUnlock(base);
  assert.ok(tokens.loginToken);
  assert.ok(tokens.unlockToken);
});

test('product particulars, F.Code, default formula and duplicate material', async t => {
  const { base, db } = setup(t);
  const { loginToken, unlockToken } = await loginAndUnlock(base);
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${loginToken}`,
    'X-Unlock': unlockToken
  };

  const item = db.prepare('INSERT INTO items(name,code,price) VALUES(?,?,?)')
    .run('Water', 'WATER', 0);
  const itemId = item.lastInsertRowid;
  let response = await fetch(base + '/api/products', {
    method: 'POST', headers, body: JSON.stringify({ name: 'AAM GUTKA' })
  });
  assert.equal(response.status, 201);
  const product = await response.json();

  response = await fetch(base + `/api/products/${product.id}/particulars`, {
    method: 'PUT', headers,
    body: JSON.stringify({ particulars: [{ type: 'WHITE', valid: 1 }, { type: 'DARK GREY', valid: 1 }] })
  });
  assert.equal(response.status, 200);
  const particulars = await response.json();
  assert.equal(particulars[0].f_code, `${product.id}-1`);
  assert.equal(particulars[1].f_code, `${product.id}-2`);

  response = await fetch(base + `/api/products/particular/${particulars[0].id}/formula`, {
    method: 'PUT', headers,
    body: JSON.stringify({ lines: [
      { item_id: itemId, value_per_kg: 0.5 },
      { item_id: itemId, value_per_kg: 0.5 }
    ] })
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Duplicate material/);

  response = await fetch(base + `/api/products/particular/${particulars[0].id}/formula`, {
    method: 'PUT', headers,
    body: JSON.stringify({ lines: [{ item_id: itemId, value_per_kg: 1 }] })
  });
  assert.equal(response.status, 200);
  response = await fetch(base + `/api/products/particular/${particulars[0].id}/formula`, { headers });
  assert.equal(response.status, 200);
  const lines = await response.json();
  assert.equal(lines.length, 1);
  assert.equal(lines[0].item_name, 'Water');

  const plain = db.prepare('INSERT INTO products(name) VALUES(?)').run('Plain');
  response = await fetch(base + `/api/products/${plain.lastInsertRowid}/default-particular`, {
    method: 'POST', headers
  });
  assert.equal(response.status, 200);
  const defaultParticular = await response.json();
  assert.equal(defaultParticular.type, null);
  assert.equal(defaultParticular.f_code, `${plain.lastInsertRowid}-1`);
});
