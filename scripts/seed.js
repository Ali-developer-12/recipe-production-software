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

const itemId = name => db.prepare('SELECT id FROM items WHERE name=? COLLATE NOCASE').get(name)?.id;
const insertFormula = db.prepare(
  'INSERT OR IGNORE INTO formula_lines(particular_id,item_id,value_per_kg,line_order) VALUES(?,?,?,?)'
);
const white = db.prepare('SELECT id FROM particulars WHERE product_id=? AND type=?').get(aam.id, 'WHITE');
const dark = db.prepare('SELECT id FROM particulars WHERE product_id=? AND type=?').get(aam.id, 'DARK GREY');
const plainParticular = db.prepare('SELECT id FROM particulars WHERE product_id=? AND type IS NULL').get(plain.id);
if (white) {
  insertFormula.run(white.id, itemId('WATER'), 0.296, 1);
  insertFormula.run(white.id, itemId('STAR'), 0.704, 2);
}
if (dark) {
  insertFormula.run(dark.id, itemId('WATER'), 0.350, 1);
  insertFormula.run(dark.id, itemId('SODA-P'), 0.150, 2);
  insertFormula.run(dark.id, itemId('R-CMC'), 0.500, 3);
}
if (plainParticular) {
  insertFormula.run(plainParticular.id, itemId('WATER'), 0.500, 1);
  insertFormula.run(plainParticular.id, itemId('BR 4 N'), 0.500, 2);
}

insertPlainProduct.run('NO FORMULA');

console.log('Seed complete.');
db.close();
