import 'dotenv/config';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { inflateSync } from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const screenshotDir = path.join(root, 'screenshots');
const dbPath = path.join(root, 'data', 'e2e-phase5.sqlite');
const errors = [];
let expectedItemValidation = false;
let apiProcess;
let viteProcess;
let browser;

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

async function waitFor(url) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await delay(200);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function screenshot(page, name) {
  await page.screenshot({ path: path.join(screenshotDir, name), fullPage: true });
}

async function assertNoHorizontalOverflow(page, screenName) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  if (overflow) throw new Error(`${screenName} overflows horizontally at ${await page.evaluate(() => window.innerWidth)}px`);
}

async function screenshotAtBothWidths(page, name, screenName) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await assertNoHorizontalOverflow(page, screenName);
  await screenshot(page, name);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await assertNoHorizontalOverflow(page, screenName);
  await screenshot(page, name.replace('.png', '_1920.png'));
  await page.setViewportSize({ width: 1280, height: 720 });
}

function trackBrowserErrors(page) {
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' &&
      !message.text().includes('Failed to load resource: the server responded with a status of 401') &&
      !(expectedItemValidation && message.text().includes('status of 400'))) {
      errors.push(message.text());
    }
  });
  page.on('response', response => {
    if (response.status() >= 400 &&
      !(response.status() === 401 && response.url().endsWith('/api/login')) &&
      !(expectedItemValidation && response.status() === 400 && response.url().endsWith('/api/items'))) {
      errors.push(`HTTP ${response.status()} ${response.url()}`);
    }
  });
}

async function openSetupChild(page, child) {
  if (!(await page.locator('.menu-flyout').isVisible().catch(() => false))) {
    await page.locator('.menu-bar').filter({ hasText: 'Setup' }).first().hover();
  }
  await page.getByRole('menuitem', { name: child, exact: true }).click();
}

async function waitForMenuFocus(page, label) {
  await page.waitForFunction(expected => {
    const active = document.activeElement;
    return (active?.querySelector(':scope > span')?.textContent || active?.textContent || '').trim() === expected;
  }, label);
}

async function unlockItemsAll(page) {
  await openSetupChild(page, 'Items All');
  await page.locator('.password-dialog input').fill('gsn123');
  await page.getByRole('button', { name: 'Ok' }).click();
  await page.locator('.items-all-page').waitFor();
  await page.locator('.product-list-row').first().waitFor();
}

async function saveByKeyboard(page, targetLabel, maxTabs = 80) {
  for (let index = 0; index < maxTabs; index += 1) {
    const active = await page.evaluate(() => ({
      text: document.activeElement?.textContent?.trim(),
      action: document.activeElement?.getAttribute('data-action')
    }));
    if (active.text === targetLabel || active.action === targetLabel) {
      await page.keyboard.press('Enter');
      return;
    }
    await page.keyboard.press('Tab');
  }
  throw new Error(`Could not tab to ${targetLabel}`);
}

async function keyboardOnlyFlow(context, baseUrl) {
  const page = await context.newPage();
  trackBrowserErrors(page);
  await page.goto(baseUrl);
  await page.keyboard.press('Control+a');
  await page.keyboard.type('admin');
  await page.keyboard.press('Tab');
  await page.keyboard.type('gsn123');
  await page.keyboard.press('Enter');
  await page.locator('.menu-screen').waitFor();

  await waitForMenuFocus(page, 'Production');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await waitForMenuFocus(page, 'Items All');
  await page.keyboard.press('ArrowDown');
  await waitForMenuFocus(page, 'Items');
  await page.keyboard.press('Enter');
  await page.locator('.items-page').waitFor();

  for (const [name, code, price] of [
    ['P5 KEYBOARD WATER', 'P5-KW', '0.5'],
    ['P5 KEYBOARD ADDITIVE', 'P5-KA', '5.25']
  ]) {
    await page.keyboard.press('Control+n');
    await page.locator('.phase5-item-form [data-autofocus]').waitFor();
    await page.keyboard.type(name);
    await page.keyboard.press('Tab');
    await page.keyboard.type(code);
    await page.keyboard.press('Tab');
    await page.keyboard.type(price);
    await page.keyboard.press('Enter');
    await page.locator('.phase5-item-form').waitFor({ state: 'detached' });
  }
  await page.keyboard.press('Escape');
  await page.locator('.menu-screen').waitFor();
  await waitForMenuFocus(page, 'Setup');
  await page.keyboard.press('ArrowDown');
  await waitForMenuFocus(page, 'Items All');
  await page.keyboard.press('Enter');
  await page.locator('.password-dialog input').waitFor();
  await page.keyboard.type('gsn123');
  await page.keyboard.press('Enter');
  await page.locator('.items-all-page').waitFor();

  await page.keyboard.press('Control+n');
  await page.locator('.phase5-product-form [data-autofocus]').waitFor();
  await page.keyboard.type('P5 KEYBOARD PRODUCT');
  await page.keyboard.press('Enter');
  await page.locator('.phase5-product-form').waitFor({ state: 'detached' });
  await page.keyboard.press('Enter');
  await page.locator('.phase5-particular-form [data-autofocus]').waitFor();
  await page.keyboard.type('WHITE');
  await page.keyboard.press('Enter');
  await page.locator('.phase5-particular-form').waitFor({ state: 'detached' });
  await page.locator('.particulars-table .primary-outline').waitFor();
  await page.keyboard.press('Enter');
  await page.locator('.phase5-formula-modal').waitFor();

  for (const [name, quantity] of [
    ['WATER', '0.25'],
    ['STAR', '0.25'],
    ['SODA-P', '0.25'],
    ['R-CMC', '0.25']
  ]) {
    const picker = page.locator('.phase5-formula-modal [role="combobox"]');
    await picker.fill(name);
    await page.keyboard.press('Enter');
    const qty = page.locator('.phase5-formula-modal .formula-qty-input');
    await qty.fill(quantity);
    await page.keyboard.press('Enter');
  }
  if (await page.locator('.formula-table tbody tr').count() !== 4) {
    throw new Error('Keyboard-only formula did not add four material rows');
  }
  await saveByKeyboard(page, 'Save');
  await page.locator('.phase5-formula-modal').waitFor({ state: 'detached' });

  await page.keyboard.press('Escape');
  await page.locator('.menu-screen').waitFor();
  await waitForMenuFocus(page, 'Setup');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowUp');
  await waitForMenuFocus(page, 'Production');
  await page.keyboard.press('Enter');
  await page.locator('.production-screen').waitFor();
  await page.waitForFunction(() => document.activeElement === document.querySelector('.lookup-field-button'));
  await page.keyboard.press('Enter');
  await page.locator('.find-popup input').waitFor();
  await page.keyboard.type('P5 KEYBOARD PRODUCT');
  await page.keyboard.press('Enter');
  await page.locator('.lookup-field-button').nth(1).waitFor();
  await page.keyboard.press('Enter');
  await page.locator('.find-popup input').waitFor();
  await page.keyboard.type('WHITE');
  await page.keyboard.press('Enter');
  const quantityInput = page.locator('.production-form input[type="number"]');
  await quantityInput.waitFor();
  await quantityInput.fill('1');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(350);
  if ((await page.locator('.production-cost-footer').innerText()).includes('—')) {
    throw new Error('Keyboard production did not calculate costing fields');
  }
  await saveByKeyboard(page, 'Print', 100);
  await page.locator('.print-preview-shell').waitFor();
  const printedText = await page.locator('.print-sheet').innerText();
  if (/\b(Rate|Amount|Cost)\b/i.test(printedText)) {
    throw new Error('Print preview contains a price-related label');
  }
  await page.keyboard.press('Escape');
  await page.close();
}

async function verifyPdfHasNoPrices(pdfPath) {
  const source = fs.readFileSync(pdfPath).toString('latin1');
  const objects = new Map([...source.matchAll(/(\d+)\s+0\s+obj\s*([\s\S]*?)\s*endobj/g)]
    .map(match => [Number(match[1]), match[2]]));
  function getStream(objectId) {
    const body = objects.get(objectId);
    const match = body && /stream\r?\n([\s\S]*?)\r?\nendstream/.exec(body);
    if (!match) return '';
    const data = Buffer.from(match[1], 'latin1');
    return body.includes('/FlateDecode') ? inflateSync(data).toString('latin1') : data.toString('latin1');
  }
  function decodeUnicodeHex(hex) {
    const bytes = Buffer.from(hex, 'hex');
    for (let index = 0; index + 1 < bytes.length; index += 2) {
      const first = bytes[index];
      bytes[index] = bytes[index + 1];
      bytes[index + 1] = first;
    }
    return bytes.toString('utf16le');
  }
  function unicodeMap(cmap) {
    const map = new Map();
    const chars = /beginbfchar([\s\S]*?)endbfchar/g;
    for (const block of cmap.matchAll(chars)) {
      for (const pair of block[1].matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>/gi)) {
        map.set(pair[1].toUpperCase(), decodeUnicodeHex(pair[2]));
      }
    }
    const ranges = /beginbfrange([\s\S]*?)endbfrange/g;
    for (const block of cmap.matchAll(ranges)) {
      for (const range of block[1].matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>\s*<([0-9a-f]+)>/gi)) {
        const start = parseInt(range[1], 16);
        const end = parseInt(range[2], 16);
        const target = parseInt(range[3], 16);
        for (let code = start; code <= end; code += 1) {
          map.set(code.toString(16).padStart(range[1].length, '0').toUpperCase(),
            decodeUnicodeHex((target + code - start).toString(16).padStart(range[3].length, '0')));
        }
      }
    }
    return map;
  }
  const page = [...objects.values()].find(body => body.includes('/Type /Page\n'));
  if (!page) throw new Error('PDF page object not found');
  const fonts = new Map();
  for (const ref of page.matchAll(/\/(F\d+)\s+(\d+)\s+0\s+R/g)) {
    const font = objects.get(Number(ref[2]));
    const cmapId = font && /\/ToUnicode\s+(\d+)\s+0\s+R/.exec(font)?.[1];
    if (cmapId) fonts.set(ref[1], unicodeMap(getStream(Number(cmapId))));
  }
  const contentId = /\/Contents\s+(\d+)\s+0\s+R/.exec(page)?.[1];
  if (!contentId) throw new Error('PDF page content stream not found');
  const content = getStream(Number(contentId));
  let fontName = '';
  let extracted = '';
  const operators = /\/(F\d+)\s+[\d.]+\s+Tf|<([0-9a-f]+)>\s*Tj|\[((?:.|\n)*?)\]\s*TJ/gi;
  for (const operator of content.matchAll(operators)) {
    if (operator[1]) {
      fontName = operator[1];
      continue;
    }
    const codes = operator[2] ? [operator[2]] : [...operator[3].matchAll(/<([0-9a-f]+)>/gi)].map(match => match[1]);
    const map = fonts.get(fontName);
    for (const hex of codes) {
      for (let index = 0; index + 3 < hex.length; index += 4) {
        const key = hex.slice(index, index + 4).toUpperCase();
        extracted += map?.get(key) || '';
      }
    }
  }
  if (!extracted) throw new Error('Could not extract text from print_sheet.pdf to verify print contents');
  if (/\b(Rate|Amount|Cost)\b/i.test(extracted) || extracted.includes('8.80') || extracted.includes('1.76')) {
    throw new Error(`Print PDF contains pricing text or cost values:\n${extracted}`);
  }
}

try {
  fs.mkdirSync(screenshotDir, { recursive: true });
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  fs.rmSync(dbPath, { force: true });
  for (const suffix of ['-shm', '-wal']) fs.rmSync(dbPath + suffix, { force: true });

  const apiPort = await freePort();
  const vitePort = await freePort();
  const apiUrl = `http://127.0.0.1:${apiPort}`;
  const baseUrl = `http://127.0.0.1:${vitePort}`;
  const env = {
    ...process.env,
    DB_PATH: dbPath,
    PORT: String(apiPort),
    API_PORT: String(apiPort),
    ADMIN_PASSWORD: 'gsn123'
  };
  const seed = spawn(process.execPath, ['scripts/seed.js'], { cwd: root, env, stdio: 'inherit' });
  const seedExit = await new Promise((resolve, reject) => {
    seed.once('error', reject);
    seed.once('exit', resolve);
  });
  if (seedExit !== 0) throw new Error(`Seed process exited with ${seedExit}`);

  apiProcess = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: 'inherit' });
  viteProcess = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(vitePort),
    '--strictPort', '--config', 'client/vite.config.js', 'client'
  ], { cwd: root, env, stdio: 'inherit' });
  await Promise.all([waitFor(`${apiUrl}/api/config`), waitFor(baseUrl)]);
  browser = await chromium.launch({ headless: true });

  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  trackBrowserErrors(page);
  await page.goto(baseUrl);
  await page.locator('input[name="username"]').fill('admin');
  await page.locator('input[name="password"]').fill('gsn123');
  await page.getByRole('button', { name: 'Login' }).click();
  await page.locator('.menu-screen').waitFor();

  await openSetupChild(page, 'Items');
  await page.locator('.items-page').waitFor();
  await page.locator('.items-table tbody tr').first().waitFor();
  await page.locator('.phase5-search input').fill('WATER');
  await screenshotAtBothWidths(page, 'phase5_items_list.png', 'Items');
  await page.locator('.phase5-search input').fill('');

  await page.keyboard.press('Control+n');
  await page.locator('.phase5-item-form').waitFor();
  await screenshot(page, 'phase5_items_form_add.png');
  await page.locator('.phase5-item-form input').nth(0).fill('PHASE5 ITEM A');
  await page.locator('.phase5-item-form input').nth(1).fill('P5-A');
  await page.locator('.phase5-item-form input').nth(2).fill('5.25');
  await page.locator('.phase5-item-form input').nth(2).press('Enter');
  await page.locator('.items-table tbody tr').filter({ hasText: 'PHASE5 ITEM A' }).waitFor();

  await page.keyboard.press('Control+n');
  await page.locator('.phase5-item-form input').nth(0).fill('PHASE5 ITEM B');
  await page.locator('.phase5-item-form input').nth(1).fill('P5-B');
  await page.locator('.phase5-item-form input').nth(2).fill('9.5');
  await page.locator('.phase5-item-form input').nth(2).press('Enter');
  await page.locator('.items-table tbody tr').filter({ hasText: 'PHASE5 ITEM B' }).waitFor();

  await page.keyboard.press('Control+n');
  await page.locator('.phase5-item-form input').nth(0).fill('DUPLICATE CODE TEST');
  await page.locator('.phase5-item-form input').nth(1).fill('P5-A');
  await page.locator('.phase5-item-form input').nth(2).fill('1');
  expectedItemValidation = true;
  await page.locator('.phase5-item-form input').nth(2).press('Enter');
  await page.locator('.phase5-item-form [role="alert"]').waitFor();
  await screenshot(page, 'phase5_items_form_validation.png');
  expectedItemValidation = false;
  await page.keyboard.press('Escape');
  await page.locator('.phase5-item-form').waitFor({ state: 'detached' });

  await page.locator('.phase5-search input').fill('');
  await page.keyboard.press('Escape');
  await page.locator('.menu-screen').waitFor();
  await unlockItemsAll(page);
  await page.locator('.particulars-table').waitFor();
  await screenshotAtBothWidths(page, 'phase5_items_all_overview.png', 'Items All');

  const plainProduct = page.locator('.product-list-row').filter({ hasText: 'PLAIN BASE' }).first();
  await plainProduct.click();
  await page.locator('.direct-formula-card').waitFor();
  await screenshot(page, 'phase5_items_all_direct_formula.png');
  await page.getByRole('button', { name: 'Open Formula' }).click();
  await page.locator('.phase5-formula-modal').waitFor();
  await screenshot(page, 'phase5_formula_window_direct.png');
  await page.keyboard.press('Escape');
  await page.locator('.phase5-formula-modal').waitFor({ state: 'detached' });

  await page.locator('.product-list-row').filter({ hasText: 'AAM GUTKA' }).click();
  await page.locator('.particulars-table').waitFor();
  const whiteRow = page.locator('.particulars-table tbody tr').filter({ hasText: 'WHITE' }).first();
  await whiteRow.getByRole('button', { name: 'Formula', exact: true }).click();
  await page.locator('.phase5-formula-modal').waitFor();
  await page.locator('.formula-cost-gallon').waitFor();
  await screenshot(page, 'phase5_formula_window_white.png');
  await page.locator('.phase5-formula-modal').getByRole('button', { name: 'Edit formula row 1' }).click();
  await page.getByRole('button', { name: 'Update', exact: true }).waitFor();
  await screenshot(page, 'phase5_formula_window_edit_row.png');
  await page.keyboard.press('Escape');
  await page.locator('.phase5-formula-modal').waitFor({ state: 'detached' });

  const darkRow = page.locator('.particulars-table tbody tr').filter({ hasText: 'DARK GREY' }).first();
  await darkRow.getByRole('button', { name: 'Formula', exact: true }).click();
  await page.locator('.phase5-formula-modal').waitFor();
  await screenshot(page, 'phase5_formula_window_dark_grey.png');
  await page.keyboard.press('Escape');
  await page.locator('.phase5-formula-modal').waitFor({ state: 'detached' });

  await whiteRow.getByRole('button', { name: 'Formula', exact: true }).click();
  const picker = page.locator('.phase5-formula-modal [role="combobox"]');
  await picker.fill('WATER');
  await page.keyboard.press('Enter');
  await page.locator('.phase5-formula-modal .formula-qty-input').fill('0.1');
  await page.keyboard.press('Enter');
  await page.getByRole('alert').filter({ hasText: 'already in this formula' }).waitFor();
  await screenshot(page, 'phase5_formula_window_duplicate_error.png');
  await page.keyboard.press('Escape');
  await page.locator('.phase5-formula-modal').waitFor({ state: 'detached' });

  await page.keyboard.press('Escape');
  await page.locator('.menu-screen').waitFor();
  await page.locator('.menu-bar').filter({ hasText: 'Production' }).first().click();
  await page.locator('.production-screen').waitFor();
  await page.locator('.lookup-field-button').nth(0).click();
  await page.locator('.find-popup input').fill('AAM GUTKA');
  await page.locator('.find-popup input').press('Enter');
  await page.locator('.lookup-field-button').nth(1).click();
  await page.locator('.find-popup input').fill('WHITE');
  await page.locator('.find-popup input').press('Enter');
  await page.locator('.production-form input[type="number"]').fill('1');
  await page.getByRole('button', { name: 'GALLON' }).click();
  await page.waitForTimeout(350);
  const gallonCost = await page.locator('.production-cost-footer').innerText();
  if (!gallonCost.includes('176.00') || !gallonCost.includes('1.76')) {
    throw new Error(`Unexpected production cost for 1 GALLON: ${gallonCost}`);
  }
  await screenshotAtBothWidths(page, 'phase5_production_with_cost.png', 'Production');

  await page.locator('.production-form input[type="number"]').fill('5');
  await page.getByRole('button', { name: 'KG' }).click();
  await page.waitForTimeout(350);
  const fiveKgCost = await page.locator('.production-cost-footer').innerText();
  if (!fiveKgCost.includes('8.80') || !fiveKgCost.includes('1.76')) {
    throw new Error(`Unexpected production cost for 5 KG: ${fiveKgCost}`);
  }
  await screenshot(page, 'phase5_production_5_kg.png');
  await page.locator('[data-action="Save"]').click();
  await page.locator('.message-box').waitFor();
  await page.getByRole('button', { name: 'OK' }).click();
  await page.locator('[data-action="Last"]').click();
  await page.locator('.production-grid tbody tr').first().waitFor();
  await page.locator('[data-action="Print"]').click();
  await page.locator('.print-preview-shell').waitFor();
  await screenshot(page, 'phase5_print_preview.png');
  const previewText = await page.locator('.print-sheet').innerText();
  if (/\b(Rate|Amount|Cost)\b/i.test(previewText) || previewText.includes('8.80')) {
    throw new Error(`Print preview includes prices:\n${previewText}`);
  }
  const pdfPath = path.join(screenshotDir, 'print_sheet.pdf');
  await page.pdf({ path: pdfPath, format: 'A4', printBackground: true });
  await verifyPdfHasNoPrices(pdfPath);

  const keyboardContext = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await keyboardOnlyFlow(keyboardContext, baseUrl);
  await keyboardContext.close();

  if (errors.length) throw new Error(`Browser errors:\n${errors.join('\n')}`);
  console.log('Phase 5 browser acceptance passed at 1280x720 and 1920x1080.');
  await context.close();
} finally {
  if (browser) await browser.close();
  await Promise.all([viteProcess, apiProcess].filter(Boolean).map(child => new Promise(resolve => {
    if (child.exitCode !== null) return resolve();
    const timer = setTimeout(resolve, 3000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill();
  })));
  fs.rmSync(dbPath, { force: true });
  for (const suffix of ['-shm', '-wal']) fs.rmSync(dbPath + suffix, { force: true });
}
