CREATE TABLE IF NOT EXISTS receipts(
  id INTEGER PRIMARY KEY,
  receipt_no TEXT NOT NULL UNIQUE,
  receipt_date TEXT NOT NULL,
  customer_id INTEGER REFERENCES customers(id) ON DELETE RESTRICT,
  customer_name TEXT NOT NULL,
  amount REAL NOT NULL,
  mode TEXT NOT NULL DEFAULT 'CASH' CHECK(mode IN ('CASH','BANK','CHEQUE')),
  reference TEXT NOT NULL DEFAULT '',
  remarks TEXT NOT NULL DEFAULT '',
  created_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_receipts_customer_date ON receipts(customer_id,receipt_date);
CREATE INDEX IF NOT EXISTS idx_receipts_date ON receipts(receipt_date);
