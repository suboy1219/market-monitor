const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { STOCK_CATALOG } = require('../packages/core/dist');
const { parseTencentStocks, fetchPublicStocks } = require('../packages/public-market/dist');
const { tencentStock, spcx } = require('./fixtures/stock-feeds.cjs');
// These fixtures exercise regular-session batching independently of wall time.
beforeEach(t => t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-07T15:00:00Z') }));

test('manually added SPCX gets verified USD equity quotes with Yahoo blocked and retains its source time on failure', async () => {
  const core = require('../packages/core/dist');
  const symbols = core.addStock([], ' spcx '), requests = [];
  const result = await fetchPublicStocks(symbols, {
    getText: async url => { requests.push(url); return spcx; },
    getJson: async () => { assert.fail('SPCX must not depend on Yahoo'); },
  });
  assert.deepEqual(requests, ['https://qt.gtimg.cn/q=usSPCX']);
  assert.deepEqual(result.errors, []);
  assert.equal(result.quotes.length, 1);
  const quote = result.quotes[0];
  assert.equal(quote.symbol, 'SPCX'); assert.equal(quote.key, 'US:SPCX');
  assert.equal(quote.name, 'SpaceX'); assert.equal(quote.currency, 'USD');
  assert.equal(quote.last, 137.5); assert.ok(Math.abs(quote.change + 0.42) < 1e-9);
  assert.equal(quote.ts, Date.parse('2026-12-01T16:00:01-05:00'));
  assert.match(quote.source, /Tencent SPCX\.OQ/); assert.equal(result.demo, false);
  assert.equal(core.STOCK_RECOMMENDATIONS.some(item => item.symbol === 'SPCX'), false);
  for (const feed of [spcx.replace('SPCX.OQ', 'SPCE.OQ'), spcx.replace('~USD~', '~HKD~'), spcx.replace('16:00:01', '18:00:01')]) {
    assert.deepEqual(parseTencentStocks(feed, symbols), []);
  }
  const outage = await fetchPublicStocks(symbols, {
    getText: async () => { throw Error('offline'); }, getJson: async () => { throw Error('Yahoo blocked'); },
  });
  assert.equal(outage.errors.length, 1);
  const previous = core.mergeStockQuotes({}, result.quotes, symbols);
  assert.deepEqual(core.mergeStockQuotes(previous, outage.quotes, symbols), previous);
});

test('Tencent US/HK stocks preserve identity, own currency, prices and market source times', () => {
  const rows = parseTencentStocks(tencentStock('AAPL') + tencentStock('0700.HK'), ['AAPL', '0700.HK']);
  const [us, hk] = rows;
  assert.equal(us.key, 'US:AAPL'); assert.equal(us.last, 355.58); assert.equal(us.currency, 'USD');
  assert.equal(us.ts, Date.parse('2026-11-25T16:00:02-05:00')); assert.ok(Math.abs(us.change - 1.51) < 1e-9);
  assert.equal(hk.key, 'HK:0700.HK'); assert.equal(hk.last, 341); assert.equal(hk.currency, 'HKD');
  assert.equal(hk.ts, Date.parse('2026-11-26T16:08:11+08:00'));
  assert.match(us.source, /America\/New_York/); assert.match(hk.source, /UTC\+8/);
});

test('stocks outside the catalog use one domestic batch and only missing or untyped symbols fall back', async () => {
  const symbols = ['COIN', 'UBER', '9999.HK', 'UUUU', 'UNKNOWN', 'QQQ'], requests = [];
  const result = await fetchPublicStocks(symbols, {
    getText: async url => {
      requests.push(url);
      return tencentStock('COIN', { 1: 'Coinbase' }) + tencentStock('UBER', { 2: 'UBER.N', 1: 'Uber' })
        + tencentStock('9999.HK', { 1: '网易' }) + tencentStock('UUUU', { 2: 'UUUU.AM' }) + tencentStock('QQQ', { 56: 'GP-ETF' });
    },
    getJson: async url => { requests.push(url); throw Error('Yahoo blocked'); },
  });
  assert.deepEqual(result.quotes.map(quote => quote.symbol), ['COIN', 'UBER', '9999.HK', 'UUUU']);
  assert.equal(result.quotes[1].name, 'Uber'); assert.match(result.quotes[1].source, /UBER\.N/);
  assert.equal(result.quotes[2].currency, 'HKD'); assert.equal(result.quotes[2].name, '网易');
  assert.equal(requests.length, 3);
  assert.equal(requests[0], 'https://qt.gtimg.cn/q=usCOIN,usUBER,hk09999,usUUUU,usUNKNOWN,usQQQ');
  assert.match(requests[1], /\/UNKNOWN\?/); assert.match(requests[2], /\/QQQ\?/);
  assert.equal(result.errors.length, 2);
});

test('US time conversion handles daylight saving and never uses receipt time or extended-session quotes', () => {
  const [summer] = parseTencentStocks(tencentStock('AAPL', { 30: '2026-07-15 16:00:02' }), ['AAPL']);
  assert.equal(summer.ts, Date.parse('2026-07-15T20:00:02Z'));
  for (const time of ['', '2026-02-30 16:00:02', '2099-11-25 16:00:02', '2026-11-25 18:00:00', '2026-11-25 08:30:00']) {
    assert.deepEqual(parseTencentStocks(tencentStock('AAPL', { 30: time }), ['AAPL']), []);
  }
});

test('domestic equity feed rejects mismatched symbols, currencies and unverified instrument types', () => {
  for (const options of [{ 2: 'MSFT.OQ' }, { 35: 'CNY' }, { 0: '100' }, { 3: '' }, { 3: '0' }, { 56: '' }, { 56: 'UNKNOWN' }]) {
    assert.deepEqual(parseTencentStocks(tencentStock('AAPL', options), ['AAPL']), []);
  }
  assert.deepEqual(parseTencentStocks(tencentStock('0700.HK', { 75: 'USD' }), ['0700.HK']), []);
  assert.deepEqual(parseTencentStocks(tencentStock('QQQ', { 56: 'GP-ETF' }), ['QQQ']), []);
  assert.deepEqual(parseTencentStocks(tencentStock('2800.HK', { 63: 'GP-FUND' }), ['2800.HK']), []);
  const [classB] = parseTencentStocks(tencentStock('BRK-B'), ['BRK-B']);
  assert.equal(classB.symbol, 'BRK-B');
  assert.deepEqual(parseTencentStocks(tencentStock('BRK-B', { 2: 'BRK.A.N' }), ['BRK-B']), []);
});

test('one domestic batch covers the twenty equity presets without sending Yahoo requests', async () => {
  const symbols = STOCK_CATALOG.map(item => item.symbol), requests = [];
  const result = await fetchPublicStocks(symbols, {
    getText: async url => { requests.push(url); return symbols.map(symbol => tencentStock(symbol)).join('\n'); },
    getJson: async () => { throw new Error('must not request Yahoo'); },
  });
  assert.equal(result.quotes.length, 20); assert.equal(result.errors.length, 0); assert.equal(result.demo, false);
  assert.equal(requests.length, 1); assert.match(requests[0], /usBRK\.B/); assert.match(requests[0], /hk00700/);
});

test('missing domestic instruments fall back independently while an outage creates no prices', async () => {
  const stamp = Math.floor(Date.now() / 1000) - 600;
  const result = await fetchPublicStocks(['AAPL', 'MSFT'], {
    getText: async () => tencentStock('AAPL'),
    getJson: async url => {
      assert.match(url, /\/MSFT\?/);
      return { chart: { result: [{ meta: { symbol: 'MSFT', currency: 'USD', exchangeName: 'NMS', instrumentType: 'EQUITY', regularMarketPrice: 489, chartPreviousClose: 490, regularMarketTime: stamp } }] } };
    },
  });
  assert.equal(result.quotes.length, 2); assert.equal(result.quotes.find(q => q.symbol === 'MSFT').ts, stamp * 1000);
  const outage = await fetchPublicStocks(['AAPL'], { getText: async () => { throw new Error('network unavailable'); }, getJson: async () => { throw new Error('private message'); } });
  assert.deepEqual(outage.quotes, []); assert.equal(outage.errors.length, 1);
  assert.doesNotMatch(outage.errors.join(), /private message|检查代码/);
});
