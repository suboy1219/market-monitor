const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fetchPublicIndices, parseSinaQuotes, parseTencentQuotes } = require('../packages/public-market/dist');
const feeds = require('./fixtures/index-feeds.cjs');

test('domestic feeds keep VIX spot, Treasury yield units, US index identities and original source times', () => {
  const rows = parseSinaQuotes(feeds.sina);
  const vix = rows.find(q => q.key === 'vix'), bond = rows.find(q => q.key === 'ust30');
  assert.equal(vix.last, 28.28); assert.equal(vix.ts, feeds.chinaTs);
  assert.ok(Math.abs(vix.change - 1.91) < 1e-10); assert.match(vix.source, /现货指数/);
  assert.equal(bond.last, 5.251); assert.equal(bond.ts, feeds.bondTs);
  assert.ok(Math.abs(bond.change - 0.001) < 1e-10); assert.match(bond.source, /收益率 %/);
  for (const [key, price] of [['sp500', 6000], ['dji', 44000], ['ixic', 19500]]) {
    const row = rows.find(q => q.key === key);
    assert.equal(row.last, price); assert.equal(row.ts, feeds.chinaTs); assert.match(row.source, /现货指数/);
  }
  assert.equal(rows.find(q => q.key === 'ndx').last, 20000);
  const invalid = parseSinaQuotes(feeds.sina.replaceAll('2026-11-20', '2026-02-30').replace(String(feeds.bondTs / 1000), ''));
  assert.equal(invalid.length, 0);
  assert.equal(parseSinaQuotes('var hq_str_gb_$inx="";').length, 0);
});

test('Tencent HK index backup validates identity, timestamps and previous close', () => {
  const rows = parseTencentQuotes(feeds.tencent);
  assert.deepEqual(rows.map(q => q.key), ['hsi', 'hstech', 'hscei']);
  assert.ok(rows.every(q => q.ts === feeds.chinaTs && q.last === 22219.65));
  assert.ok(Math.abs(rows[0].change + 164.09) < 1e-8);
  assert.equal(parseTencentQuotes(feeds.tencentHK('HSTECH').replace('~HSTECH~', '~HSI~')).length, 0);
  assert.equal(parseTencentQuotes(feeds.tencentHK('HSI').replace('16:08:32', '25:08:32')).length, 0);
});

test('thirteen index instruments remain available when all overseas hosts fail', async () => {
  const requested = [];
  const result = await fetchPublicIndices({
    getText: async url => { requested.push(url); return url.includes('gtimg') ? feeds.tencent : feeds.sina; },
    getJson: async url => { requested.push(url); throw new TypeError('Network request failed'); },
  });
  assert.deepEqual(result.quotes.map(q => q.key).sort(), ['vix', 'ndx', 'gold', 'oil', 'dxy', 'hkdcny', 'ust30', 'hsi', 'hstech', 'hscei', 'sp500', 'dji', 'ixic'].sort());
  assert.equal(result.demo, false); assert.equal(result.quotes.some(q => /Yahoo/.test(q.source)), false);
  assert.equal(requested.some(url => url.includes('yahoo')), false);
  assert.deepEqual(result.errors.sort(), ['alternative', 'cnn', 'crypto']);
});

test('a blocked overseas feed does not delay the start of Yahoo fallback', async () => {
  let release, started = false;
  const stalled = new Promise(resolve => { release = resolve; });
  const pending = fetchPublicIndices({
    getText: async () => '',
    getJson: async url => {
      if (url.includes('yahoo')) { started = true; throw new TypeError('fetch failed'); }
      await stalled; return {};
    },
  });
  try {
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(started, true);
  } finally { release(); }
  const result = await pending;
  assert.equal(result.quotes.length, 0);
  assert.equal(result.errors.filter(e => e.startsWith('yahoo:')).length, 12);
});

test('a Yahoo network outage stops queued requests while missing symbols allow other instruments', async () => {
  for (const [failure, expected] of [[new TypeError('Network request failed'), 1], [new Error('HTTP 404'), 12]]) {
    let calls = 0;
    await fetchPublicIndices({ getText: async () => '', getJson: async url => {
      if (url.includes('yahoo')) calls++;
      throw failure;
    } });
    assert.equal(calls, expected);
  }
});

test('overlapping domestic quotes choose the newer source time regardless of completion order', async () => {
  const fresh = 'var hq_str_hf_GC="2800,0,0,0,0,0,17:08:32,2600,0,0,0,0,2026-11-20,name";';
  const older = 'v_hf_GC="2700,0,0,0,0,0,16:08:32,2600,0,0,0,0,2026-11-20,name";';
  const result = await fetchPublicIndices({
    getText: async url => {
      if (url.includes('gtimg')) { await new Promise(resolve => setImmediate(resolve)); return older; }
      return fresh;
    },
    getJson: async () => { throw new TypeError('fetch failed'); },
  });
  const gold = result.quotes.find(q => q.key === 'gold');
  assert.equal(gold.last, 2800); assert.equal(gold.ts, feeds.chinaTs + 3600000);
  assert.match(gold.source, /Sina/);
});
