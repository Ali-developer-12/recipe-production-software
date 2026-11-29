import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..');
const screenshots = path.join(root, 'screenshots');
fs.mkdirSync(screenshots, { recursive: true });

const dbPath = path.join(root, 'data', 'e2e.sqlite');
const env = { ...process.env, DB_PATH: dbPath, PORT: '4000', JWT_SECRET: 'e2e-secret', ADMIN_USERNAME: 'admin', ADMIN_PASSWORD: 'gsn123' };

const server = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'ignore' });
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5175', '--config', 'client/vite.config.js', 'client'], { cwd: root, env: { ...env, PORT: '4010' }, stdio: 'ignore' });

async function wait(url) {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(url)).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

let browser;
try {
  await wait('http://127.0.0.1:4000/api/config');
  await wait('http://127.0.0.1:5175');

  const seed = spawn(process.execPath, ['scripts/seed.js'], { cwd: root, env, stdio: 'ignore' });
  await new Promise((resolve, reject) => {
    seed.on('exit', code => code === 0 ? resolve() : reject(new Error('Seed failed')));
  });

  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto('http://127.0.0.1:5175');
  await page.screenshot({ path: path.join(screenshots, 'phase1_login.png') });

  await page.fill('input[name="username"]', 'admin');
  await page.fill('input[name="password"]', 'gsn123');
  await page.click('button[type="submit"]');
  await page.waitForSelector('.menu-screen');
  await page.screenshot({ path: path.join(screenshots, 'phase1_menu.png') });

  await page.getByText('Setup', { exact: true }).click();
  await page.waitForSelector('.menu-flyout');
  await page.screenshot({ path: path.join(screenshots, 'phase1_setup_flyout.png') });

  await page.getByText('Items', { exact: true }).click();
  await page.waitForSelector('.legacy-grid');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshots, 'phase1_items.png') });

  await page.getByTitle('Find').click();
  await page.waitForSelector('.find-popup');
  await page.screenshot({ path: path.join(screenshots, 'phase1_find_popup.png') });
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.getByTitle('Insert').click();
  const firstName = page.locator('tbody tr.selected input').nth(0);
  await firstName.fill('WATER');
  await page.locator('tbody tr.selected input').nth(1).fill('DUPLICATE');
  await page.locator('tbody tr.selected input').nth(2).fill('1');
  await page.getByTitle('Save').click();
  await page.waitForSelector('.message-box');
  await page.screenshot({ path: path.join(screenshots, 'phase1_items_validation.png') });

  console.log('E2E screenshots saved.');
} finally {
  if (browser) await browser.close();
  vite.kill();
  server.kill();
}
