const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../packages/core/dist');
const now = 1800000000000;
const sample = { key: 'vix', last: 18.5, change: 0.3, pct: 1.65, ts: now, source: 'test' };

test('catalog expands optional instruments while preserving twelve defaults and futures identity', () => {
  assert.equal(core.INDEX_CATALOG.length, 18);
  assert.equal(new Set(core.INDEX_CATALOG.map(d => d.key)).size, 18);
  assert.equal(core.normalizeIndexWatchlist(undefined).length, 12);
  const defaults = core.normalizeIndexWatchlist(undefined).map(item => item.key);
  for (const key of ['hsi', 'hstech', 'hscei', 'sp500', 'dji', 'ixic']) {
    const def = core.INDEX_CATALOG.find(item => item.key === key);
    assert.equal(def.kind, 'index'); assert.equal(def.valueUnit, '点');
    assert.ok(!defaults.includes(key));
    assert.equal(core.saveIndexTarget([], null, key)[0].key, key);
  }
  const nq = core.INDEX_CATALOG.find(d => d.key === 'ndx');
  assert.equal(nq.kind, 'future'); assert.match(nq.name, /期货/);
});
test('CPG payload normalizes pct and preserves source time including delayed quotes', () => {
  const data = core.parseSnapshot({ ok: true, quotes: [sample], everySec: 720 }, now + 1000000);
  assert.equal(data.quotes[0].changePct, 1.65);
  assert.equal(data.quotes[0].ts, now);
  assert.equal(core.isStale(data.quotes[0], now + 1000000, 720), false);
});
test('rejects unknown symbols, non-numbers, missing/future timestamps and invalid scores', () => {
  const bad = [ { ...sample, key: 'secret-stock' }, { ...sample, last: '18.5' },
    { ...sample, ts: undefined }, { ...sample, ts: now + 120000 },
    { ...sample, key: 'cnnfg', last: 101 }, { ...sample, last: NaN } ];
  assert.equal(core.parseSnapshot({ ok: true, quotes: bad }, now).quotes.length, 0);
  assert.throws(() => core.parseSnapshot({ quotes: [sample] }, now));
});
test('older or empty updates do not refresh cached quote age', () => {
  const previous = { vix: core.parseSnapshot({ ok: true, quotes: [sample] }, now).quotes[0] };
  const merged = core.mergeQuotes(previous, [{ ...previous.vix, last: 999, ts: now - 1 }]);
  assert.equal(merged.vix.last, 18.5);
  assert.equal(core.mergeQuotes(merged, []).vix.ts, now);
  assert.equal(core.isStale(merged.vix, now + 180001), true);
});
test('scores use points; FX keeps four decimals; yield price carries percent', () => {
  const def = key => core.INDEX_CATALOG.find(d => d.key === key);
  assert.equal(core.formatChange(2, def('cnnfg')), '+2.00点');
  assert.equal(core.formatChange(-0.5, def('btcfg')), '-0.50点');
  assert.equal(core.formatChange(2, def('vix')), '+2.00%');
  assert.equal(core.formatPrice(0.9258, def('hkdcny')), '0.9258');
  assert.equal(core.formatPrice(4.75, def('ust30')), '4.750%');
  assert.equal(core.formatPrice(undefined, def('vix')), '—');
});
test('empty selection persists and unknown selected keys are filtered', () => {
  assert.deepEqual(core.normalizeEnabled([]), []);
  assert.deepEqual(core.normalizeEnabled(['vix', 'bogus', 'vix']), ['vix']);
  assert.equal(core.normalizeEnabled(null).length, 12);
});
test('API URL is limited to HTTPS or local development, without embedded credentials', () => {
  assert.equal(core.validateApiUrl(' https://example.com/api/ '), 'https://example.com/api');
  assert.equal(core.validateApiUrl('http://10.0.2.2:8787'), 'http://10.0.2.2:8787');
  for (const url of ['http://public.example.com', 'https://user:secret@example.com', 'https://example.com?key=x', 'file:///etc/passwd', 'javascript:alert(1)']) assert.throws(() => core.validateApiUrl(url));
});
test('injected transport uses the versioned endpoint and rejects empty success', async () => {
  let requested;
  const result = await core.fetchIndexSnapshot('http://127.0.0.1:8787', async url => { requested = url; return { ok: true, quotes: [{ ...sample, ts: Date.now() }] }; });
  assert.equal(requested, 'http://127.0.0.1:8787/v1/indices');
  assert.equal(result.quotes.length, 1);
  await assert.rejects(core.fetchIndexSnapshot('http://localhost:8787', async () => ({ ok: true, quotes: [] })));
});
