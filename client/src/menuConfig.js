export default [
  { label: 'Production', screen: 'Production' },
  { label: 'Accounts', children: ['Customer Receipts'] },
  { label: 'General Reports', children: ['Customer Ledger'] },
  { label: 'Setup', children: ['Items All', 'Factory Items'] },
  { label: 'Voucher', children: [
    { label: 'Issue Voucher', screen: 'Issue Voucher' },
    { label: 'Items', screen: 'Voucher Items' },
    { label: 'Customers', screen: 'Customers' }
  ] },
  { label: 'Exit', action: 'exit' }
];
