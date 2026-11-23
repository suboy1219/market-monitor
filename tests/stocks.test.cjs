const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const core = require('../packages/core/dist');
const { createMarketServer } = require('../services/market-api/dist/server');
const { fetchStockProvider, parseYahooStock } = require('../services/market-api/dist/stocks');

const sample = (symbol = 'AAPL', ts = Date.now()) => ({ key: `US:${symbol}`, symbol, name: symbol, market: 'US', currency: 'USD', last: 200, change: 2, changePct: 1, ts, source: 'fixture' });
async function api(t, provider) {
  const app = createMarketServer(undefined, provider);
  t.after(() => { app.close(); app.server.closeAllConnections(); });
  app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening');
  return `http://127.0.0.1:${app.server.address().port}/v1/stocks`;
}

test('US watchlist canonicalizes share classes, preserves empty lists and limits additions', () => {
  assert.deepEqual(core.addStock([], ' brk.b '), ['BRK-B']);
  assert.deepEqual(core.normalizeStockWatchlist(['aapl', 'AAPL', '0700.HK', 'BRK.B', 'BRK-B']), ['AAPL', 'BRK-B']);
  assert.deepEqual(core.normalizeStockWatchlist(null), []);
  assert.throws(() => core.addStock(['AAPL'], 'aapl'), /已在自选/);
  for (const symbol of ['^GSPC', 'BTC-USD', '0700.HK', '600519.SS', 'AAPL/../../secret', 'AAPL?key=secret', '']) assert.throws(() => core.normalizeStockSymbol(symbol));
  const full = Array.from({ length: 20 }, (_, i) => `STK${i}`);
  assert.throws(() => core.addStock(full, 'AAPL'), /最多关注/);
});

test('stock snapshot rejects currency/identity mismatches and future or missing timestamps', () => {
  const quote = sample(), now = quote.ts;
  const invalid = [ { ...quote, currency: 'HKD' }, { ...quote, market: 'HK' }, { ...quote, key: 'AAPL' },
    { ...quote, symbol: 'MSFT' }, { ...quote, ts: now + 120000 }, { ...quote, ts: undefined }, { ...quote, last: '200' } ];
  assert.equal(core.parseStockSnapshot({ ok: true, quotes: invalid }, ['AAPL'], now).quotes.length, 0);
  const parsed = core.parseStockSnapshot({ ok: true, quotes: [quote, quote], demo: true }, ['AAPL'], now);
  assert.equal(parsed.quotes.length, 1); assert.equal(parsed.quotes[0].ts, now); assert.equal(parsed.demo, true);
});

test('stock merges retain source times through outages, reject older data and drop removed symbols', () => {
  const old = sample('AAPL', Date.now() - 600000), removed = sample('MSFT');
  const previous = { [old.key]: old, [removed.key]: removed };
  const merged = core.mergeStockQuotes(previous, [{ ...old, last: 999, ts: old.ts - 1 }], ['AAPL']);
  assert.equal(merged['US:AAPL'].last, 200); assert.equal(merged['US:AAPL'].ts, old.ts);
  assert.equal(merged['US:MSFT'], undefined);
  const rows = core.buildStockRows(merged, ['AAPL', 'NVDA']);
  assert.equal(rows[0].currency, 'USD'); assert.equal(rows[0].stale, true); assert.equal(rows[1].priceText, '—');
  assert.equal(rows[0].changeText, '+1.00%');
});

test('Yahoo adapter uses US equities and regular-session timestamp, never post-market or wrong-currency prices', async () => {
  const ts = Math.floor(Date.now() / 1000) - 3600;
  const meta = { symbol: 'AAPL', currency: 'USD', instrumentType: 'EQUITY', exchangeName: 'NMS',
    regularMarketPrice: 200, chartPreviousClose: 198, regularMarketTime: ts, postMarketPrice: 250, shortName: 'Apple' };
  const data = value => ({ chart: { result: [{ meta: value }] } });
  assert.equal(parseYahooStock('AAPL', data(meta)).ts, ts * 1000);
  assert.equal(parseYahooStock('AAPL', data(meta)).last, 200);
  for (const patch of [{ currency: 'HKD' }, { instrumentType: 'ETF' }, { exchangeName: 'HKG' }, { symbol: 'MSFT' }]) {
    assert.throws(() => parseYahooStock('AAPL', data({ ...meta, ...patch })));
  }
  const result = await fetchStockProvider(['AAPL', 'MSFT'], { MARKET_PROVIDER: 'development' }, async url => {
    if (url.includes('/MSFT?')) throw new Error('private access key must not leak');
    return data(meta);
  });
  assert.equal(result.quotes.length, 1); assert.equal(result.quotes[0].ts, ts * 1000);
  assert.equal(result.errors.length, 1); assert.doesNotMatch(result.errors.join(), /private access key/);
  const demo = await fetchStockProvider(['AAPL', 'NOTREAL'], { MARKET_PROVIDER: 'demo' });
  assert.equal(demo.demo, true); assert.equal(demo.quotes.length, 1); assert.match(demo.errors[0], /暂无演示数据/);
});

test('stock API validates symbols, coalesces overlapping requests and isolates per-symbol errors', async t => {
  const batches = [];
  const base = await api(t, async symbols => {
    batches.push([...symbols]); await new Promise(resolve => setTimeout(resolve, 20));
    return { quotes: symbols.filter(symbol => symbol !== 'BAD').map(symbol => sample(symbol)), demo: true, everySec: 60, errors: symbols.includes('BAD') ? ['BAD 暂无演示数据'] : [] };
  });
  const [first, overlap] = await Promise.all([fetch(`${base}?symbols=AAPL,BAD`).then(r => r.json()), fetch(`${base}?symbols=AAPL`).then(r => r.json())]);
  assert.equal(batches.length, 1); assert.equal(first.quotes.length, 1);
  assert.deepEqual(overlap.errors, []); assert.deepEqual(first.errors, ['BAD 暂无演示数据']);
  for (const query of ['', '?symbols=', '?symbols=0700.HK', '?symbols=AAPL%2Fsecret', '?symbols=AAPL&symbols=MSFT', `?symbols=${Array(21).fill('AAPL').join(',')}`]) {
    assert.equal((await fetch(`${base}${query}`)).status, 400);
  }
  assert.equal((await fetch(`${base}?symbols=AAPL`, { method: 'POST' })).status, 405);
});

test('stock API outages retain prices and original timestamps after cache expiry', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1800000000000 });
  const ts = Date.now() - 600000; let calls = 0;
  const base = await api(t, async () => {
    if (++calls > 1) throw new Error('credential must not leak');
    return { quotes: [sample('AAPL', ts)], demo: false, everySec: 60, errors: [] };
  });
  await fetch(`${base}?symbols=AAPL`);
  t.mock.timers.tick(61000);
  await fetch(`${base}?symbols=AAPL`); await new Promise(resolve => setImmediate(resolve));
  const snapshot = await fetch(`${base}?symbols=AAPL`).then(r => r.json());
  assert.equal(calls, 2); assert.equal(snapshot.quotes[0].last, 200); assert.equal(snapshot.quotes[0].ts, ts);
  assert.match(snapshot.errors[0], /暂不可用/); assert.doesNotMatch(JSON.stringify(snapshot), /credential/);
});

test('stock transport encodes normalized symbols and avoids requests for an empty watchlist', async () => {
  let requested;
  await core.fetchStockSnapshot('http://localhost:8787', ['brk.b', 'AAPL'], async url => { requested = url; return { ok: true, quotes: [] }; });
  assert.equal(requested, 'http://localhost:8787/v1/stocks?symbols=BRK-B%2CAAPL');
  await core.fetchStockSnapshot('http://localhost:8787', [], async () => { throw new Error('must not fetch'); });
});
