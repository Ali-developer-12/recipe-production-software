export function collapseSpaces(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ');
}

export function parseOpeningBalance(value) {
  const text = String(value ?? '').trim();
  if (text === '') return 0;
  if (!/^[-+]?(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text)) return null;
  const number = Number(text);
  if (!Number.isFinite(number)) return null;
  return number;
}

export function deleteCustomer(db, id) {
  const row = db.prepare('SELECT id FROM customers WHERE id=?').get(id);
  if (!row) return { status: 404, error: 'Customer not found' };

  const references = [
    ['vouchers', 'customer_id'],
    ['receipts', 'customer_id']
  ];
  for (const [table, column] of references) {
    const exists = db.prepare(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?"
    ).get(table);
    if (!exists) continue;
    const hasColumn = db.prepare(`PRAGMA table_info(${table})`)
      .all().some(info => info.name === column);
    if (hasColumn) {
      const used = db.prepare(`SELECT 1 FROM ${table} WHERE ${column}=? LIMIT 1`).get(id);
      if (used) return { status: 409, error: 'Customer has vouchers or receipts' };
    }
  }

  db.prepare('DELETE FROM customers WHERE id=?').run(id);
  return { status: 200, ok: true };
}
