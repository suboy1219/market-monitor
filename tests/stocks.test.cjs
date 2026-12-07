const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const core = require('../packages/core/dist');
const { createMarketServer } = require('../services/market-api/dist/server');
const { fetchStockProvider, parseYahooStock } = require('../services/market-api/dist/stocks');

const sample = (symbol = 'AAPL', ts = Date.now()) => ({ ...core.stockIdentity(symbol), name: symbol, last: 200, change: 2, changePct: 1, ts, source: 'fixture' });
async function api(t, provider) {
  const app = createMarketServer(undefined, provider);
  t.after(() => { app.close(); app.server.closeAllConnections(); });
  app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening');
  return `http://127.0.0.1:${app.server.address().port}/v1/stocks`;
}

test('US/HK watchlist canonicalizes share classes and HK codes, preserves empty lists and limits additions', () => {
  assert.deepEqual(core.addStock([], ' brk.b '), ['BRK-B']);
  assert.deepEqual(core.normalizeStockWatchlist(['aapl', 'AAPL', '0700.HK', '00700', '700.hk', 'BRK.B', 'BRK-B']), ['AAPL', '0700.HK', 'BRK-B']);
  assert.deepEqual(core.normalizeStockWatchlist(null), []);
  assert.throws(() => core.addStock(['AAPL'], 'aapl'), /已在自选/);
  for (const symbol of ['^GSPC', 'BTC-USD', '00000.HK', '100000.HK', '600519.SS', 'AAPL/../../secret', 'AAPL?key=secret', '']) assert.throws(() => core.normalizeStockSymbol(symbol));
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

test('HK quotes keep their own identity, HKD units, source timestamps and persisted aliases', () => {
  const quote = sample('0700.HK', Date.now() - 600000), now = Date.now();
  assert.deepEqual(core.stockIdentity('00700'), { key: 'HK:0700.HK', symbol: '0700.HK', market: 'HK', currency: 'HKD' });
  assert.throws(() => core.addStock(['0700.HK'], '700'), /已在自选/);
  const bad = [{ ...quote, currency: 'USD' }, { ...quote, market: 'US' }, { ...quote, key: 'US:0700.HK' }, { ...quote, symbol: '700.HK' }];
  assert.equal(core.parseStockSnapshot({ ok: true, quotes: bad }, ['0700.HK'], now).quotes.length, 0);
  const parsed = core.parseStockSnapshot({ ok: true, quotes: [quote, sample('AAPL')] }, ['0700.HK', 'AAPL'], now);
  const previous = core.mergeStockQuotes({}, parsed.quotes, ['0700.HK', 'AAPL']);
  const merged = core.mergeStockQuotes(previous, [{ ...quote, last: 999, ts: quote.ts - 1 }], ['0700.HK']);
  assert.equal(merged['HK:0700.HK'].ts, quote.ts); assert.equal(merged['HK:0700.HK'].last, 200);
  assert.equal(merged['US:AAPL'], undefined);
  const rows = core.buildStockRows(merged, ['0700.HK'], 60, now, { '0700.HK': '我的腾讯' });
  assert.equal(rows[0].market, 'HK'); assert.equal(rows[0].currency, 'HKD'); assert.equal(rows[0].stale, true); assert.equal(rows[0].name, '我的腾讯');
  const fractional = core.buildStockRows({ [quote.key]: { ...quote, last: 0.045, change: 0.001 } }, ['0700.HK'])[0];
  assert.equal(fractional.priceText, '0.045'); assert.equal(fractional.absoluteChangeText, '+0.001');
  const edited = core.saveStockTarget(['AAPL'], { AAPL: '观察' }, 'AAPL', '00700', '港股观察');
  assert.deepEqual(edited.symbols, ['0700.HK']); assert.deepEqual(edited.aliases, { '0700.HK': '港股观察' });
});

test('all stock presets have distinct identities and matching demo metadata', async () => {
  assert.equal(core.STOCK_CATALOG.length, 20);
  assert.equal(new Set(core.STOCK_CATALOG.map(item => item.symbol)).size, 20);
  assert.equal(core.STOCK_CATALOG.filter(item => item.market === 'HK').length, 10);
  for (const item of core.STOCK_CATALOG) {
    assert.equal(core.stockIdentity(item.symbol).market, item.market);
    assert.equal(core.stockIdentity(item.symbol).currency, item.currency);
  }
  const symbols = core.STOCK_CATALOG.map(item => item.symbol);
  const result = await fetchStockProvider(symbols, { MARKET_PROVIDER: 'demo' });
  assert.deepEqual(result.errors, []);
  assert.equal(core.parseStockSnapshot({ ok: true, ...result }, symbols).quotes.length, 20);
});

test('Yahoo HK adapter checks exchange, equity identity and HKD currency', async () => {
  const ts = Math.floor(Date.now() / 1000) - 600;
  const meta = { symbol: '0700.HK', currency: 'HKD', instrumentType: 'EQUITY', exchangeName: 'HKG', regularMarketPrice: 400, previousClose: 390, regularMarketTime: ts, postMarketPrice: 999 };
  const data = patch => ({ chart: { result: [{ meta: { ...meta, ...patch } }] } });
  const result = parseYahooStock('0700.HK', data({}));
  assert.equal(result.key, 'HK:0700.HK'); assert.equal(result.currency, 'HKD'); assert.equal(result.last, 400); assert.equal(result.ts, ts * 1000);
  for (const patch of [{ currency: 'CNY' }, { currency: 'USD' }, { instrumentType: 'ETF' }, { exchangeName: 'NMS' }, { symbol: 'TCEHY' }]) assert.throws(() => parseYahooStock('0700.HK', data(patch)));
  let requested;
  await fetchStockProvider(['00700'], { MARKET_PROVIDER: 'development' }, async url => { requested = url; return data({}); }, async () => '');
  assert.ok(requested.includes('/0700.HK?'));
});

test('stock API normalizes HK aliases, caches by market and coalesces mixed-market requests', async t => {
  const batches = [];
  const base = await api(t, async symbols => {
    batches.push([...symbols]); await new Promise(resolve => setTimeout(resolve, 20));
    return { quotes: symbols.map(symbol => sample(symbol)), demo: false, everySec: 60, errors: [] };
  });
  const [mixed, hk] = await Promise.all([fetch(`${base}?symbols=AAPL,00700,700.HK`).then(r => r.json()), fetch(`${base}?symbols=0700.HK`).then(r => r.json())]);
  assert.equal(batches.length, 1); assert.deepEqual(batches[0], ['AAPL', '0700.HK']);
  assert.deepEqual(mixed.quotes.map(q => q.key), ['US:AAPL', 'HK:0700.HK']);
  assert.equal(hk.quotes[0].currency, 'HKD'); assert.equal(hk.quotes[0].ts, mixed.quotes[1].ts);
  const cached = await fetch(`${base}?symbols=700`).then(r => r.json());
  assert.equal(batches.length, 1); assert.equal(cached.quotes[0].key, 'HK:0700.HK');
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

test('Yahoo adapter rejects untimed extended prices and wrong equity identities', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-07T15:00Z') });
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
  }, async () => '');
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
  for (const query of ['', '?symbols=', '?symbols=00000.HK', '?symbols=AAPL%2Fsecret', '?symbols=AAPL&symbols=MSFT', `?symbols=${Array(21).fill('AAPL').join(',')}`]) {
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
