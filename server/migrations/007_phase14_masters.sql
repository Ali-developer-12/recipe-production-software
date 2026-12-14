ALTER TABLE customers ADD COLUMN customer_no INTEGER;
ALTER TABLE customers ADD COLUMN contact_name TEXT NOT NULL DEFAULT '';

UPDATE customers
SET customer_no = (
  SELECT COUNT(*)
  FROM customers AS earlier
  WHERE earlier.id <= customers.id
)
WHERE customer_no IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_customer_no
  ON customers(customer_no);

CREATE TABLE IF NOT EXISTS customer_no_sequence(
  id INTEGER PRIMARY KEY CHECK(id=1),
  next_no INTEGER NOT NULL
);

INSERT OR IGNORE INTO customer_no_sequence(id,next_no)
SELECT 1,COALESCE(MAX(customer_no),0)+1 FROM customers;

CREATE TABLE IF NOT EXISTS voucher_items(
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS voucher_item_shades(
  id INTEGER PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES voucher_items(id) ON DELETE CASCADE,
  shade TEXT NOT NULL COLLATE NOCASE,
  UNIQUE(item_id,shade COLLATE NOCASE)
);

CREATE TABLE IF NOT EXISTS voucher_sizes(
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE
);

INSERT OR IGNORE INTO voucher_sizes(name)
SELECT DISTINCT TRIM(size)
FROM voucher_lines
WHERE TRIM(COALESCE(size,'')) <> '';
