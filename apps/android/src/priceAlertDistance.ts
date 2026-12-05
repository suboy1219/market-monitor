// Compare raw values in the instrument's own units, never formatted price text.
export function priceAlertDistance(target: number, price: number | undefined, decimals: number): string {
  if (price === undefined || !Number.isFinite(price) || !Number.isFinite(target)) return '—';
  const delta = target - price;
  if (!Number.isFinite(delta)) return '—';
  let precision = Math.max(0, Math.min(12, decimals));
  // Keep small, nonzero distances visible instead of rounding them to zero.
  while (delta !== 0 && Number(delta.toFixed(precision)) === 0 && precision < 12) precision++;
  const rounded = Number(delta.toFixed(precision));
  return `${rounded > 0 ? '+' : ''}${rounded}`;
}
