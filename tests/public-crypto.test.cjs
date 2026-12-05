const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fetchPublicCrypto, parseCoinLoreBitcoin, parseDailyStablecoin, parseBitstampBitcoin, parseCoinPaprikaBitcoin, parseCoinbaseBitcoin, parseBitfinexBitcoin } = require('../packages/public-market/dist/crypto');

const day = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
const ts = Math.floor(Date.now() / 1000) - 120;
const lore = { data: [{ id: '90', symbol: 'BTC', nameid: 'bitcoin', price_usd: '60704.33', percent_change_24h: '3.31' }], info: { time: ts } };
const bitstamp = { last: '44200', timestamp: String(ts), market_type: 'SPOT', percent_change_24: '-2' };
const paprika = { id: 'btc-bitcoin', symbol: 'BTC', last_updated: new Date(ts * 1000).toISOString(), quotes: { USD: { price: 44210, percent_change_24h: -1.9 } } };

test('last-trade reserves preserve trade timestamps and leave unavailable changes unknown', async () => {
  const coinbase = { trade_id: 123, price: '44001', time: new Date(ts * 1000).toISOString() };
  const bitfinex = [[123, ts * 1000, 0.01, 44002]];
  for (const [provider, data, parser, last] of [['coinbase', coinbase, parseCoinbaseBitcoin, 44001], ['bitfinex', bitfinex, parseBitfinexBitcoin, 44002]]) {
    const [row] = parser(data);
    assert.equal(row.last, last); assert.equal(row.ts, ts * 1000); assert.equal(row.change, null); assert.equal(row.changePct, null);
    const recovered = await fetchPublicCrypto({ getText: async () => '', getJson: async url => {
      if (url.includes(provider)) return data;
      throw new Error('all earlier sources unavailable');
    } });
    assert.equal(recovered[0].last, last); assert.equal(recovered[0].ts, row.ts);
  }
  for (const invalid of [{ ...coinbase, time: undefined }, { ...coinbase, time: '2099-01-01T00:00:00Z' }, { ...coinbase, price: 0 }, { ...coinbase, trade_id: undefined }]) assert.deepEqual(parseCoinbaseBitcoin(invalid), []);
  for (const invalid of [[], ['error', 10000, 'unknown symbol'], [[123, null, 1, 44000]], [[123, Date.now() + 86400000, 1, 44000]], [[123, ts * 1000, 1, 0]]]) assert.deepEqual(parseBitfinexBitcoin(invalid), []);
});

test('reserved Bitcoin providers validate USD spot/coin identity and original timestamps', () => {
  const [stamp] = parseBitstampBitcoin(bitstamp), [pap] = parseCoinPaprikaBitcoin(paprika);
  assert.equal(stamp.last, 44200); assert.equal(stamp.ts, ts * 1000); assert.equal(stamp.changePct, -2);
  assert.match(stamp.source, /Bitstamp BTC\/USD.*源快照时间/);
  assert.equal(pap.last, 44210); assert.equal(pap.ts, ts * 1000); assert.match(pap.source, /CoinPaprika BTC\/USD/);
  for (const invalid of [{ market_type: 'PERPETUAL' }, { market_type: undefined }, { timestamp: undefined }, { timestamp: String(ts + 864000) }, { last: '0' }]) {
    assert.deepEqual(parseBitstampBitcoin({ ...bitstamp, ...invalid }), []);
  }
  for (const invalid of [{ id: 'bch-bitcoin-cash' }, { symbol: 'BCH' }, { last_updated: '' }, { last_updated: '2026-12-05T05:00:00' }, { quotes: { USDT: { price: 44000 } } }, { last_updated: '2099-01-01T00:00:00Z' }]) {
    assert.deepEqual(parseCoinPaprikaBitcoin({ ...paprika, ...invalid }), []);
  }
});

test('failure, invalid responses and stale HTTP successes activate reserved Bitcoin sources each refresh', async () => {
  for (const primary of [null, {}, { ...lore, info: { time: ts - 5 * 86400 } }]) {
    const requested = [];
    const transport = { getText: async () => '', getJson: async url => {
      requested.push(url);
      if (url.includes('coinlore')) { if (primary === null) throw new Error('TLS failure'); return primary; }
      if (url.includes('bitstamp')) throw new Error('timeout');
      if (url.includes('coinpaprika')) return paprika;
      throw new Error('blocked');
    } };
    for (let round = 0; round < 2; round++) {
      const rows = await fetchPublicCrypto(transport);
      assert.equal(rows.length, 1); assert.equal(rows[0].last, 44210); assert.equal(rows[0].ts, ts * 1000);
    }
    assert.equal(requested.filter(url => url.includes('bitstamp')).length, 2);
    assert.equal(requested.filter(url => url.includes('coinpaprika')).length, 2);
  }
});

test('stale faster responses cannot displace a fresh Bitcoin quote in either completion order', async () => {
  for (const slow of ['bitstamp', 'coinpaprika']) {
    const rows = await fetchPublicCrypto({ getText: async () => '', getJson: async url => {
      if (url.includes(slow)) await new Promise(resolve => setImmediate(resolve));
      if (url.includes('coinlore')) return { ...lore, info: { time: ts - 86400 } };
      if (url.includes('bitstamp')) return bitstamp;
      if (url.includes('coinpaprika')) return { ...paprika, last_updated: new Date((ts - 600) * 1000).toISOString() };
      throw new Error('offline');
    } });
    assert.equal(rows[0].last, 44200); assert.equal(rows[0].ts, ts * 1000);
  }
});

test('warm fresh Bitcoin skips reserved traffic and total outages preserve old source times', async () => {
  for (const stale of [false, true]) {
    const requested = [], stamp = ts - (stale ? 86400 : 0);
    const transport = { sourceScope: {}, getText: async () => '', getJson: async url => {
      requested.push(url);
      if (url.includes('coinlore')) return { ...lore, info: { time: stamp } };
      throw new Error('unavailable');
    } };
    await fetchPublicCrypto(transport);
    assert.equal(requested.filter(url => url.includes('bitstamp')).length, 1);
    requested.length = 0;
    const rows = await fetchPublicCrypto(transport);
    assert.equal(rows[0].ts, stamp * 1000);
    assert.equal(requested.some(url => url.includes('bitstamp')), stale);
  }
});

test('old daily successes try the other mirror and never replace newer dates with older ones', async () => {
  for (const mirrorIsNewer of [true, false]) {
    const requested = [];
    const older = new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10);
    const rows = await fetchPublicCrypto({ getText: async () => '', getJson: async url => {
      requested.push(url);
      if (!url.includes('/usdt.')) throw new Error('unavailable');
      return { date: url.includes('pages.dev') ? (mirrorIsNewer ? older : day) : (mirrorIsNewer ? day : older), usdt: { cny: url.includes('pages.dev') ? 6.8 : 6.9 } };
    } });
    assert.equal(requested.filter(url => url.includes('/usdt.')).length, 2);
    assert.equal(rows[0].ts, Date.parse(`${day}T00:00:00Z`));
    assert.equal(rows[0].last, mirrorIsNewer ? 6.9 : 6.8);
  }
});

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
