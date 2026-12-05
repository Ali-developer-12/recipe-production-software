import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../index.js';

test('startServer supports an ephemeral loopback port and closes its database', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gsn-paint-desktop-'));
  const staticDir = path.join(directory, 'static');
  fs.mkdirSync(staticDir);
  fs.writeFileSync(path.join(staticDir, 'index.html'), 'desktop shell');
  const dbPath = path.join(directory, 'data', 'gsn.sqlite');
  const runtime = await startServer({
    port: 0,
    host: '127.0.0.1',
    dbPath,
    staticDir
  });
  t.after(async () => {
    if (runtime.server.listening) await runtime.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  assert.ok(runtime.port > 0);
  const response = await fetch(`http://127.0.0.1:${runtime.port}/`);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'desktop shell');
  await runtime.close();
  assert.equal(runtime.server.listening, false);

  const db = await import('better-sqlite3');
  const reopened = new db.default(dbPath);
  reopened.close();
});
