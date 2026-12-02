const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

function pageHarness(section = 'indices', storage = new Map(), suppliedPayload) {
  const file = path.resolve(__dirname, `../apps/wechat/miniprogram/pages/${section}/index.js`);
  let definition;
  const payload = suppliedPayload || { ok: true, everySec: 60, demo: true, quotes: section === 'indices' ? [{ key: 'vix', last: 18.5, pct: 2, ts: Date.now(), source: 'demo' }]
    : [{ key: 'US:AAPL', symbol: 'AAPL', market: 'US', currency: 'USD', name: 'Apple', last: 200, changePct: 1, ts: Date.now(), source: 'demo' }] };
  const wx = {
    getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value), removeStorageSync: key => storage.delete(key),
    pageScrollTo() {},
    stopPullDownRefresh() {}, request(options) {
      queueMicrotask(() => options.success({ statusCode: 200, data: payload }));
      return { abort() {} };
    },
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { Page: page => { definition = page; }, wx, require: createRequire(file), setInterval, clearInterval, setTimeout });
  const page = { ...definition, data: { ...definition.data }, setData(update) { Object.assign(this.data, update); } };
  return { page, storage };
}
test('mini program executes shared contract, refreshes, remembers selection, stops in background', async () => {
  const { page, storage } = pageHarness();
  page.onLoad(); assert.equal(page.data.rows.length, 8);
  page.visible = true; await page.refresh();
  assert.equal(page.data.demo, true); assert.equal(page.data.rows[0].priceText, '18.50');
  page.toggleIndex({ currentTarget: { dataset: { key: 'vix' } } });
  assert.equal(page.data.selected, 7); assert.equal(storage.size, 2);
  page.onHide(); assert.equal(page.visible, false);
});

test('WeChat excludes virtual currencies from restored preferences, cache, incoming quotes and editor choices', async () => {
  const shared = require('../packages/core/dist');
  const hidden = ['btc', 'btcfg', 'usdtrmb', 'usdcrmb'];
  const ts = Date.now() - 600000;
  const payload = { ok: true, everySec: 60, demo: false, quotes: shared.INDEX_CATALOG.map(def => ({ key: def.key, last: 20, changePct: 1, ts, source: 'fixture' })) };
  const prefsKey = 'market-monitor:preferences:v1', cacheKey = 'market-monitor:snapshot:v1';
  const storage = new Map([
    [prefsKey, { url: 'http://127.0.0.1:8787', enabled: shared.INDEX_CATALOG.map(def => def.key), watchlist: shared.INDEX_CATALOG.map(def => ({ key: def.key, alias: def.key === 'vix' ? '我的恐慌' : '' })) }],
    [cacheKey, payload],
  ]);
  const { page } = pageHarness('indices', storage, payload);
  page.onLoad();
  assert.equal(page.data.total, 14); assert.equal(page.data.selected, 14);
  assert.equal(page.data.rows[0].name, '我的恐慌');
  const assertFiltered = () => {
    for (const key of hidden) {
      assert.equal(page.data.rows.some(row => row.key === key), false);
      assert.equal(page.quotes[key], undefined);
      assert.equal(storage.get(prefsKey).watchlist.some(item => item.key === key), false);
      assert.equal(storage.get(prefsKey).enabled.includes(key), false);
      assert.equal(storage.get(cacheKey).quotes.some(quote => quote.key === key), false);
    }
    assert.ok(storage.get(cacheKey).quotes.every(quote => quote.ts === ts));
  };
  assertFiltered();
  page.visible = true; await page.refresh(); assertFiltered();
  page.toggleIndex({ currentTarget: { dataset: { key: 'btc' } } });
  assert.equal(page.data.selected, 14);
  for (const item of [...page.watchlist]) page.deleteTarget({ currentTarget: { dataset: { key: item.key } } });
  page.openIndexEditor({ currentTarget: { dataset: {} } });
  assert.equal(page.data.choices.length, 14);
  assert.ok(page.data.choices.every(choice => !hidden.includes(choice.key)));
  page.chooseTarget({ currentTarget: { dataset: { key: 'btc' } } }); page.saveTarget();
  assert.match(page.data.manageError, /微信支持的行情目录/); assert.equal(page.data.total, 0);
  const restored = pageHarness('indices', storage).page; restored.onLoad();
  assert.equal(restored.data.total, 0);
  const hiddenPayload = { ...payload, quotes: payload.quotes.filter(quote => hidden.includes(quote.key)) };
  const hiddenStorage = new Map([
    [prefsKey, { url: 'http://127.0.0.1:8787', enabled: hidden, watchlist: hidden }],
    [cacheKey, hiddenPayload],
  ]);
  const hiddenOnly = pageHarness('indices', hiddenStorage, hiddenPayload).page;
  hiddenOnly.onLoad(); hiddenOnly.visible = true; await hiddenOnly.refresh();
  assert.equal(hiddenOnly.data.total, 0); assert.equal(hiddenOnly.data.rows.length, 0);
  assert.equal(Object.keys(hiddenOnly.quotes).length, 0); assert.equal(hiddenStorage.get(cacheKey).quotes.length, 0);
  assert.match(hiddenOnly.data.error, /未返回有效报价/);
  hiddenOnly.onHide();
  // The full core used by Android/browser/VS Code still contains all eighteen instruments.
  assert.equal(shared.INDEX_CATALOG.length, 18);
  assert.ok(hidden.every(key => shared.normalizeIndexWatchlist(undefined).some(item => item.key === key)));
  page.onHide();
});

test('mini program index management edits names, replaces instruments, deletes all and re-adds from the catalog', () => {
  const { page, storage } = pageHarness(); page.onLoad();
  page.openIndexEditor({ currentTarget: { dataset: { key: 'vix' } } });
  page.inputAlias({ detail: { value: '我的恐慌' } }); page.saveTarget();
  assert.equal(page.data.rows[0].name, '我的恐慌'); assert.equal(page.data.rows[0].canonicalName, '恐慌指数 VIX');
  page.deleteTarget({ currentTarget: { dataset: { key: 'gold' } } });
  page.openIndexEditor({ currentTarget: { dataset: { key: 'vix' } } });
  page.chooseTarget({ currentTarget: { dataset: { key: 'gold' } } });
  page.inputAlias({ detail: { value: '我的黄金' } }); page.saveTarget();
  assert.equal(page.data.rows[0].key, 'gold'); assert.equal(page.data.rows[0].valueUnit, 'USD'); assert.equal(page.data.rows[0].priceText, '—');
  for (const item of [...page.watchlist]) page.deleteTarget({ currentTarget: { dataset: { key: item.key } } });
  const restored = pageHarness('indices', storage).page; restored.onLoad();
  assert.equal(restored.data.rows.length, 0); assert.equal(restored.data.total, 0);
  restored.openIndexEditor({ currentTarget: { dataset: {} } });
  restored.chooseTarget({ currentTarget: { dataset: { key: 'ndx' } } }); restored.saveTarget();
  assert.equal(restored.data.rows[0].kind, 'future'); assert.equal(restored.data.selected, 1);
});

test('WeChat recommends only the Magnificent Seven and restores manually added HK stocks with HKD quotes', async () => {
  const indices = pageHarness().page; indices.onLoad();
  assert.equal(indices.data.total, 8);
  indices.openIndexEditor({ currentTarget: { dataset: {} } });
  assert.equal(indices.data.choices.length, 6);
  assert.ok(indices.data.choices.some(item => item.key === 'hstech'));
  indices.chooseTarget({ currentTarget: { dataset: { key: 'hstech' } } }); indices.saveTarget();
  assert.equal(indices.data.total, 9); assert.equal(indices.data.selected, 9);
  assert.equal(indices.data.rows.find(item => item.key === 'hstech').valueUnit, '点');
  const ts = Date.now() - 600000;
  const payload = { ok: true, quotes: [{ key: 'HK:0700.HK', symbol: '0700.HK', market: 'HK', currency: 'HKD', name: '腾讯控股', last: 400, ts, source: 'fixture' }] };
  const { page, storage } = pageHarness('stocks', new Map(), payload); page.onLoad(); page.visible = true;
  page.togglePresets();
  assert.deepEqual(Array.from(page.data.presets, item => item.symbol), ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'AMZN', 'GOOGL', 'META']);
  assert.ok(page.data.presets.every(item => item.market === 'US' && item.currency === 'USD'));
  page.inputSymbol({ detail: { value: '0700.HK' } }); page.addStock({ currentTarget: { dataset: {} } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.rows[0].priceText, '400.000'); assert.equal(page.data.rows[0].currency, 'HKD');
  assert.equal(page.data.presets.some(item => item.symbol === '0700.HK'), false);
  page.inputSymbol({ detail: { value: '00700' } }); page.addStock({ currentTarget: { dataset: {} } });
  assert.match(page.data.error, /已在自选/);
  const restored = pageHarness('stocks', storage).page; restored.onLoad();
  assert.equal(restored.symbols[0], '0700.HK'); assert.equal(restored.quotes['HK:0700.HK'].ts, ts);
  assert.equal(restored.data.rows[0].market, 'HK');
  page.onHide();
});

test('mini program stock edits persist aliases and ignore a late response for the previous symbol', async () => {
  const { page, storage } = pageHarness('stocks'); page.onLoad(); page.visible = true;
  page.inputSymbol({ detail: { value: 'AAPL' } }); page.addStock({ currentTarget: { dataset: {} } });
  page.editStock({ currentTarget: { dataset: { symbol: 'AAPL' } } });
  page.inputSymbol({ detail: { value: 'MSFT' } }); page.inputAlias({ detail: { value: '微软' } });
  page.addStock({ currentTarget: { dataset: {} } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.rows.length, 1); assert.equal(page.data.rows[0].symbol, 'MSFT');
  assert.equal(page.data.rows[0].name, '微软'); assert.equal(page.data.rows[0].priceText, '—'); assert.equal(page.quotes['US:AAPL'], undefined);
  const restored = pageHarness('stocks', storage).page; restored.onLoad();
  assert.equal(restored.data.rows[0].name, '微软');
  restored.editStock({ currentTarget: { dataset: { symbol: 'MSFT' } } });
  restored.inputSymbol({ detail: { value: 'NVDA' } }); restored.cancelEdit();
  assert.equal(restored.symbols[0], 'MSFT');
  restored.removeStock({ currentTarget: { dataset: { symbol: 'MSFT' } } });
  assert.equal(Object.keys(storage.get('market-monitor:stocks:aliases:v1')).length, 0);
  page.onHide();
});

test('mini program US watchlist adds, deduplicates, persists, removes and preserves empty selection', async () => {
  const { page, storage } = pageHarness('stocks');
  page.onLoad(); page.visible = true;
  assert.equal(page.data.count, 0);
  page.inputSymbol({ detail: { value: 'aapl' } });
  page.addStock({ currentTarget: { dataset: {} } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.rows[0].symbol, 'AAPL'); assert.equal(page.data.rows[0].priceText, '200.00');
  assert.equal(page.data.demo, true); assert.equal(page.data.count, 1);
  page.addStock({ currentTarget: { dataset: { symbol: 'aapl' } } });
  assert.match(page.data.error, /已在自选/);
  page.removeStock({ currentTarget: { dataset: { symbol: 'AAPL' } } });
  assert.equal(page.data.count, 0); assert.equal(page.data.rows.length, 0);
  assert.equal(storage.get('market-monitor:stocks:watchlist:v1').length, 0);
  page.onHide(); assert.equal(page.visible, false);
});
