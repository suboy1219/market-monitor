function tencentStock(symbol, options = {}) {
  const hk = symbol.endsWith('.HK'), fields = Array(78).fill('');
  const code = hk ? `hk${symbol.slice(0, -3).padStart(5, '0')}` : `us${symbol.replace('-', '.')}`;
  fields[0] = hk ? '100' : '200';
  fields[1] = 'fixture';
  fields[2] = hk ? symbol.slice(0, -3).padStart(5, '0') : `${symbol.replace('-', '.')}${symbol === 'BRK-B' ? '.N' : '.OQ'}`;
  fields[3] = hk ? '341.000' : '355.58'; fields[4] = hk ? '337.400' : '354.07';
  fields[30] = hk ? '2026/11/26 16:08:11' : '2026-11-25 16:00:02';
  fields[hk ? 75 : 35] = hk ? 'HKD' : 'USD';
  for (const [index, value] of Object.entries(options)) fields[Number(index)] = value;
  return `v_${code}="${fields.join('~')}";`;
}
module.exports = { tencentStock };
