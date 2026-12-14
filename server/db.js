import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';

export function openDb(dbPath) {
  const absoluteDbPath = path.resolve(dbPath);
  fs.mkdirSync(path.dirname(absoluteDbPath), { recursive: true });
  const db = new Database(absoluteDbPath);
  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = WAL');
  db.exec(
    'CREATE TABLE IF NOT EXISTS schema_version(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)'
  );

  const migrationDir = fileURLToPath(new URL('./migrations/', import.meta.url));
  const files = fs.readdirSync(migrationDir).filter(file => file.endsWith('.sql')).sort();
  for (const file of files) {
    const version = Number(file.slice(0, 3));
    if (db.prepare('SELECT 1 FROM schema_version WHERE version=?').get(version)) continue;

    const existingTable = db.prepare(
      'SELECT 1 FROM sqlite_master WHERE type=? AND name=?'
    ).get('table', 'items');
    if (existingTable) {
      const backupDir = path.join(path.dirname(absoluteDbPath), 'backups');
      fs.mkdirSync(backupDir, { recursive: true });
      fs.copyFileSync(
        absoluteDbPath,
        path.join(backupDir, `before-${file}-${Date.now()}.sqlite`)
      );
    }

    db.transaction(() => {
      db.exec(fs.readFileSync(path.join(migrationDir, file), 'utf8'));
      db.prepare('INSERT INTO schema_version VALUES(?,?)')
        .run(version, new Date().toISOString());
    })();
  }

  db.prepare('INSERT OR IGNORE INTO app_settings(key,value) VALUES(?,?)')
    .run('setup_password_hash', bcrypt.hashSync('1122', 10));

  if (!db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
    db.prepare('INSERT INTO users(username,password_hash) VALUES(?,?)').run(
      process.env.ADMIN_USERNAME || 'admin',
      bcrypt.hashSync(process.env.ADMIN_PASSWORD || 'gsn123', 10)
    );
  }
  return db;
}
