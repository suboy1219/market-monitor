const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../packages/core/dist');
const { fetchPublicStocks, parseTencentStocks, parseSinaExtendedStocks, parseYahooStock } = require('../packages/public-market/dist');
const { sinaTsla, tencentTsla, now, yahooTsla } = require('./fixtures/extended-stock-feeds.cjs');
const regular = () => parseTencentStocks(tencentTsla, ['TSLA'], now);

test('TSLA gets domestic premarket prices without any Yahoo access or receipt-time substitution', async () => {
  const requests = [];
  const result = await fetchPublicStocks(['TSLA'], {
    getText: async (url, headers) => {
      requests.push(url);
      if (url.includes('qt.gtimg.cn')) return tencentTsla;
      assert.equal(headers.Referer, 'https://finance.sina.com.cn');
      return sinaTsla;
    },
    getJson: async () => assert.fail('Domestic premarket must work with Yahoo blocked'),
  }, now);
  assert.equal(requests.length, 2);
  assert.equal(requests[1], 'https://hq.sinajs.cn/list=gb_tsla');
  assert.deepEqual(result.errors, []);
  const [quote] = result.quotes;
  assert.equal(quote.last, 376.8334); assert.equal(quote.currency, 'USD');
  assert.equal(quote.quoteSession, 'pre'); assert.match(quote.source, /Sina.*盘前/);
  assert.equal(quote.ts, Date.parse('2026-12-07T08:04:00-05:00'));
  assert.ok(Math.abs(quote.change + 33.8166) < 1e-8);
  assert.ok(Math.abs(quote.changePct - (376.8334 / 410.65 - 1) * 100) < 1e-8);
  const restored = core.parseStockSnapshot({ ok: true, ...result }, ['TSLA'], now);
  const map = core.mergeStockQuotes({}, restored.quotes, ['TSLA']);
  const [row] = core.buildStockRows(map, ['TSLA'], 60, now);
  assert.equal(row.quoteSessionText, '盘前报价'); assert.equal(row.priceText, '376.83');
  assert.equal(core.mergeStockQuotes(map, regular(), ['TSLA'])['US:TSLA'].ts, quote.ts);
});

test('unavailable extended sources keep the original close and warn instead of labelling it premarket', async () => {
  const result = await fetchPublicStocks(['TSLA'], {
    getText: async url => { if (url.includes('qt.gtimg.cn')) return tencentTsla; throw Error('blocked'); },
    getJson: async () => assert.fail('A missing domestic extended print must not require Yahoo'),
  }, now);
  assert.equal(result.quotes[0].last, 410.65);
  assert.equal(result.quotes[0].ts, regular()[0].ts);
  assert.match(result.errors.join(), /暂未取得盘前报价/);
  assert.equal(core.buildStockRows(core.mergeStockQuotes({}, result.quotes, ['TSLA']), ['TSLA'], 60, now)[0].quoteSessionText, '常规时段报价');
});

test('Sina requires verified equity identity, matching regular close and real newer source times', () => {
  for (const feed of [sinaTsla.replace('gb_tsla', 'gb_aapl'), sinaTsla.replace('376.8334', '0'),
    sinaTsla.replace('410.6500', '999.0000'), sinaTsla.replace('Dec 07 08:04AM EST', ''),
    sinaTsla.replace('Dec 07 08:04AM EST', 'Dec 07 08:04AM EDT'),
    sinaTsla.replace('Dec 07 08:04AM EST', 'Dec 07 10:04AM EST'),
    sinaTsla.replace('Dec 07 08:04AM EST', 'Dec 08 08:04AM EST'),
    sinaTsla.replace('Dec 04 04:00PM EST', 'Dec 03 04:00PM EST'),
    sinaTsla.replace('2026-12-07 21:04:22', '2026-02-30 21:04:22')]) {
    assert.deepEqual(parseSinaExtendedStocks(feed, regular(), now), [], feed);
  }
  assert.deepEqual(parseSinaExtendedStocks(sinaTsla, [], now), []);
});

test('Sina extended timestamps handle DST, after hours, early closes and New Year rollover', () => {
  const cases = [
    ['2026-07-06 16:00:01', '2026-07-07 20:04:22', 'Jul 06 04:00PM EDT', 'Jul 07 08:04AM EDT', '2026-07-07T12:04Z', 'pre'],
    ['2026-12-07 16:00:01', '2026-12-08 06:04:22', 'Dec 07 04:00PM EST', 'Dec 07 05:04PM EST', '2026-12-07T22:04Z', 'post'],
    ['2026-11-27 13:00:01', '2026-11-28 03:04:22', 'Nov 27 01:00PM EST', 'Nov 27 02:04PM EST', '2026-11-27T19:04Z', 'post'],
    ['2026-12-31 16:00:01', '2027-01-01 08:04:22', 'Dec 31 04:00PM EST', 'Dec 31 07:04PM EST', '2027-01-01T00:04Z', 'post'],
  ];
  for (const [close, envelope, regularTime, extendedTime, expected, phase] of cases) {
    const current = Date.parse(envelope.replace(' ', 'T') + '+08:00');
    const quotes = parseTencentStocks(tencentTsla.replace('2026-12-04 16:00:01', close), ['TSLA'], current);
    const feed = sinaTsla.replace('2026-12-07 21:04:22', envelope).replace('Dec 04 04:00PM EST', regularTime).replace('Dec 07 08:04AM EST', extendedTime);
    const [quote] = parseSinaExtendedStocks(feed, quotes, current);
    assert.ok(quote, expected); assert.equal(quote.ts, Date.parse(expected)); assert.equal(quote.quoteSession, phase);
  }
});

test('Yahoo extended fallback uses timestamped bars and latest regular close for pre/post changes', async () => {
  for (const session of ['pre', 'post']) {
    const current = session === 'pre' ? now : Date.parse('2026-12-07T22:05Z');
    const quote = parseYahooStock('TSLA', yahooTsla(session), current);
    assert.equal(quote.last, 376.8334); assert.equal(quote.quoteSession, session);
    assert.equal(quote.ts, Date.parse(`2026-12-07T${session === 'pre' ? '13' : '22'}:04Z`));
    assert.ok(Math.abs(quote.change + 33.8166) < 1e-8);
  }
  const result = await fetchPublicStocks(['TSLA'], {
    getText: async () => { throw Error('Domestic sources unavailable'); },
    getJson: async url => { assert.match(url, /interval=1m.*includePrePost=true/); return yahooTsla(); },
  }, now);
  assert.equal(result.quotes.length, 1); assert.equal(result.quotes[0].quoteSession, 'pre');
});

test('Yahoo rejects untimed, future, nonnumeric, out-of-session and obsolete extended prices', () => {
  const mutate = fn => { const raw = yahooTsla(); fn(raw.chart.result[0]); return parseYahooStock('TSLA', raw, now); };
  for (const fn of [
    c => { delete c.timestamp; c.meta.preMarketPrice = 999; c.meta.fulldayPrice = 999; },
    c => { c.indicators.quote[0].close = [null, -1, '999']; },
    c => { c.timestamp = c.timestamp.map(() => now / 1000 + 120); },
    c => { c.meta.currentTradingPeriod = {}; },
    c => { c.meta.dataGranularity = '1d'; },
    c => { c.meta.regularMarketTime = Date.parse('2026-12-07T15:00Z') / 1000; },
  ]) assert.equal(mutate(fn).last, 410.65);
});

test('snapshot parser preserves known quote sessions and rejects unsupported/HK extended labels', () => {
  const quote = regular()[0];
  for (const quoteSession of ['night', 'unknown', {}, 1]) {
    assert.deepEqual(core.parseStockSnapshot({ ok: true, quotes: [{ ...quote, quoteSession }] }, ['TSLA'], now).quotes, []);
  }
  const hk = { ...quote, ...core.stockIdentity('0700.HK'), quoteSession: 'pre' };
  assert.deepEqual(core.parseStockSnapshot({ ok: true, quotes: [hk] }, ['0700.HK'], now).quotes, []);
});
