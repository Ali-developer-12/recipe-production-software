export function formatMoney(value) {
  const number = Number(value || 0);
  const finite = Number.isFinite(number) ? number : 0;
  return finite.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export function formatBalance(value) {
  const number = Number(value || 0);
  if (!Number.isFinite(number) || number === 0) return '0.00';
  return `${formatMoney(Math.abs(number))} ${number > 0 ? 'Dr' : 'Cr'}`;
}
