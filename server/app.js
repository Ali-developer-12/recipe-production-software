import express from 'express';
import path from 'node:path';
import { openDb } from './db.js';
import { requireLogin, requireUnlock } from './auth.js';
import auth from './routes/auth.js';
import items from './routes/items.js';
import products from './routes/products.js';
import production from './routes/production.js';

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
  app.use('/api/items', requireLogin, items(db));
  app.use('/api/products', requireUnlock, requireLogin, products(db));
  app.use('/api/production', requireLogin, production(db));

  if (staticDir) {
    app.use(express.static(staticDir));
    app.get('*', (_req, res) => res.sendFile(path.resolve(staticDir, 'index.html')));
  }
  return app;
}
