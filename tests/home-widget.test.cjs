const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const esbuild = require('esbuild');
const core = require('@market-monitor/core');
function load(path, imports) {
  const module = { exports: {} };
  const code = esbuild.transformSync(fs.readFileSync(path, 'utf8'), { loader: 'ts', format: 'cjs' }).code;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => imports[name] ?? require(name) });
  return module.exports;
}
const rows = load('apps/android/src/widgetRows.ts', {});
test('widget rows preserve source timestamps, units, instrument identity and empty quotes', () => {
  const quote = { key: 'ust30', last: 5.251, change: 0.01, changePct: 0.2, ts: 1234567, source: 'fixture' };
  const result = rows.indexWidgetRows({ ust30: quote }, [{ key: 'ust30', alias: '长债收益率' }, { key: 'vix' }]);
  assert.equal(result[0].id, 'index:ust30'); assert.equal(result[0].quote.ts, 1234567);
  assert.equal(result[0].price, '5.251%'); assert.equal(result[0].name, '长债收益率');
  assert.equal(result[1].quote, null);
  const stocks = rows.stockWidgetRows({}, ['0700.HK', 'AAPL'], {});
  assert.equal(stocks[0].unit, 'HKD'); assert.equal(stocks[1].unit, 'USD');
});
test('background refresh retains newer native quotes on network failure without writing application preferences', async () => {
  const quote = { key: 'vix', last: 28.28, change: 1, changePct: 2, ts: Date.now(), source: 'fixture' };
  const data = new Map([['market-monitor:preferences:v1', JSON.stringify({ watchlist: [{ key: 'vix', alias: 'VIX别名' }] })]]);
  const published = new Map();
  const bridge = { getRows: async () => JSON.stringify({ index: [{ quote }], stock: [] }), publish: async (kind, json) => published.set(kind, JSON.parse(json)) };
  const module = load('apps/android/src/homeWidget.native.ts', {
    'react-native': { NativeModules: { MarketHome: bridge } },
    '@react-native-async-storage/async-storage': { getItem: async key => data.get(key) ?? null },
    './config': { MARKET_DATA_SOURCE: 'native:public-https:v1' },
    './marketClient.native': { loadIndexSnapshot: async () => { throw new Error('offline'); }, loadStockSnapshot: async () => { throw new Error('offline'); } },
    './stockPreferences': { readStockPreferences: async () => ({ symbols: [], aliases: {} }) },
    './widgetRows': rows,
  });
  await module.refreshHomeWidget();
  assert.equal(published.get('index')[0].quote.ts, quote.ts);
  assert.equal(published.get('index')[0].name, 'VIX别名');
  assert.equal(published.get('stock').length, 0);
  assert.equal(data.size, 1);
});
