const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fetchPublicCrypto, parseCoinLoreBitcoin, parseDailyStablecoin } = require('../packages/public-market/dist/crypto');

const day = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
const ts = Math.floor(Date.now() / 1000) - 120;
const lore = { data: [{ id: '90', symbol: 'BTC', nameid: 'bitcoin', price_usd: '60704.33', percent_change_24h: '3.31' }], info: { time: ts } };

test('CoinLore validates Bitcoin identity and retains provider snapshot time', () => {
  const [row] = parseCoinLoreBitcoin(lore);
  assert.equal(row.key, 'btc'); assert.equal(row.last, 60704.33);
  assert.equal(row.ts, ts * 1000); assert.equal(row.changePct, 3.31);
  assert.match(row.source, /BTC\/USD.*源快照时间/);
  assert.equal(parseCoinLoreBitcoin({ ...lore, info: {} }).length, 0);
  assert.equal(parseCoinLoreBitcoin({ ...lore, data: [{ ...lore.data[0], symbol: 'BCH' }] }).length, 0);
  assert.equal(parseCoinLoreBitcoin({ ...lore, info: { time: ts + 864000 } }).length, 0);
});

test('daily stablecoins retain distinct own CNY rates and source dates, without inventing changes', () => {
  const data = { date: day, usd: { cny: 7 }, usdt: { cny: 6.98 }, usdc: { cny: 7.02 } };
  const [usdt] = parseDailyStablecoin(data, 'usdt'), [usdc] = parseDailyStablecoin(data, 'usdc');
  assert.equal(usdt.key, 'usdtrmb'); assert.equal(usdt.last, 6.98);
  assert.equal(usdc.key, 'usdcrmb'); assert.equal(usdc.last, 7.02);
  assert.equal(usdt.ts, Date.parse(`${day}T00:00:00Z`));
  assert.equal(usdt.change, null); assert.equal(usdt.changePct, null);
  assert.match(usdt.source, /USDT\/CNY.*日度参考价（非实时）/);
  assert.deepEqual(parseDailyStablecoin({ date: day, usd: { cny: 7 }, usdc: { cny: 7.02 } }, 'usdt'), []);
  for (const date of [undefined, '2026-02-30', '2099-01-01', '2026/01/01']) {
    assert.deepEqual(parseDailyStablecoin({ ...data, date }, 'usdt'), []);
  }
});

test('reachable sources recover all three coins when CoinGecko fails and one currency mirror is unavailable', async () => {
  const requested = [];
  const rows = await fetchPublicCrypto({
    getText: async () => '',
    getJson: async url => {
      requested.push(url);
      if (url.includes('coinlore')) return lore;
      if (url.includes('coingecko') || url.includes('pages.dev')) throw new TypeError('Network request failed');
      const coin = url.includes('/usdt.') ? 'usdt' : 'usdc';
      return { date: day, [coin]: { cny: coin === 'usdt' ? 6.98 : 7.02 } };
    },
  });
  assert.deepEqual(rows.map(q => q.key).sort(), ['btc', 'usdcrmb', 'usdtrmb']);
  assert.equal(requested.filter(url => url.includes('jsdelivr')).length, 2);
  assert.equal(rows.find(q => q.key === 'usdtrmb').ts, Date.parse(`${day}T00:00:00Z`));
});

test('daily fallback cannot replace a newer CoinGecko CNY quote regardless of completion order', async () => {
  const rows = await fetchPublicCrypto({
    getText: async () => '',
    getJson: async url => {
      if (url.includes('coinlore')) return lore;
      if (url.includes('coingecko')) return { tether: { cny: 6.99, cny_24h_change: 0.2, last_updated_at: ts } };
      await new Promise(resolve => setImmediate(resolve));
      const coin = url.includes('/usdt.') ? 'usdt' : 'usdc';
      return { date: day, [coin]: { cny: 7.01 } };
    },
  });
  const usdt = rows.find(q => q.key === 'usdtrmb');
  assert.equal(usdt.last, 6.99); assert.equal(usdt.ts, ts * 1000); assert.equal(usdt.source, 'CoinGecko CNY');
});

test('a bad or unavailable stablecoin never discards the other coin or refreshes an old timestamp', async () => {
  const transport = {
    getText: async () => '',
    getJson: async url => {
      if (url.includes('/usdt.')) return { date: day, usdt: { cny: 6.98 } };
      throw new Error('unavailable');
    },
  };
  const [first] = await fetchPublicCrypto(transport), [second] = await fetchPublicCrypto(transport);
  assert.equal(first.key, 'usdtrmb'); assert.equal(second.ts, first.ts);
  assert.equal(first.ts, Date.parse(`${day}T00:00:00Z`));
});
