import express from 'express';
import path from 'node:path';
import { openDb } from './db.js';
import { requireLogin, requireUnlock } from './auth.js';
import auth from './routes/auth.js';
import items from './routes/items.js';
import products from './routes/products.js';
import production from './routes/production.js';
import customers from './routes/customers.js';
import vouchers from './routes/vouchers.js';
import voucherItems, { voucherSizes } from './routes/voucherItems.js';
import receipts from './routes/receipts.js';
import ledger from './routes/ledger.js';

export function createApp({
  dbPath = process.env.DB_PATH || './data/gsn.sqlite',
  staticDir
} = {}) {
  const db = openDb(dbPath);
  const app = express();
  app.locals.db = db;
  app.use(express.json());

  app.get('/api/config', (_req, res) =>
    res.json({ companyName: process.env.COMPANY_NAME || 'GSN Paint' })
  );
  app.use('/api', auth(db));
  app.use('/api/items', requireLogin, requireUnlock, items(db));
  app.use('/api/products', requireUnlock, requireLogin, products(db));
  app.use('/api/production', requireLogin, production(db));
  app.use('/api/customers', requireLogin, customers(db));
  app.use('/api/vouchers', requireLogin, vouchers(db));
  app.use('/api/voucher-items', requireLogin, voucherItems(db));
  app.use('/api/voucher-sizes', requireLogin, voucherSizes(db));
  app.use('/api/receipts', requireLogin, receipts(db));
  app.use('/api/ledger', requireLogin, ledger(db));

  if (staticDir) {
    app.use(express.static(staticDir));
    app.get('*', (_req, res) => res.sendFile(path.resolve(staticDir, 'index.html')));
  }
  return app;
}
