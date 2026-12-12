const { test } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const fs = require('node:fs');
const esbuild = require('esbuild');
const source = esbuild.buildSync({ entryPoints: [path.resolve(__dirname, '../apps/cloudflare/worker.ts')], bundle: true, platform: 'node', format: 'cjs', write: false });
const loaded = new Module(path.resolve(__dirname, '../output/cloudflare-test.cjs'), module);
loaded._compile(source.outputFiles[0].text, path.resolve(__dirname, '../output/cloudflare-test.cjs'));
const { createWorker } = loaded.exports;
const { stockIdentity } = require('../packages/core/dist');

function harness(providers = {}) {
  let now = Date.now();
  const stored = new Map();
  const cache = { async match(key) { return stored.get(key.url)?.clone(); }, async put(key, response) { stored.set(key.url, response.clone()); } };
  const worker = createWorker({ ...providers, now: () => now });
  const env = { ASSETS: { async fetch() { return new Response('asset', { status: 404 }); } } };
  return { request: (route, init) => worker.fetch(new Request('https://example.com' + route, init), env, undefined, cache), advance(ms) { now += ms; }, now: () => now, cache };
}
const quote = (ts, last = 18) => ({ key: 'vix', ts, last, change: 1, changePct: 2, source: 'upstream' });

test('edge cache coalesces cold requests and preserves original quote time across outages and old responses', async () => {
  let calls = 0, state = 'good';
  const ts = Date.now() - 300000;
  const h = harness({ indices: async () => {
    calls++;
    if (state === 'failed') throw new Error('private failure details');
    return { quotes: [quote(state === 'old' ? ts - 1000 : ts, state === 'old' ? 999 : 18)], errors: [], everySec: 60, demo: false };
  } });
  const responses = await Promise.all([h.request('/v1/indices'), h.request('/v1/indices')]);
  assert.equal(calls, 1);
  assert.equal((await responses[0].json()).quotes[0].ts, ts);
  assert.equal(responses[1].headers.get('cache-control'), 'no-store');
  await h.request('/v1/indices?cachebust=123');
  assert.equal(calls, 1);
  h.advance(61000); state = 'failed';
  const failed = await h.request('/v1/indices').then(r => r.json());
  assert.equal(failed.ok, true); assert.equal(failed.quotes[0].ts, ts); assert.equal(failed.quotes[0].last, 18);
  assert.match(failed.errors[0], /原始时间/); assert.doesNotMatch(JSON.stringify(failed), /private/);
  h.advance(61000); state = 'old';
  const old = await h.request('/v1/indices').then(r => r.json());
  assert.equal(old.quotes[0].last, 18); assert.equal(old.quotes[0].ts, ts);
});

test('public edge validates requests before fetching, and cold failures return no fabricated quotes', async () => {
  let calls = 0;
  const h = harness({ indices: async () => { calls++; throw new Error('secret'); } });
  for (const route of ['/v1/stocks?symbols=', '/v1/stocks?symbols=bad/url', '/v1/stocks?symbols=AAPL&symbols=MSFT', '/v1/history?kind=index&id=vix&range=bad', '/v1/history?kind=index&id=vix&range=1mo&refresh=anything']) {
    assert.equal((await h.request(route)).status, 400);
  }
  assert.equal(calls, 0);
  assert.equal((await h.request('/v1/orders')).status, 404);
  assert.equal((await h.request('/v1/indices', { method: 'POST' })).status, 405);
  const result = await h.request('/v1/indices');
  assert.equal(result.status, 503);
  const data = await result.json();
  assert.deepEqual(data.quotes, []); assert.equal(data.demo, false); assert.doesNotMatch(JSON.stringify(data), /secret/);
  assert.equal((await h.request('/health')).status, 200);
});

test('stock cache normalizes symbol order and retains missing, older and extended quotes with identity and currency', async () => {
  let calls = 0;
  const ts = Date.now() - 60000;
  const h = harness({ stocks: async () => {
    calls++;
    return { everySec: 60, demo: false, errors: calls > 1 ? ['0700.HK unavailable'] : [], quotes: calls > 1
      ? [{ ...stockIdentity('AAPL'), name: 'Apple', ts: ts - 1000, last: 100, change: 1, changePct: 1, source: 'old', quoteSession: 'regular' }]
      : ['AAPL', '0700.HK'].map(symbol => ({ ...stockIdentity(symbol), name: symbol, ts, last: 200, change: 1, changePct: 1, source: 'test', quoteSession: symbol === 'AAPL' ? 'post' : 'regular' })) };
  } });
  await h.request('/v1/stocks?symbols=AAPL,0700.HK');
  await h.request('/v1/stocks?symbols=0700.HK,AAPL');
  assert.equal(calls, 1);
  h.advance(61000);
  const data = await h.request('/v1/stocks?symbols=AAPL,0700.HK').then(r => r.json());
  assert.equal(data.quotes.length, 2);
  const apple = data.quotes.find(q => q.symbol === 'AAPL'), tencent = data.quotes.find(q => q.symbol === '0700.HK');
  assert.equal(apple.quoteSession, 'post'); assert.equal(apple.ts, ts); assert.equal(apple.last, 200); assert.equal(apple.currency, 'USD');
  assert.equal(tencent.currency, 'HKD'); assert.equal(tencent.ts, ts); assert.ok(data.errors.length);
});

test('history failures retain source dates and refresh cannot bypass upstream cooldown', async () => {
  let calls = 0;
  const ts = Date.now() - 86400000, date = new Date(ts).toISOString().slice(0, 10);
  const h = harness({ history: async target => {
    if (++calls > 1) throw new Error('outage');
    return { ...target, schemaVersion: 1, source: 'original', demo: false, errors: [], points: [{ date, ts, close: 18, change: null }] };
  } });
  const route = '/v1/history?kind=index&id=vix&range=1mo';
  await h.request(route);
  await h.request(route + '&refresh=1');
  assert.equal(calls, 1);
  h.advance(301000);
  const response = await h.request(route);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.points[0].date, date); assert.equal(data.points[0].ts, ts); assert.equal(data.source, 'original'); assert.ok(data.errors.length);
});

test('deployment assets contain the standalone manifest and icon without source maps or workspace files', () => {
  const base = path.resolve(__dirname, '../apps/browser');
  const manifest = JSON.parse(fs.readFileSync(path.join(base, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone'); assert.equal(manifest.start_url, './');
  const html = fs.readFileSync(path.join(base, 'index.html'), 'utf8');
  assert.match(html, /apple-touch-icon/); assert.match(html, /safe-area-inset-top/);
  for (const icon of manifest.icons) assert.ok(fs.existsSync(path.join(base, icon.src)));
});
