CREATE TABLE IF NOT EXISTS vouchers(
  id INTEGER PRIMARY KEY,
  voucher_no TEXT NOT NULL UNIQUE,
  voucher_date TEXT NOT NULL,
  customer_id INTEGER REFERENCES customers(id) ON DELETE RESTRICT,
  customer_name TEXT NOT NULL,
  remarks TEXT NOT NULL DEFAULT '',
  total_amount REAL NOT NULL DEFAULT 0,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS voucher_lines(
  id INTEGER PRIMARY KEY,
  voucher_id INTEGER NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  item_name TEXT NOT NULL,
  shade TEXT NOT NULL DEFAULT '',
  size TEXT NOT NULL DEFAULT '',
  qty REAL NOT NULL,
  rate REAL,
  amount REAL NOT NULL DEFAULT 0,
  line_order INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_vouchers_customer_date ON vouchers(customer_id,voucher_date);
CREATE INDEX IF NOT EXISTS idx_vouchers_date ON vouchers(voucher_date);
CREATE INDEX IF NOT EXISTS idx_voucher_lines_voucher ON voucher_lines(voucher_id);
