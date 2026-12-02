function tencentStock(symbol, options = {}) {
  const hk = symbol.endsWith('.HK'), fields = Array(78).fill('');
  const code = hk ? `hk${symbol.slice(0, -3).padStart(5, '0')}` : `us${symbol.replace('-', '.')}`;
  fields[0] = hk ? '100' : '200';
  fields[1] = 'fixture';
  fields[2] = hk ? symbol.slice(0, -3).padStart(5, '0') : `${symbol.replace('-', '.')}${symbol === 'BRK-B' ? '.N' : '.OQ'}`;
  fields[3] = hk ? '341.000' : '355.58'; fields[4] = hk ? '337.400' : '354.07';
  fields[30] = hk ? '2026/11/26 16:08:11' : '2026-11-25 16:00:02';
  fields[hk ? 75 : 35] = hk ? 'HKD' : 'USD';
  fields[hk ? 63 : 56] = 'GP';
  for (const [index, value] of Object.entries(options)) fields[Number(index)] = value;
  return `v_${code}="${fields.join('~')}";`;
}
// Public Tencent response verified 2026-12-02; SPCX is the Nasdaq SpaceX equity.
const spcx = 'v_usSPCX="200~SpaceX~SPCX.OQ~137.50~137.92~139.20~85992574~0~0~136.60~6600~0~0~0~0~0~0~0~0~136.63~300~0~0~0~0~0~0~0~0~~2026-12-01 16:00:01~-0.42~-0.30~140.41~137.20~USD~85992574~11922583557~0.63~-544.12~~-269.61~~2.33~9415.43328~18673.96260~Space Exploration Technologies Corp.~-0.25~225.64~104.83~6300~10.56~~18673.96260~1.85~9.29~GP~~~-2.96~-2.70~-10.41~13581063709~6847587843~0.87~-687.50~~138.65~~~~~";';
module.exports = { tencentStock, spcx };
