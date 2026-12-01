const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const esbuild = require('esbuild');
const ts = require('typescript');
const { options } = require('../scripts/prepare-harmony.cjs');
const feeds = require('./fixtures/index-feeds.cjs');
const compiled = esbuild.buildSync({ ...options, format: 'cjs', write: false, logLevel: 'silent' }).outputFiles[0].text;
const moduleValue = { exports: {} };
// Intentionally no fetch, URL, AbortController, Node require, or browser globals.
vm.runInNewContext(compiled, { module: moduleValue, exports: moduleValue.exports });
const market = moduleValue.exports;
const initial = () => market.restoreIndexState('');
const snapshot = (last = 20000, stamp = feeds.chinaTs) => JSON.stringify({ ok: true, quotes: [{ key: 'ndx', last, ts: stamp, change: 100, changePct: 0.5, source: 'NQ futures' }] });

test('Harmony reuses the shared catalog, price units and original source time', () => {
  const choices = JSON.parse(market.indexChoicesJson(initial()));
  assert.equal(choices.length, 18);
  assert.equal(choices.filter(choice => choice.enabled).length, 12);
  assert.match(choices.find(choice => choice.key === 'ndx').description, /NQ 连续期货/);
  const state = market.mergeIndexState(initial(), snapshot());
  const row = JSON.parse(market.indexRowsJson(state, feeds.chinaTs + 600000)).find(row => row.key === 'ndx');
  assert.equal(row.price, '20,000.00');
  assert.match(row.name, /期货/);
  assert.equal(row.sourceTime, '2026-11-20 16:08:32 UTC+8');
  assert.equal(row.stale, true);
});

test('Harmony retains empty selections on restart and never rewrites old quotes as newly received', () => {
  let state = market.mergeIndexState(initial(), snapshot());
  const older = market.mergeIndexState(state, snapshot(1, feeds.chinaTs - 60000));
  assert.equal(JSON.parse(older).quotes.ndx.last, 20000);
  assert.equal(JSON.parse(older).quotes.ndx.ts, feeds.chinaTs);
  assert.throws(() => market.mergeIndexState(state, '{"ok":true,"quotes":[]}'));
  assert.throws(() => market.mergeIndexState(state, snapshot().replace('"ok":true', '"ok":true,"demo":true')));
  for (const choice of JSON.parse(market.indexChoicesJson(state)).filter(choice => choice.enabled)) state = market.toggleIndex(state, choice.key);
  assert.deepEqual(JSON.parse(market.indexRowsJson(market.restoreIndexState(state))), []);
  assert.equal(JSON.parse(state).quotes.ndx.ts, feeds.chinaTs);
  assert.throws(() => market.restoreIndexState('{broken'));
  assert.throws(() => market.restoreIndexState('{"version":1,"source":"other","enabled":[],"quotes":{}}'));
});

test('Harmony transport injection loads partial real-source fixtures without web APIs or invented fallbacks', async () => {
  const requests = [];
  const result = await market.loadIndices(async (url, headerJson) => {
    requests.push(url);
    assert.match(url, /^https:\/\//);
    if (url.includes('hq.sinajs.cn')) {
      assert.equal(JSON.parse(headerJson).Referer, 'https://finance.sina.com.cn');
      return feeds.sina;
    }
    if (url.includes('qt.gtimg.cn')) return feeds.tencent;
    throw new Error('Network request failed');
  });
  const data = JSON.parse(result);
  assert.equal(data.demo, false);
  assert.equal(data.quotes.length, 13);
  assert.equal(data.quotes.find(row => row.key === 'ust30').last, 5.251);
  const saved = market.mergeIndexState(initial(), result);
  assert.equal(JSON.parse(saved).quotes.vix.ts, feeds.chinaTs);
  assert.match(market.missingIndices(saved, result), /CNN/);
  assert.equal(requests.some(url => url.includes('yahoo')), false);
  await assert.rejects(market.loadIndices(async () => { throw new Error('Network request failed'); }), /暂未取得行情/);
});

test('Harmony stablecoins use their own CNY prices and display non-realtime source dates', async () => {
  const day = '2026-11-20';
  const result = await market.loadIndices(async url => {
    if (url.includes('currency-api.pages.dev')) {
      const coin = url.includes('usdt') ? 'usdt' : 'usdc';
      return JSON.stringify({ date: day, [coin]: { cny: coin === 'usdt' ? 6.98 : 7.02 } });
    }
    throw new Error('Network request failed');
  });
  const saved = market.mergeIndexState(initial(), result);
  const rows = JSON.parse(market.indexRowsJson(saved));
  assert.equal(rows.find(row => row.key === 'usdtrmb').price, '6.9800');
  assert.equal(rows.find(row => row.key === 'usdcrmb').price, '7.0200');
  assert.match(rows.find(row => row.key === 'usdtrmb').source, /日度参考价（非实时）/);
  assert.equal(JSON.parse(saved).quotes.usdtrmb.ts, Date.parse(`${day}T00:00Z`));
});

test('Harmony public request guard rejects credential URLs, local hosts and unrelated CDN paths', () => {
  for (const url of ['http://qt.gtimg.cn/q=x', 'https://127.0.0.1/', 'https://user:pass@qt.gtimg.cn/q=x', 'https://qt.gtimg.cn:443/q=x', 'https://qt.gtimg.cn@evil.example/', 'https://cdn.jsdelivr.net/npm/unrelated/index.js', 'https://latest.currency-api.pages.dev/v1/currencies/usd.min.json']) {
    assert.throws(() => market.assertPublicMarketUrl(url), /Unsupported/);
  }
  market.assertPublicMarketUrl('https://qt.gtimg.cn/q=x');
  assert.doesNotMatch(compiled, /CPG_READ_KEY|CPG_INDEX_URL|process\.env|node:http|react-native/);
});

// Exercise the actual .ets transport logic with SDK doubles. This does not
// replace compiling ArkTS or verifying native APIs on a Harmony device.
function nativeHttp(response) {
  const timers = new Map(), handles = [];
  let sequence = 0;
  const sdk = {
    RequestMethod: { GET: 'GET' }, HttpDataType: { ARRAY_BUFFER: 2 },
    createHttp() {
      const handle = { destroyed: false, request(url, options) { this.url = url; this.options = options; return response === null ? new Promise(() => {}) : Promise.resolve(response); }, destroy() { this.destroyed = true; } };
      handles.push(handle);
      return handle;
    },
  };
  const source = fs.readFileSync('apps/harmony/entry/src/main/ets/market/PublicHttp.ets', 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(code, {
    module: mod, exports: mod.exports,
    require(name) {
      if (name === '@kit.NetworkKit') return { http: sdk };
      if (name === '@kit.ArkTS') return { util: { TextDecoder: { create: encoding => ({ decodeToString: value => new TextDecoder(encoding).decode(value) }) } } };
      if (name === '../generated/market') return market;
      throw new Error(name);
    },
    setTimeout(callback, ms) { const id = ++sequence; timers.set(id, { callback, ms }); return id; },
    clearTimeout(id) { timers.delete(id); },
  });
  return { client: new mod.exports.PublicHttp(), timers, handles };
}

test('Harmony native HTTP adapter decodes GBK feeds, releases handles and disables network cache', async () => {
  const bytes = Uint8Array.from([0xd6, 0xd0]); // GBK: 中
  const native = nativeHttp({ responseCode: 200, result: bytes.buffer });
  assert.equal(await native.client.getText('https://qt.gtimg.cn/q=x', '{"Referer":"https://finance.sina.com.cn"}'), '中');
  assert.equal(native.handles[0].options.usingCache, false);
  assert.equal(native.handles[0].options.header.Referer, 'https://finance.sina.com.cn');
  assert.equal(native.handles[0].destroyed, true);
  native.client.cancel();
  assert.equal(native.timers.size, 0);
  await assert.rejects(native.client.getText('https://qt.gtimg.cn/q=x', '{}'), /aborted/);
  assert.equal(native.handles.length, 1);
});

test('Harmony native HTTP adapter rejects failures, bounds stuck requests and cancels queued fallbacks', async () => {
  const failed = nativeHttp({ responseCode: 503 });
  await assert.rejects(failed.client.getText('https://qt.gtimg.cn/q=x', '{}'), /HTTP 503/);
  assert.equal(failed.handles[0].destroyed, true);
  failed.client.cancel();
  for (const ms of [8000, 18000]) {
    const native = nativeHttp(null);
    const pending = native.client.getText('https://qt.gtimg.cn/q=x', '{}');
    const rejected = assert.rejects(pending, /timeout|aborted/);
    [...native.timers.values()].find(timer => timer.ms === ms).callback();
    await rejected;
    assert.equal(native.handles[0].destroyed, true);
    native.client.cancel();
    assert.equal(native.timers.size, 0);
  }
  const native = nativeHttp(null);
  const pending = assert.rejects(native.client.getText('https://qt.gtimg.cn/q=x', '{}'), /aborted/);
  native.client.cancel();
  await pending;
  assert.equal(native.handles[0].destroyed, true);
});
