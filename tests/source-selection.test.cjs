const { test } = require('node:test');
const assert = require('node:assert/strict');
const { QuoteSourceSelector } = require('../packages/public-market/dist/sourceSelection');
const { fetchPublicCrypto, cryptoSourceHealthJson } = require('../packages/public-market/dist/crypto');

const quote = (source, ts = Date.now()) => ({ key: 'btc', last: 44000, ts, change: null, changePct: null, source });
function gate() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
const tick = () => new Promise(resolve => setImmediate(resolve));

test('initial probes measure every candidate, exclude fast stale data, then query only the fastest healthy source', async () => {
  let now = 0;
  const selector = new QuoteSourceSelector(() => now), fast = gate(), slow = gate(), stale = gate();
  const called = [];
  const sources = [
    { id: 'stale', load: () => { called.push('stale'); return stale.promise; } },
    { id: 'fast', load: () => { called.push('fast'); return fast.promise; } },
    { id: 'slow', load: () => { called.push('slow'); return slow.promise; } },
  ];
  const quality = row => row.ts === 1 ? 0 : 1;
  const pending = selector.select(sources, quality);
  assert.deepEqual(called, ['stale', 'fast', 'slow']);
  now = 5; stale.resolve(quote('stale', 1)); await tick();
  now = 50; fast.resolve(quote('fast', 2)); await tick();
  now = 500; slow.resolve(quote('slow', 3));
  assert.equal((await pending).source, 'fast');
  const report = selector.report();
  assert.equal(report.find(row => row.id === 'fast').latencyMs, 50);
  assert.equal(report.find(row => row.id === 'stale').successes, 0);
  called.length = 0;
  assert.equal((await selector.select(sources, quality)).source, 'fast');
  assert.deepEqual(called, ['fast']);
});

test('a preferred-source failure switches to a stable reserve and periodic probes discover recovery', async () => {
  let now = 0, fail = false, warm = false;
  const fastGate = gate(), stableGate = gate();
  const selector = new QuoteSourceSelector(() => now, 900000), called = [];
  const sources = [
    { id: 'fast', load: async () => { called.push('fast'); if (!warm) return fastGate.promise; now += 10; if (fail) throw new Error('TLS failure'); return quote('fast'); } },
    { id: 'stable', load: async () => { called.push('stable'); if (!warm) return stableGate.promise; now += 100; return quote('stable'); } },
  ];
  const probe = selector.select(sources, () => 1);
  now = 10; fastGate.resolve(quote('fast')); await tick();
  now = 100; stableGate.resolve(quote('stable')); await probe;
  warm = true;
  fail = true; called.length = 0;
  assert.equal((await selector.select(sources, () => 1)).source, 'stable');
  assert.deepEqual(called, ['fast', 'stable']);
  called.length = 0;
  assert.equal((await selector.select(sources, () => 1)).source, 'stable');
  assert.deepEqual(called, ['stable']);
  now += 900001; fail = false; called.length = 0;
  await selector.select(sources, () => 1);
  assert.deepEqual(called, ['fast', 'stable']);
  assert.equal(selector.report().find(row => row.id === 'fast').successes, 2);
});

test('fallback returns the first healthy reserve without waiting for a hung loser, and cancellation is not a failure', async () => {
  let now = 0, warm = false;
  const selector = new QuoteSourceSelector(() => now), healthy = gate(), hung = gate();
  const sources = [
    { id: 'preferred', load: async () => { if (warm) throw new Error('offline'); return quote('preferred'); } },
    { id: 'healthy', load: async () => { if (warm) return healthy.promise; now += 100; return quote('healthy'); } },
    { id: 'hung', load: async () => { if (warm) return hung.promise; now += 200; return undefined; } },
  ];
  // Explicit gates keep the cold ranking deterministic.
  await selector.select(sources, row => row.source === 'preferred' ? 2 : 1);
  const before = selector.report().find(row => row.id === 'hung');
  warm = true;
  const result = selector.select(sources, () => 1);
  await tick();
  healthy.resolve(quote('healthy'));
  assert.equal((await result).source, 'healthy');
  hung.reject(new Error('Request aborted'));
  await tick();
  assert.deepEqual(selector.report().find(row => row.id === 'hung'), before);
});

test('recent reliability demotes an intermittently failing fast source after its recovery', async () => {
  let now = 0, failed = false;
  const selector = new QuoteSourceSelector(() => now, 1000);
  const fast = { id: 'fast', load: async () => { if (failed) throw new Error('offline'); return quote('fast'); } };
  const stable = { id: 'stable', load: async () => quote('stable') };
  await selector.select([fast, stable], () => 1);
  failed = true; await selector.select([fast, stable], () => 1);
  now += 1001; failed = false;
  assert.equal((await selector.select([fast, stable], () => 1)).source, 'stable');
  assert.equal(selector.report().find(row => row.id === 'fast').samples, 3);
});

test('all-invalid probes retain the newest original source time instead of inventing a successful refresh', async () => {
  const selector = new QuoteSourceSelector();
  const result = await selector.select([
    { id: 'older', load: async () => quote('older', 1000) },
    { id: 'newer', load: async () => quote('newer', 2000) },
    { id: 'failed', load: async () => { throw new Error('timeout'); } },
  ], () => 0);
  assert.equal(result.ts, 2000);
  assert.ok(selector.report().every(row => row.successes === 0));
});

test('network scopes isolate health and warm crypto refreshes avoid blocked sources and share the cold multi-coin request', async () => {
  const sourceScope = {}, calls = [];
  const day = new Date().toISOString().slice(0, 10);
  const transport = { sourceScope, getText: async () => '', getJson: async url => {
    calls.push(url);
    if (url.includes('bitfinex')) return [[1, Date.now(), 1, 44000]];
    if (url.includes('pages.dev')) {
      const coin = url.includes('usdt') ? 'usdt' : 'usdc';
      return { date: day, [coin]: { cny: 6.6 } };
    }
    throw new Error('blocked');
  } };
  assert.equal((await fetchPublicCrypto(transport)).length, 3);
  assert.equal(calls.filter(url => url.includes('coingecko')).length, 1);
  calls.length = 0;
  assert.equal((await fetchPublicCrypto(transport)).length, 3);
  assert.equal(calls.length, 3);
  assert.ok(calls.every(url => url.includes('bitfinex') || url.includes('pages.dev')));
  assert.deepEqual(JSON.parse(cryptoSourceHealthJson({})), {});
  const health = JSON.parse(cryptoSourceHealthJson(sourceScope));
  assert.equal(health.btc.find(row => row.id === 'bitfinex').samples, 2);
  assert.equal(health.btc.find(row => row.id === 'coinlore').successes, 0);
});
