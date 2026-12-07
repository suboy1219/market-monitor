const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const esbuild = require('esbuild');
const ts = require('typescript');
const { options } = require('../scripts/prepare-harmony.cjs');
const feeds = require('./fixtures/index-feeds.cjs');
const { tencentStock } = require('./fixtures/stock-feeds.cjs');
const compiled = esbuild.buildSync({ ...options, format: 'cjs', write: false, logLevel: 'silent' }).outputFiles[0].text;
const moduleValue = { exports: {} };
// Intentionally no fetch, URL, AbortController, Node require, or browser globals.
vm.runInNewContext(compiled, { module: moduleValue, exports: moduleValue.exports });
const market = moduleValue.exports;
const initial = () => market.restoreIndexState('');
const snapshot = (last = 20000, stamp = feeds.chinaTs) => JSON.stringify({ ok: true, quotes: [{ key: 'ndx', last, ts: stamp, change: 100, changePct: 0.5, source: 'NQ futures' }] });

test('Harmony domestic premarket survives save/restore with Yahoo unavailable and warns on missing extended prints', async () => {
  const { sinaTsla, tencentTsla, now } = require('./fixtures/extended-stock-feeds.cjs');
  let state = market.addStockToState('', 'TSLA');
  const requests = [];
  const snapshot = await market.loadStocks(state, async url => {
    requests.push(url);
    if (url.includes('qt.gtimg.cn')) return tencentTsla;
    if (url.includes('hq.sinajs.cn')) return sinaTsla;
    assert.fail('Harmony domestic quotes must not depend on Yahoo or a VPN');
  }, now);
  assert.equal(requests.length, 2);
  state = market.restoreStockState(market.mergeStockState(state, snapshot));
  const [row] = JSON.parse(market.stockRowsJson(state, now));
  assert.equal(row.price, '376.83'); assert.equal(row.quoteSession, '盘前报价');
  assert.equal(row.sourceTime, '2026-12-07 21:04:00 UTC+8');
  const outage = JSON.stringify({ ok: true, quotes: JSON.parse(snapshot).quotes.map(quote => ({ ...quote, last: 410.65, ts: Date.parse('2026-12-04T21:00:01Z'), quoteSession: 'regular' })), errors: ['TSLA 暂未取得盘前报价'] });
  assert.match(market.missingStocks(state, outage), /暂未取得盘前报价/);
  const retained = market.restoreStockState(market.mergeStockState(state, outage));
  assert.equal(JSON.parse(market.stockRowsJson(retained, now))[0].quoteSession, '盘前报价');
  assert.equal(JSON.parse(retained).quotes['US:TSLA'].ts, Date.parse('2026-12-07T13:04Z'));
});

test('Harmony separates current scheduled phase from the cached regular-session quote', () => {
  let state = market.addStockToState('', 'NVDA');
  const ts = Date.parse('2026-12-04T16:00:00-05:00');
  state = market.mergeStockState(state, JSON.stringify({ ok: true, quotes: [{ key: 'US:NVDA', symbol: 'NVDA', market: 'US', currency: 'USD', name: 'NVIDIA', last: 150, ts, source: 'Yahoo NMS · 常规交易时段' }] }));
  const night = JSON.parse(market.stockRowsJson(state, Date.parse('2026-12-06T21:30:00-05:00')))[0];
  const regular = JSON.parse(market.stockRowsJson(state, Date.parse('2026-12-07T10:00:00-05:00')))[0];
  assert.equal(night.session, '夜盘 · 时段参考');
  assert.equal(regular.session, '盘中 · 时段参考');
  assert.equal(night.quoteSession, '常规时段报价');
  assert.equal(night.price, regular.price);
  assert.equal(night.sourceTime, regular.sourceTime);
  assert.equal(night.stale, true);
});

test('Harmony sorting and a pending refresh commit against the latest saved state in either completion order', async () => {
  for (const refreshFirst of [true, false]) {
    const writer = new market.SavedMarketState(initial());
    const original = JSON.parse(initial()).order;
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const persisted = [];
    const refresh = state => market.mergeIndexState(state, snapshot());
    const sort = state => market.moveIndexInState(state, original[0], original[1]);
    const first = writer.update(refreshFirst ? refresh : sort, async next => { await gate; persisted.push(JSON.parse(next)); });
    const second = writer.update(refreshFirst ? sort : refresh, async next => { persisted.push(JSON.parse(next)); });
    await Promise.resolve();
    assert.equal(writer.read(), initial()); assert.equal(persisted.length, 0);
    release(); await Promise.all([first, second]);
    assert.equal(persisted.length, 2);
    const final = JSON.parse(writer.read());
    assert.deepEqual(final.order.slice(0, 2), [original[1], original[0]]);
    assert.equal(final.quotes.ndx.last, 20000); assert.equal(final.quotes.ndx.ts, feeds.chinaTs);
    assert.deepEqual(persisted[1], final);
  }
});

test('a failed Harmony sort leaves committed state intact and does not block the next refresh or sort', async () => {
  const saved = market.mergeIndexState(initial(), snapshot());
  const writer = new market.SavedMarketState(saved), original = JSON.parse(saved).order;
  const failed = writer.update(state => market.moveIndexInState(state, 'vix', 'cnnfg'), async (_next, previous) => {
    assert.equal(previous, saved); throw new Error('disk failure');
  });
  const next = writer.update(state => market.mergeIndexState(state, snapshot(1, feeds.chinaTs - 60000)), async (_value, previous) => {
    assert.equal(previous, saved);
  });
  await assert.rejects(failed, /disk failure/); await next;
  assert.deepEqual(JSON.parse(writer.read()).order, original);
  assert.equal(JSON.parse(writer.read()).quotes.ndx.ts, feeds.chinaTs);
  await writer.update(state => market.moveIndexInState(state, 'vix', 'cnnfg'), async () => {});
  assert.deepEqual(JSON.parse(writer.read()).order.slice(0, 2), ['cnnfg', 'vix']);
});

test('stock refresh, sorting and another queued move retain every change without transferring quote identities', async () => {
  let state = market.addStockToState(market.addStockToState(market.restoreStockState(''), 'AAPL'), '0700.HK');
  const quotes = await market.loadStocks(state, async url => {
    if (url.includes('qt.gtimg.cn')) return tencentStock('AAPL') + tencentStock('0700.HK');
    throw new Error('network unavailable');
  });
  const writer = new market.SavedMarketState(state);
  await Promise.all([
    writer.update(saved => market.mergeStockState(saved, quotes), async () => {}),
    writer.update(saved => market.moveStockInState(saved, '0700.HK', 'AAPL'), async () => {}),
    writer.update(saved => market.addStockToState(saved, 'MSFT'), async () => {}),
  ]);
  const result = JSON.parse(writer.read());
  assert.deepEqual(result.symbols, ['0700.HK', 'AAPL', 'MSFT']);
  assert.equal(result.quotes['HK:0700.HK'].currency, 'HKD');
  assert.equal(result.quotes['US:AAPL'].currency, 'USD');
  assert.equal(result.quotes['US:MSFT'], undefined);
});

test('Harmony index order migrates old preferences and survives restart, toggles and refresh without changing source times', () => {
  const legacy = JSON.parse(market.mergeIndexState(initial(), snapshot()));
  delete legacy.order;
  let state = market.restoreIndexState(JSON.stringify(legacy));
  const original = JSON.parse(market.indexRowsJson(state)).map(row => row.key);
  assert.deepEqual(original, legacy.enabled);
  state = market.moveIndexInState(state, original[0], original[original.length - 1]);
  const expected = [...original.slice(1), original[0]];
  assert.deepEqual(JSON.parse(market.indexRowsJson(market.restoreIndexState(state))).map(row => row.key), expected);
  assert.deepEqual(JSON.parse(state).quotes, legacy.quotes);
  state = market.mergeIndexState(state, snapshot(1, feeds.chinaTs - 60000));
  assert.deepEqual(JSON.parse(state).order, expected);
  assert.equal(JSON.parse(state).quotes.ndx.ts, feeds.chinaTs);
  state = market.toggleIndex(state, original[0]);
  assert.deepEqual(JSON.parse(state).order, original.slice(1));
  state = market.toggleIndex(state, original[0]);
  assert.deepEqual(JSON.parse(state).order, expected);
  state = market.moveIndexInState(state, original[0], original[1]);
  assert.deepEqual(JSON.parse(state).order, original);
  assert.equal(market.moveIndexInState(state, 'missing', original[0]), state);
  const corruptOrder = JSON.parse(state); corruptOrder.order = ['gold', 'gold', 'invalid'];
  const repaired = JSON.parse(market.restoreIndexState(JSON.stringify(corruptOrder)));
  assert.equal(new Set(repaired.order).size, legacy.enabled.length);
  assert.equal(repaired.order[0], 'gold');
});

test('Harmony stock reordering keeps US/HK identities, currency and source dates and empty lists stay empty', async () => {
  let state = market.addStockToState(market.addStockToState(market.restoreStockState(''), 'AAPL'), '0700.HK');
  const quotes = await market.loadStocks(state, async url => {
    if (url.includes('qt.gtimg.cn')) return tencentStock('AAPL') + tencentStock('0700.HK');
    throw new Error('network unavailable');
  });
  state = market.mergeStockState(state, quotes);
  const before = JSON.parse(state);
  state = market.moveStockInState(state, '0700.HK', 'AAPL');
  const restored = market.restoreStockState(state), rows = JSON.parse(market.stockRowsJson(restored));
  assert.deepEqual(rows.map(row => row.symbol), ['0700.HK', 'AAPL']);
  assert.equal(rows[0].unit, 'HKD'); assert.equal(rows[1].unit, 'USD');
  assert.deepEqual(JSON.parse(restored).quotes, before.quotes);
  assert.deepEqual(JSON.parse(market.mergeStockState(state, quotes)).symbols, ['0700.HK', 'AAPL']);
  assert.equal(market.moveStockInState(state, 'missing', 'AAPL'), state);
  const empty = market.restoreStockState('');
  assert.equal(market.moveStockInState(empty, 'AAPL', '0700.HK'), empty);
  let emptyIndex = initial();
  for (const key of JSON.parse(emptyIndex).enabled) emptyIndex = market.toggleIndex(emptyIndex, key);
  assert.deepEqual(JSON.parse(market.moveIndexInState(emptyIndex, 'vix', 'gold')).order, []);
});

test('Harmony manually added stocks outside the recommendations load and restore with Yahoo blocked', async () => {
  const { spcx } = require('./fixtures/stock-feeds.cjs');
  const state = market.addStockToState(market.restoreStockState(''), 'spcx'), requests = [];
  const snapshot = await market.loadStocks(state, async url => {
    requests.push(url);
    if (url === 'https://qt.gtimg.cn/q=usSPCX') return spcx;
    throw Error('Yahoo blocked');
  });
  assert.equal(requests[0], 'https://qt.gtimg.cn/q=usSPCX');
  const saved = market.restoreStockState(market.mergeStockState(state, snapshot));
  const [row] = JSON.parse(market.stockRowsJson(saved));
  assert.equal(row.symbol, 'SPCX'); assert.equal(row.name, 'SpaceX'); assert.equal(row.price, '137.50'); assert.equal(row.unit, 'USD');
  assert.equal(JSON.parse(saved).quotes['US:SPCX'].ts, Date.parse('2026-12-01T21:00:01Z'));
});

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

test('Harmony warns when every Bitcoin source is still old without treating closed-market or daily quotes as failed', () => {
  const document = stamp => JSON.stringify({ ok: true, quotes: [{ key: 'btc', last: 44000, ts: stamp, source: 'Bitcoin source' }] });
  const old = document(Date.now() - 86400000), fresh = document(Date.now() - 1000);
  assert.match(market.missingIndices(initial(), old), /比特币备用源仍未提供新报价/);
  assert.doesNotMatch(market.missingIndices(initial(), fresh), /备用源仍未提供/);
  const disabled = market.toggleIndex(initial(), 'btc');
  assert.doesNotMatch(market.missingIndices(disabled, old), /备用源仍未提供/);
  assert.doesNotMatch(market.missingIndices(initial(), snapshot()), /备用源仍未提供/);
});

test('Harmony public request guard rejects credential URLs, local hosts and unrelated CDN paths', () => {
  for (const url of ['http://qt.gtimg.cn/q=x', 'https://127.0.0.1/', 'https://user:pass@qt.gtimg.cn/q=x', 'https://qt.gtimg.cn:443/q=x', 'https://qt.gtimg.cn@evil.example/', 'https://cdn.jsdelivr.net/npm/unrelated/index.js', 'https://latest.currency-api.pages.dev/v1/currencies/usd.min.json']) {
    assert.throws(() => market.assertPublicMarketUrl(url), /Unsupported/);
  }
  market.assertPublicMarketUrl('https://qt.gtimg.cn/q=x');
  assert.doesNotMatch(compiled, /CPG_READ_KEY|CPG_INDEX_URL|process\.env|node:http|react-native/);
});

test('Harmony uses two panes only for a sufficiently wide landscape app window', () => {
  for (const [width, height] of [[1280, 800], [840, 600], [1024, 768]]) assert.equal(market.useDualPane(width, height), true);
  for (const [width, height] of [[800, 1280], [839, 600], [600, 800], [900, 900], [1280, 0], [NaN, 800]]) assert.equal(market.useDualPane(width, height), false);
});

test('Harmony stock selections normalize symbols, enforce limits and restore an empty list', () => {
  let saved = market.restoreStockState('');
  assert.deepEqual(JSON.parse(market.stockRowsJson(saved)), []);
  saved = market.addStockToState(saved, 'aapl');
  saved = market.addStockToState(saved, '700');
  assert.deepEqual(JSON.parse(saved).symbols, ['AAPL', '0700.HK']);
  assert.throws(() => market.addStockToState(saved, 'AAPL'), /已在自选/);
  assert.throws(() => market.addStockToState(saved, 'bad/stock'));
  const choices = JSON.parse(market.stockChoicesJson(saved));
  assert.deepEqual(choices.map(item => item.symbol), ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'AMZN', 'GOOGL', 'META']);
  assert.equal(choices.find(item => item.symbol === 'AAPL').enabled, true);
  for (const item of choices.filter(item => !item.enabled)) saved = market.addStockToState(saved, item.symbol);
  for (let i = 0; JSON.parse(saved).symbols.length < market.stockLimit(); i++) saved = market.addStockToState(saved, `STK${i}`);
  assert.equal(JSON.parse(saved).symbols.length, market.stockLimit());
  assert.throws(() => market.addStockToState(saved, 'PLTR'), /最多关注/);
  for (const symbol of JSON.parse(saved).symbols) saved = market.removeStockFromState(saved, symbol);
  assert.deepEqual(JSON.parse(market.stockRowsJson(market.restoreStockState(saved))), []);
  assert.throws(() => market.restoreStockState('{broken'));
  assert.throws(() => market.restoreStockState('{"version":1,"source":"other","symbols":[],"quotes":{}}'));
});

test('Harmony stock transport preserves US/HK identities, currency, partial results and source timestamps', async () => {
  let saved = market.addStockToState(market.addStockToState(market.restoreStockState(''), 'AAPL'), '0700.HK');
  const both = await market.loadStocks(saved, async url => {
    assert.match(url, /^https:\/\//);
    if (url.includes('qt.gtimg.cn')) return tencentStock('AAPL') + tencentStock('0700.HK');
    throw new Error('network unavailable');
  });
  saved = market.mergeStockState(saved, both);
  const rows = JSON.parse(market.stockRowsJson(saved, Date.parse('2026-11-27T00:00Z')));
  assert.equal(rows[0].unit, 'USD');
  assert.equal(rows[0].price, '355.58');
  assert.equal(rows[0].sourceTime, '2026-11-26 05:00:02 UTC+8');
  assert.equal(rows[0].stale, true);
  assert.equal(rows[1].unit, 'HKD');
  assert.equal(rows[1].price, '341.000');
  assert.equal(rows[1].sourceTime, '2026-11-26 16:08:11 UTC+8');
  const partial = await market.loadStocks(saved, async url => {
    if (url.includes('qt.gtimg.cn')) return tencentStock('AAPL', { 3: '1', 30: '2026-11-24 16:00:02' });
    throw new Error('network unavailable');
  });
  assert.match(market.missingStocks(saved, partial), /0700.HK/);
  const merged = market.mergeStockState(saved, partial);
  assert.deepEqual(JSON.parse(merged).quotes, JSON.parse(saved).quotes);
  assert.throws(() => market.mergeStockState(saved, both.replace('"demo":false', '"demo":true')));
  const wrongCurrency = JSON.parse(both);
  wrongCurrency.quotes = wrongCurrency.quotes.slice(0, 1).map(row => ({ ...row, currency: 'HKD' }));
  assert.throws(() => market.mergeStockState(saved, JSON.stringify(wrongCurrency)), /真实个股/);
  await assert.rejects(market.loadStocks(saved, async () => { throw new Error('offline'); }), /保留原时间/);
  assert.deepEqual(JSON.parse(market.restoreStockState(saved)).quotes, JSON.parse(saved).quotes);
  const removed = market.removeStockFromState(saved, 'AAPL');
  assert.equal(JSON.parse(removed).quotes['US:AAPL'], undefined);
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
      if (name === '@kit.PerformanceAnalysisKit') return { hilog: { info() {}, warn() {} } };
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
