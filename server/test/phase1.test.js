import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createApp } from '../app.js';
import { openDb } from '../db.js';

function startApp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-paint-'));
  process.env.JWT_SECRET = 'test-secret';
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'gsn123';
  process.env.COMPANY_NAME = 'GSN Paint';
  const app = createApp({ dbPath: path.join(dir, 'test.sqlite') });
  const server = app.listen(0);
  t.after(() => {
    server.close();
    app.locals.db.close();
  });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { base: `http://127.0.0.1:${server.address().port}`, app };
}

async function post(base, url, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(base + url, { method: 'POST', headers, body: JSON.stringify(body) });
}

test('login succeeds and fails correctly', async t => {
  const { base } = startApp(t);
  const ok = await post(base, '/api/login', { username: 'admin', password: 'gsn123' });
  assert.equal(ok.status, 200);
  assert.ok((await ok.json()).token);

  const bad = await post(base, '/api/login', { username: 'admin', password: 'wrong' });
  assert.equal(bad.status, 401);
  assert.equal((await bad.json()).error, 'Invalid username or password');
});

test('items require login and setup unlock; setup password is separate from login', async t => {
  const { base } = startApp(t);
  const noAuth = await fetch(base + '/api/items');
  assert.equal(noAuth.status, 401);

  const login = await post(base, '/api/login', { username: 'admin', password: 'gsn123' });
  const { token } = await login.json();
  const oldGatePassword = await post(base, '/api/unlock', { password: 'gsn123' });
  assert.equal(oldGatePassword.status, 401);
  const unlock = await post(base, '/api/unlock', { password: '1122' });
  assert.equal(unlock.status, 200);
  const { token: unlockToken } = await unlock.json();

  const changed = await post(base, '/api/change-password', {
    oldPassword: '1122', newPassword: 'newpass', confirmPassword: 'newpass'
  });
  assert.equal(changed.status, 200);

  const stillLogin = await post(base, '/api/login', { username: 'admin', password: 'gsn123' });
  assert.equal(stillLogin.status, 200);
  const changedSetup = await post(base, '/api/unlock', { password: 'newpass' });
  assert.equal(changedSetup.status, 200);

  const lockedItems = await fetch(base + '/api/items', {
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(lockedItems.status, 403);
  const items = await fetch(base + '/api/items', {
    headers: { Authorization: `Bearer ${token}`, 'X-Unlock': unlockToken }
  });
  assert.equal(items.status, 200);
  const productionLookup = await fetch(base + '/api/production/lookup/products', {
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(productionLookup.status, 200);
});

test('item validation rejects empty, duplicates, and negative or excessive price', async t => {
  const { base } = startApp(t);
  const login = await post(base, '/api/login', { username: 'admin', password: 'gsn123' });
  const { token } = await login.json();
  const unlocked = await post(base, '/api/unlock', { password: '1122' });
  const { token: unlockToken } = await unlocked.json();
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Unlock': unlockToken };

  async function create(body) {
    return fetch(base + '/api/items', { method: 'POST', headers, body: JSON.stringify(body) });
  }
  assert.equal((await create({ name: '', code: '', price: 1 })).status, 400);
  assert.equal((await create({ name: 'Water', code: 'W-1', price: -1 })).status, 400);
  assert.equal((await create({ name: 'Water', code: 'W-1', price: 1.2344 })).status, 400);
  assert.equal((await create({ name: 'Water', code: 'W-1', price: 1 })).status, 201);
  assert.equal((await create({ name: 'water', code: 'W-2', price: 1 })).status, 400);
  assert.equal((await create({ name: 'Other', code: 'w-1', price: 1 })).status, 400);
});

test('delete is blocked when item is used in a formula', async t => {
  const { base, app } = startApp(t);
  const login = await post(base, '/api/login', { username: 'admin', password: 'gsn123' });
  const { token } = await login.json();
  const unlocked = await post(base, '/api/unlock', { password: '1122' });
  const { token: unlockToken } = await unlocked.json();
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Unlock': unlockToken };
  const created = await fetch(base + '/api/items', {
    method: 'POST', headers, body: JSON.stringify({ name: 'Material', code: 'MAT', price: 2 })
  });
  const { id } = await created.json();
  const db = app.locals.db;
  const product = db.prepare('INSERT INTO products(name) VALUES(?)')
    .run('Test Product');
  const particular = db.prepare(
    'INSERT INTO particulars(product_id,sr,type,f_code,valid) VALUES(?,?,?,?,1)'
  ).run(product.lastInsertRowid, 1, 'WHITE', `${product.lastInsertRowid}-1`);
  db.prepare(
    'INSERT INTO formula_lines(particular_id,item_id,value_per_kg,line_order) VALUES(?,?,?,?)'
  ).run(particular.lastInsertRowid, id, 1, 1);

  const deleted = await fetch(base + '/api/items/' + id, {
    method: 'DELETE',
    headers
  });
  assert.equal(deleted.status, 409);
  assert.match((await deleted.json()).error, /used in formula/);
});

test('migration runner is safe to execute twice', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-migrations-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dbPath = path.join(dir, 'twice.sqlite');
  const first = openDb(dbPath);
  first.close();
  const second = openDb(dbPath);
  assert.equal(second.prepare('SELECT COUNT(*) AS count FROM schema_version').get().count, 6);
  second.close();
});
