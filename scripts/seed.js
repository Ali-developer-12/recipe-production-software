import 'dotenv/config';
import { openDb } from '../server/db.js';

const db = openDb(process.env.DB_PATH || './data/gsn.sqlite');

const insertItem = db.prepare(
  'INSERT OR IGNORE INTO items(name, code, price) VALUES(?, ?, ?)'
);
const seedItems = [
  ['WATER', 'WATER', 0],
  ['STAR', 'STAR', 2.5],
  ['SODA-P', 'SODA-P', 18],
  ['R-CMC', 'R-CMC', 34],
  ['BR 4 N', 'BR4N', 42]
];
db.transaction(() => seedItems.forEach(item => insertItem.run(...item)))();

const insertProduct = db.prepare(
  'INSERT OR IGNORE INTO products(name) VALUES(?)'
);
insertProduct.run('AAM GUTKA');
const aam = db.prepare("SELECT id FROM products WHERE name=?").get('AAM GUTKA');
const insertParticular = db.prepare(
  'INSERT OR IGNORE INTO particulars(product_id, sr, type, f_code, valid) VALUES(?, ?, ?, ?, 1)'
);
insertParticular.run(aam.id, 1, 'WHITE', `${aam.id}-1`);
insertParticular.run(aam.id, 2, 'DARK GREY', `${aam.id}-2`);

const insertPlainProduct = db.prepare(
  'INSERT OR IGNORE INTO products(name) VALUES(?)'
);
insertPlainProduct.run('PLAIN BASE');
const plain = db.prepare("SELECT id FROM products WHERE name=?").get('PLAIN BASE');
insertParticular.run(plain.id, 1, null, `${plain.id}-1`);

console.log('Seed complete.');
db.close();
