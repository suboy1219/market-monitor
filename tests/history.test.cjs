const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { normalizeHistoryRequest, parseHistorySnapshot, historyInstrument, historyStart, historySummary } = require('../packages/core/dist');
const { fetchHistoryProvider, parseYahooHistory } = require('../services/market-api/dist/history');
const { createMarketServer } = require('../services/market-api/dist/server');

const now = Date.parse('2026-11-25T02:00:00Z'), DAY = 86400000;
const request = { kind: 'index', id: 'vix', range: '6mo' };
const point = (date, close, change = null) => ({ date, ts: Date.parse(`${date}T00:00:00Z`), close, change });
const payload = (target, points) => ({ ok: true, schemaVersion: 1, ...target, points, source: 'fixture', demo: false, errors: [] });
function yahoo(symbol = '^VIX', type = 'INDEX') {
  return { chart: { result: [{ meta: { symbol, instrumentType: type, currency: 'USD', exchangeName: 'NMS', exchangeTimezoneName: 'America/New_York', regularMarketPrice: 25, regularMarketTime: (now - DAY) / 1000 },
    timestamp: ['2026-11-20T14:30Z', '2026-11-23T14:30Z', '2026-11-24T14:30Z'].map(date => Date.parse(date) / 1000),
    indicators: { quote: [{ close: [20, 22, 21] }] } }] } };
}

test('history contract rejects cross-instrument responses and invalid observations, retains source times and sorts dates', () => {
  assert.deepEqual(normalizeHistoryRequest('stock', '700', '1mo'), { kind: 'stock', id: '0700.HK', range: '1mo' });
  for (const args of [['index', 'NQ=F', '6mo'], ['index', 'vix', 'max'], ['stock', '../secret', '1y']]) assert.throws(() => normalizeHistoryRequest(...args));
  assert.throws(() => parseHistorySnapshot(payload({ ...request, id: 'ndx' }, []), request, now), /不匹配/);
  const data = parseHistorySnapshot(payload(request, [point('2026-11-24', 21), point('2026-11-23', 22), point('2026-02-30', 10),
    { ...point('2026-11-24', 99), ts: now + DAY }, { ...point('2026-11-22', 19), ts: now - 40 * DAY }, point('2026-11-21', NaN)]), request, now);
  assert.deepEqual(data.points, [point('2026-11-23', 22), point('2026-11-24', 21)]);
  assert.equal(historyInstrument({ kind: 'index', id: 'ust30' }).valueUnit, '%');
  assert.equal(historyInstrument({ kind: 'stock', id: '0700.HK' }).valueUnit, 'HKD');
});

test('history ranges clamp calendar months, and sentiment summaries use points instead of percentages', () => {
  assert.equal(new Date(historyStart('1mo', Date.parse('2026-03-31T13:00Z'))).toISOString(), '2026-02-28T00:00:00.000Z');
  assert.equal(new Date(historyStart('1y', Date.parse('2024-02-29T13:00Z'))).toISOString(), '2023-02-28T00:00:00.000Z');
  assert.equal(historySummary(payload({ ...request, id: 'btcfg' }, [point('2026-11-23', 20), point('2026-11-24', 30)])).change, 10);
  assert.equal(historySummary(payload(request, [point('2026-11-23', 20), point('2026-11-24', 30)])).change, 50);
  assert.equal(historySummary(payload(request, [point('2026-11-24', 20)])).change, null);
});

test('Yahoo history keeps spot/futures identity, exchange dates and raw closes, and excludes an unfinished session', () => {
  const data = parseYahooHistory(request, yahoo(), now);
  assert.deepEqual(data.points.map(row => row.date), ['2026-11-20', '2026-11-23', '2026-11-24']);
  assert.ok(Math.abs(data.points[1].change - 10) < 1e-9);
  assert.equal(data.points[0].ts, Date.parse('2026-11-20T14:30Z'));
  assert.throws(() => parseYahooHistory({ ...request, id: 'ndx' }, yahoo('^NDX'), now), /identity/);
  assert.throws(() => parseYahooHistory({ ...request, kind: 'stock', id: 'AAPL' }, yahoo('AAPL', 'ETF'), now), /identity/);
  const raw = yahoo('AAPL', 'EQUITY'); raw.chart.result[0].meta.currency = 'HKD';
  assert.throws(() => parseYahooHistory({ ...request, kind: 'stock', id: 'AAPL' }, raw, now), /US\/HK/);
  const live = yahoo(); live.chart.result[0].meta.currentTradingPeriod = { regular: { start: Date.parse('2026-11-24T14:30Z') / 1000, end: Date.parse('2026-11-24T21:00Z') / 1000 } };
  assert.equal(parseYahooHistory(request, live, Date.parse('2026-11-24T17:00Z')).points.at(-1).date, '2026-11-23');
});

test('history day counts use daily changes for the entire range, keep tiny moves and exclude unknown changes from flat days', () => {
  const data = payload(request, [point('2026-11-13', 20, 1), point('2026-11-16', 19, -1), point('2026-11-17', 19, 0),
    point('2026-11-18', 20), point('2026-11-19', 20.000001, 0.000001), point('2026-11-20', 20, -0.000001), point('2026-11-23', 21, NaN)]);
  const before = structuredClone(data);
  for (const target of [request, { ...request, id: 'btcfg' }, { ...request, kind: 'stock', id: 'AAPL' }]) {
    const { upDays, downDays, flatDays, unknownDays } = historySummary({ ...data, ...target });
    assert.deepEqual({ upDays, downDays, flatDays, unknownDays }, { upDays: 2, downDays: 2, flatDays: 1, unknownDays: 2 });
    assert.equal(upDays + downDays + flatDays + unknownDays, data.points.length);
  }
  assert.deepEqual(data, before);
  const empty = historySummary(payload(request, []));
  assert.equal(empty.upDays + empty.downDays + empty.flatDays + empty.unknownDays, 0);
});

test('history sources use each stablecoin CNY price and source timestamps; daily sentiment changes are points', async () => {
  for (const [id, coin] of [['usdtrmb', 'tether'], ['usdcrmb', 'usd-coin']]) {
    const target = { ...request, id, range: '1mo' };
    const data = await fetchHistoryProvider(target, {}, async url => {
      assert.match(url, new RegExp(`/coins/${coin}/market_chart\\?vs_currency=cny`));
      return { prices: [[now - 2 * DAY - 2 * 3600000, 7.1], [now - DAY - 2 * 3600000, 7.2], [now - 10000, 7.3]] };
    }, now);
    assert.equal(data.points.length, 2); assert.equal(data.points.at(-1).close, 7.2);
    assert.equal(data.points.at(-1).ts, now - DAY - 2 * 3600000);
  }
  const target = { ...request, id: 'btcfg' };
  const sentiment = await fetchHistoryProvider(target, {}, async () => ({ data: [{ value: '25', timestamp: (now - DAY) / 1000 }, { value: '20', timestamp: (now - 2 * DAY) / 1000 }] }), now);
  assert.equal(sentiment.points.at(-1).change, 5);
  const cnn = await fetchHistoryProvider({ ...request, id: 'cnnfg' }, {}, async () => ({ fear_and_greed_historical: { data: [
    { x: now - DAY - 2 * 3600000, y: 22 }, { x: now - 2 * 3600000, y: 25 }, { x: now - 10000, y: 40 },
  ] } }), now);
  assert.equal(cnn.points.at(-1).date, '2026-11-25'); assert.equal(cnn.points.at(-1).close, 25); assert.equal(cnn.points.at(-1).change, 3);
});

test('history never silently substitutes demo or a different instrument after source failure', async () => {
  await assert.rejects(fetchHistoryProvider(request, {}, async () => { throw new Error('outage'); }, now), /outage/);
  await assert.rejects(fetchHistoryProvider(request, { MARKET_PROVIDER: 'cpg' }, async () => { throw new Error('must not call'); }, now), /not configured/);
  const demo = await fetchHistoryProvider(request, { MARKET_PROVIDER: 'demo' }, undefined, now);
  assert.equal(demo.demo, true); assert.match(demo.source, /虚拟历史/); assert.ok(demo.points.length > 100);
});

test('HSTECH history keeps the cash index identity and source session dates without unfinished closes', async () => {
  const target = { ...request, id: 'hstech' };
  const raw = { code: 0, data: { hkHSTECH: { qt: { hkHSTECH: ['100', '恒生科技指数', 'HSTECH'] }, day: [
    ['2026-11-23', '4000', '4100'], ['2026-11-24', '4100', '4200'], ['2026-11-25', '4200', '4300'],
  ] } } };
  const result = await fetchHistoryProvider(target, {}, async url => { assert.match(url, /hkHSTECH,day/); return raw; }, now);
  assert.equal(result.points.length, 2); assert.equal(result.points.at(-1).close, 4200);
  assert.equal(result.points.at(-1).ts, Date.parse('2026-11-24T00:00:00+08:00'));
  raw.data.hkHSTECH.qt.hkHSTECH[2] = 'HSI';
  await assert.rejects(fetchHistoryProvider(target, {}, async () => raw, now), /identity/);
});

test('history API validates queries, coalesces requests, caches by instrument/range and preserves dates on failed refresh', async t => {
  let calls = 0, fail = false;
  const app = createMarketServer(undefined, undefined, async target => {
    calls++; await new Promise(resolve => setTimeout(resolve, 10));
    if (fail) throw new Error('private provider credential');
    return payload(target, [point('2026-11-23', 22), point('2026-11-24', 21)]);
  });
  t.after(() => { app.close(); app.server.closeAllConnections(); });
  app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening');
  const base = `http://127.0.0.1:${app.server.address().port}/v1/history`;
  const url = `${base}?kind=index&id=vix&range=6mo`;
  const [first, second] = await Promise.all([fetch(url).then(r => r.json()), fetch(url).then(r => r.json())]);
  assert.equal(calls, 1); assert.deepEqual(first, second);
  assert.deepEqual((await fetch(url).then(r => r.json())).points, first.points); assert.equal(calls, 1);
  await fetch(`${base}?kind=index&id=vix&range=1mo`); assert.equal(calls, 2);
  fail = true;
  const stale = await fetch(`${url}&refresh=1`).then(r => r.json());
  assert.deepEqual(stale.points, first.points); assert.equal(stale.errors.length, 1);
  assert.doesNotMatch(JSON.stringify(stale), /credential/);
  const unavailable = await fetch(`${base}?kind=stock&id=AAPL&range=6mo`);
  assert.equal(unavailable.status, 503); assert.doesNotMatch(await unavailable.text(), /credential/);
  for (const query of ['kind=index&id=unknown&range=6mo', 'kind=index&id=vix&range=2y', 'kind=index&id=vix&id=gold&range=6mo', 'kind=index&id=vix&range=6mo&refresh=all']) assert.equal((await fetch(`${base}?${query}`)).status, 400);
  assert.equal((await fetch(url, { method: 'POST' })).status, 405);
});
