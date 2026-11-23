const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

function pageHarness(section = 'indices') {
  const file = path.resolve(__dirname, `../apps/wechat/miniprogram/pages/${section}/index.js`);
  const storage = new Map(); let definition;
  const payload = { ok: true, everySec: 60, demo: true, quotes: section === 'indices' ? [{ key: 'vix', last: 18.5, pct: 2, ts: Date.now(), source: 'demo' }]
    : [{ key: 'US:AAPL', symbol: 'AAPL', market: 'US', currency: 'USD', name: 'Apple', last: 200, changePct: 1, ts: Date.now(), source: 'demo' }] };
  const wx = {
    getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value), removeStorageSync: key => storage.delete(key),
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
  page.onLoad(); assert.equal(page.data.rows.length, 12);
  page.visible = true; await page.refresh();
  assert.equal(page.data.demo, true); assert.equal(page.data.rows[0].priceText, '18.50');
  page.toggleIndex({ currentTarget: { dataset: { key: 'vix' } } });
  assert.equal(page.data.selected, 11); assert.equal(storage.size, 2);
  page.onHide(); assert.equal(page.visible, false);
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
