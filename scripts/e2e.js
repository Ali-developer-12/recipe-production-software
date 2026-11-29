import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..');
const screenshots = path.join(root, 'screenshots');
fs.mkdirSync(screenshots, { recursive: true });

const dbPath = path.join(root, 'data', 'e2e.sqlite');
fs.rmSync(dbPath, { force: true });
fs.rmSync(dbPath + '-wal', { force: true });
fs.rmSync(dbPath + '-shm', { force: true });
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

  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await page.getByRole('button', { name: '✕ Close' }).click();
  await page.getByText('Setup', { exact: true }).click();
  await page.getByText('Items All', { exact: true }).click();
  await page.waitForSelector('.password-dialog');
  await page.screenshot({ path: path.join(screenshots, 'phase2_password_dialog.png') });

  await page.locator('.password-dialog input').fill('wrong');
  await page.getByRole('button', { name: 'Ok' }).click();
  await page.waitForSelector('.message-box');
  await page.screenshot({ path: path.join(screenshots, 'phase2_wrong_password.png') });
  await page.getByRole('button', { name: 'OK', exact: true }).click();

  await page.locator('.password-dialog input').fill('gsn123');
  await page.getByRole('button', { name: 'Ok' }).click();
  await page.waitForSelector('.items-all-screen');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshots, 'phase2_items_all_overview.png') });

  await page.locator('.items-all-top section').nth(1).locator('tbody tr').nth(1).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshots, 'phase2_formula_dark_grey.png') });

  await page.locator('.items-all-top section').nth(0).locator('tbody tr').nth(1).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshots, 'phase2_no_particular_product.png') });

  await page.getByTitle('Insert').click();
  await page.waitForTimeout(100);
  await page.getByTitle('Find').click();
  await page.waitForSelector('.find-popup');
  const waterOption = page.locator('.find-popup select option').filter({ hasText: 'WATER' }).first();
  if (await waterOption.count()) {
    await waterOption.click();
  }
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await page.waitForTimeout(100);
  await page.getByTitle('Save').click();
  await page.waitForSelector('.message-box');
  await page.screenshot({ path: path.join(screenshots, 'phase2_duplicate_material.png') });
  await page.getByRole('button', { name: 'OK', exact: true }).click();

  await page.getByRole('button', { name: '✕ Close' }).click();
  await page.getByText('Setup', { exact: true }).click();
  await page.getByText('Items All', { exact: true }).click();
  await page.waitForSelector('.password-dialog');
  await page.getByRole('button', { name: 'Change Password' }).click();
  await page.locator('.password-fields input').nth(0).fill('gsn123');
  await page.locator('.password-fields input').nth(1).fill('phase123');
  await page.locator('.password-fields input').nth(2).fill('phase123');
  await page.screenshot({ path: path.join(screenshots, 'phase2_change_password.png') });
  await page.getByRole('button', { name: 'Ok' }).click();
  await page.waitForSelector('.message-box');
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.getByText('Production', { exact: true }).click();
  await page.waitForSelector('.production-screen');

  await page.locator('.production-form label').filter({ hasText: 'Item' }).getByRole('button').click();
  await page.waitForSelector('.find-popup');
  await page.locator('.find-popup select option').filter({ hasText: 'AAM GUTKA' }).click();

  await page.locator('.production-form label').filter({ hasText: 'Colour/Shade' }).getByRole('button').click();
  await page.waitForSelector('.find-popup');
  await page.locator('.find-popup select option').filter({ hasText: 'WHITE' }).click();

  await page.locator('.production-form select').selectOption('GALLON');
  await page.locator('.production-form input[type="number"]').fill('1');
  await page.getByRole('button', { name: 'Load Usage >>>' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshots, 'phase3_production_gallon.png') });

  await page.locator('.production-form input[type="number"]').fill('5');
  await page.locator('.production-form select').selectOption('KG');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshots, 'phase3_production_kg.png') });

  await page.locator('.production-form input[type="number"]').fill('2');
  await page.locator('.production-form select').selectOption('GALLON');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshots, 'phase3_production_2gallon.png') });
  await page.getByTitle('Save').click();
  await page.waitForSelector('.message-box');
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await page.getByTitle('Last').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshots, 'phase3_saved_navigation.png') });

  await page.getByTitle('Print').click();
  await page.waitForSelector('.print-preview-shell');
  await page.screenshot({ path: path.join(screenshots, 'phase3_print_preview.png') });
  await page.pdf({ path: path.join(screenshots, 'phase3_print_sheet.pdf'), format: 'A4', printBackground: true });
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.waitForSelector('.print-preview-shell', { state: 'hidden' });
  await page.keyboard.press('Escape');

  await page.locator('.production-form label').filter({ hasText: 'Item' }).getByRole('button').click();
  await page.waitForSelector('.find-popup');
  await page.locator('.find-popup select option').filter({ hasText: 'PLAIN BASE' }).click();
  await page.waitForSelector('.find-popup', { state: 'hidden' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshots, 'phase3_no_particular_product.png') });

  await page.locator('.production-form label').filter({ hasText: 'Item' }).getByRole('button').click();
  await page.waitForSelector('.find-popup');
  await page.locator('.find-popup select option').filter({ hasText: 'NO FORMULA' }).click();
  await page.waitForSelector('.find-popup', { state: 'hidden' });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Load Usage >>>' }).click();
  await page.waitForSelector('.message-box');
  await page.screenshot({ path: path.join(screenshots, 'phase3_no_formula_message.png') });
  await page.getByRole('button', { name: 'OK', exact: true }).click();

  await page.getByRole('button', { name: '✕ Close' }).click();
  await page.waitForSelector('.menu-screen');
  await page.screenshot({ path: path.join(screenshots, 'final_menu.png') });

  await page.getByText('Setup', { exact: true }).click();
  await page.getByText('Items', { exact: true }).click();
  await page.waitForSelector('.legacy-grid');
  await page.screenshot({ path: path.join(screenshots, 'final_items.png') });
  await page.getByRole('button', { name: '✕ Close' }).click();

  await page.getByText('Setup', { exact: true }).click();
  await page.getByText('Items All', { exact: true }).click();
  await page.waitForSelector('.password-dialog');
  await page.locator('.password-dialog input').fill('phase123');
  await page.getByRole('button', { name: 'Ok' }).click();
  await page.waitForSelector('.items-all-screen');
  await page.screenshot({ path: path.join(screenshots, 'final_items_all.png') });
  await page.getByRole('button', { name: '✕ Close' }).click();

  await page.getByText('Exit', { exact: true }).click();
  await page.fill('input[name="username"]', 'admin');
  await page.fill('input[name="password"]', 'phase123');
  await page.click('button[type="submit"]');
  await page.waitForSelector('.menu-screen');
  await page.getByText('Setup', { exact: true }).click();
  await page.getByText('Items All', { exact: true }).click();
  await page.locator('.password-dialog input').fill('phase123');
  await page.getByRole('button', { name: 'Ok' }).click();
  await page.waitForSelector('.items-all-screen');
  await page.getByRole('button', { name: '✕ Close' }).click();

  await page.getByText('Setup', { exact: true }).click();
  await page.getByText('Items All', { exact: true }).click();
  await page.waitForSelector('.password-dialog');
  await page.getByRole('button', { name: 'Change Password' }).click();
  await page.locator('.password-fields input').nth(0).fill('phase123');
  await page.locator('.password-fields input').nth(1).fill('gsn123');
  await page.locator('.password-fields input').nth(2).fill('gsn123');
  await page.getByRole('button', { name: 'Ok' }).click();
  await page.waitForSelector('.message-box');
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();

  console.log('E2E screenshots saved.');
} finally {
  if (browser) await browser.close();
  vite.kill();
  server.kill();
}
