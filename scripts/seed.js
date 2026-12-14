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

const customers = [
  ['ABDULLAH TRADERS ADYALA ROAD – RWP', 'RAWALPINDI', '0300-1111111', 'Adyala Road', 12500],
  ['AL-ASIM PAINT STORE D-12 – ISLAMABAD', 'ISLAMABAD', '0300-2222222', 'D-12', -1200],
  ['ALI PAINT STORE CHAKRI ROAD – RWP', 'RAWALPINDI', '0311-3333333', 'Chakri Road', 500],
  ['BEST PAINT HOUSE – GUJAR KHAN', 'GUJAR KHAN', '0333-4444444', 'Main Bazaar', 250],
  ['NATIONAL PAINT CENTER – TAXILA', 'TAXILA', '0344-5555555', 'GT Road', 0],
  ['SUPER PAINT DEALERS – GHAURI TOWN', 'ISLAMABAD', '0355-6666666', 'Ghauri Town', 7500]
];
const insertCustomer = db.prepare(
  'INSERT OR IGNORE INTO customers(name,city,phone,address,opening_balance) VALUES(?,?,?,?,?)'
);
db.transaction(() => customers.forEach(row => insertCustomer.run(...row)))();

const customerIds = customers.map(row =>
  db.prepare('SELECT id FROM customers WHERE name=? COLLATE NOCASE').get(row[0]).id
);
const now = new Date();
const isoDate = (offsetMonths, day) => {
  const date = new Date(now.getFullYear(), now.getMonth() - offsetMonths, day);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const voucherNo = (date, sequence) => {
  const [year, month] = date.split('-');
  return `${year.slice(-2)}${month}${String(sequence).padStart(3, '0')}`;
};
const insertVoucher = db.prepare(`
  INSERT OR IGNORE INTO vouchers(voucher_no,voucher_date,customer_id,customer_name,remarks,total_amount)
  VALUES(?,?,?,?,?,?)
`);
const insertVoucherLine = db.prepare(`
  INSERT INTO voucher_lines(voucher_id,product_id,item_name,shade,size,qty,rate,amount,line_order)
  VALUES(?,?,?,?,?,?,?,?,?)
`);
let voucherSequence = 1;
db.transaction(() => {
  for (let index = 0; index < 15; index += 1) {
    const customerId = customerIds[index % customerIds.length];
    const customerName = db.prepare('SELECT name FROM customers WHERE id=?').get(customerId).name;
    const monthOffset = index < 5 ? 0 : index < 10 ? 1 : 2;
    const date = isoDate(monthOffset, 3 + (index % 20));
    const no = voucherNo(date, voucherSequence++);
    const priced = index % 4 !== 3;
    const qty = 2 + (index % 5);
    const rate = priced ? 120 + (index * 5) : null;
    const amount = priced ? qty * rate : 0;
    const result = insertVoucher.run(no, date, customerId, customerName, 'Seed voucher', amount);
    if (!result.changes) continue;
    const voucherId = result.lastInsertRowid;
    insertVoucherLine.run(voucherId, aam.id, 'AAM GUTKA', index % 2 ? 'DARK GREY' : 'WHITE',
      index % 3 === 0 ? 'GALLON' : 'BKT', qty, rate, priced ? qty * rate : 0, 1);
  }
})();

const insertReceipt = db.prepare(`
  INSERT OR IGNORE INTO receipts(receipt_no,receipt_date,customer_id,customer_name,amount,mode,reference,remarks)
  VALUES(?,?,?,?,?,?,?,?)
`);
db.transaction(() => {
  for (let index = 0; index < 10; index += 1) {
    const customerId = customerIds[index % customerIds.length];
    const customerName = db.prepare('SELECT name FROM customers WHERE id=?').get(customerId).name;
    const monthOffset = index < 4 ? 0 : index < 7 ? 1 : 2;
    const date = isoDate(monthOffset, 5 + (index % 20));
    const prefix = `R${date.slice(2, 4)}${date.slice(5, 7)}`;
    const no = `${prefix}${String(index + 1).padStart(3, '0')}`;
    const modes = ['CASH', 'BANK', 'CHEQUE'];
    insertReceipt.run(no, date, customerId, customerName, 500 + index * 125,
      modes[index % modes.length], index % 3 === 0 ? `REF-${index + 1}` : '', 'Seed receipt');
  }
})();

console.log('Seed complete.');
db.close();
