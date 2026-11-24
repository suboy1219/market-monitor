const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseTencentQuotes, parseSinaQuotes, fetchProvider } = require('../services/market-api/dist/providers');
const { diagnoseMarket } = require('../scripts/diagnose-market.cjs');
const core = require('../packages/core/dist');

test('text feeds retain Beijing source timestamps and isolate malformed instrument rows', () => {
  const time = Date.parse('2026-11-20T12:34:56Z');
  const tencent = 'v_hf_GC="2700,0,0,0,0,0,20:34:56,2600,0,0,0,0,2026-11-20,name";\n'
    + 'v_hf_CL="70,0,0,0,0,0,,69,0,0,0,0,,name";';
  const gold = parseTencentQuotes(tencent);
  assert.equal(gold.length, 1); assert.equal(gold[0].key, 'gold'); assert.equal(gold[0].ts, time);
  assert.equal(gold[0].last, 2700); assert.match(gold[0].source, /源时间/);
  assert.equal(parseTencentQuotes(tencent.replace('2026-11-20', '2026-02-30')).length, 0);
  const sina = 'var hq_str_hf_NQ="20000,0,0,0,0,0,20:34:56,19900,0,0,0,0,2026-11-20,name";\n'
    + 'var hq_str_DINIW="20:34:56,103,0,102,0,0,0,0,0,name,2026-11-20";\n'
    + 'var hq_str_fx_shkdcnh="20:34:56,0.91,0,0.90,0,0,0,0,0,name,0,0,0,0,0,0,,2026-11-20";';
  const rows = parseSinaQuotes(sina);
  assert.deepEqual(rows.map(q => q.key), ['ndx', 'dxy', 'hkdcny']);
  assert.ok(rows.every(q => q.ts === time));
  const merged = core.mergeQuotes({}, rows);
  assert.equal(core.mergeQuotes(merged, parseSinaQuotes(sina)).ndx.ts, time);
  assert.equal(parseSinaQuotes(sina.replaceAll('20:34:56', '25:34:56')).length, 0);
});

test('development adapter falls back after invalid timestamps and rejects CNN data without a source time', async t => {
  const now = Date.now(), sourceTime = Math.floor(now / 1000) - 600;
  const requested = [];
  t.mock.method(global, 'fetch', async url => {
    requested.push(url);
    if (url.includes('gtimg')) return new Response('v_hf_GC="999,0,0,0,0,0,12:00:00,1,0,0,0,0,2099-01-01,name";');
    if (url.includes('sinajs')) return new Response('');
    if (url.includes('cnn.io')) return Response.json({ fear_and_greed: { score: 30, previous_close: 28 } });
    if (url.includes('coingecko')) return Response.json({});
    if (url.includes('alternative.me')) return Response.json({ data: [{ value: '20', timestamp: String(sourceTime) }, { value: '18' }] });
    const symbol = decodeURIComponent(new URL(url).pathname.split('/').pop());
    return Response.json({ chart: { result: [{ meta: { symbol, regularMarketPrice: 100, chartPreviousClose: 99, regularMarketTime: sourceTime } }] } });
  });
  const result = await fetchProvider({ MARKET_PROVIDER: 'development' });
  const gold = result.quotes.find(q => q.key === 'gold');
  assert.equal(gold.last, 100); assert.equal(gold.ts, sourceTime * 1000); assert.match(gold.source, /Yahoo/);
  assert.ok(requested.some(url => url.includes('GC%3DF')));
  assert.equal(result.quotes.some(q => q.key === 'cnnfg'), false);
  assert.ok(result.errors.includes('cnn'));
  assert.ok(result.errors.includes('tencent'));
});

test('HK index feed uses spot index fields and Beijing source time without substituting an ETF', () => {
  const feed = (code, date = '2026/11/20', time = '16:08:32') => `var hq_str_rt_hk${code}="${code},name,22627.290,22383.740,22647.500,22183.160,22219.650,-164.090,-0.730,0,0,1,2,0,0,28056,21998,${date},${time},,,,";`;
  const rows = parseSinaQuotes(['HSI', 'HSTECH', 'HSCEI'].map(code => feed(code)).join('\n'));
  assert.deepEqual(rows.map(q => q.key), ['hsi', 'hstech', 'hscei']);
  assert.ok(rows.every(q => q.last === 22219.65 && q.ts === Date.parse('2026-11-20T16:08:32+08:00')));
  assert.ok(Math.abs(rows[0].change + 164.09) < 0.000001);
  assert.match(rows[0].source, /现货指数/);
  assert.equal(parseSinaQuotes(feed('HSTECH', '', '')).length, 0);
  assert.equal(parseSinaQuotes(feed('HSTECH').replace('="HSTECH,', '="HSI,')).length, 0);
  const valid = parseSinaQuotes(feed('HSI') + feed('HSTECH', '2026/02/30'));
  assert.equal(valid.length, 1); assert.equal(valid[0].key, 'hsi');
});

test('live diagnostics distinguish missing and old data, retain identity and reject demo snapshots', async () => {
  const ts = Date.now() - 86400000;
  const indices = async () => ({ demo: false, everySec: 60, errors: ['crypto'], quotes: [
    { key: 'ust30', last: 4.75, change: 0.01, changePct: 0.2, ts, source: 'yield fixture' },
    { key: 'vix', last: 18, change: 1, changePct: 2, ts: Date.now(), source: 'spot fixture' },
  ] });
  const stocks = async () => ({ demo: false, quotes: [] });
  const report = await diagnoseMarket({ indices, stocks });
  assert.equal(report.summary.indices.available, 2);
  assert.deepEqual(report.summary.indices.stale, ['ust30']);
  assert.equal(report.indices.find(r => r.key === 'ust30').valueUnit, '%');
  assert.equal(report.indices.find(r => r.key === 'ust30').sourceTime, new Date(ts).toISOString());
  assert.equal(report.indices.find(r => r.key === 'vix').status, 'fresh');
  const usdt = report.indices.find(r => r.key === 'usdtrmb');
  assert.equal(usdt.status, 'missing'); assert.equal(usdt.last, null); assert.equal(usdt.sourceTime, null);
  assert.deepEqual(report.summary.stocks.missing, ['US:AAPL', 'US:MSFT', 'US:NVDA', 'HK:0700.HK', 'HK:9988.HK']);
  const outage = await diagnoseMarket({ indices: async () => { throw new Error('private credential'); }, stocks });
  assert.equal(outage.summary.indices.available, 0);
  assert.doesNotMatch(JSON.stringify(outage), /private credential/);
  await assert.rejects(diagnoseMarket({ indices: async () => ({ demo: true }), stocks }), /不接受演示/);
});
