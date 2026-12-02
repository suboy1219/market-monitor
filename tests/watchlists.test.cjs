const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../packages/core/dist');

test('moving watch items preserves identity, aliases and quote source times in both directions', () => {
  const list = [{ key: 'vix', alias: '恐慌' }, { key: 'gold', alias: '' }, { key: 'dxy', alias: '美元' }];
  const reordered = core.moveWatchItem(list, 'vix', 'dxy', item => item.key);
  assert.deepEqual(reordered.map(item => item.key), ['gold', 'dxy', 'vix']);
  assert.equal(reordered[2], list[0]);
  assert.deepEqual(list.map(item => item.key), ['vix', 'gold', 'dxy']);
  assert.deepEqual(core.moveWatchItem(reordered, 'vix', 'gold', item => item.key), list);
  for (const [from, to] of [['missing', 'gold'], ['vix', 'missing'], ['vix', 'vix']]) {
    assert.deepEqual(core.moveWatchItem(list, from, to, item => item.key), list);
  }
  assert.deepEqual(core.moveWatchItem([], 'vix', 'gold', item => item.key), []);
  const quotes = { vix: { key: 'vix', last: 18.5, ts: 1234, source: 'fixture' } };
  const rows = core.buildManagedIndexRows(quotes, ['vix', 'gold', 'dxy'], reordered);
  assert.equal(rows[2].name, '恐慌'); assert.equal(rows[2].priceText, '18.50'); assert.equal(quotes.vix.ts, 1234);
  assert.deepEqual(core.moveWatchItem(['AAPL', '0700.HK', 'MSFT'], 'MSFT', 'AAPL', symbol => symbol), ['MSFT', 'AAPL', '0700.HK']);
});

test('index list migration preserves defaults while an explicitly empty list survives reload', () => {
  assert.equal(core.normalizeIndexWatchlist(undefined).length, 12);
  assert.deepEqual(core.normalizeIndexWatchlist(JSON.parse(JSON.stringify([]))), []);
  assert.deepEqual(core.normalizeIndexWatchlist([{ key: 'vix', alias: ' 我的恐慌 ' }, 'vix', { key: 'unsupported', alias: '无效' }]), [{ key: 'vix', alias: '我的恐慌' }]);
  assert.equal(core.INDEX_CATALOG[0].name, '恐慌指数 VIX');
});

test('index edits use canonical instrument identity and units, with no transfer of prices between keys', () => {
  const ts = Date.now() - 600000;
  const quotes = { vix: { key: 'vix', last: 18.5, changePct: 1, ts, source: 'fixture' } };
  const renamed = core.saveIndexTarget([{ key: 'vix', alias: '' }], 'vix', 'vix', '我的恐慌');
  let row = core.buildManagedIndexRows(quotes, ['vix'], renamed)[0];
  assert.equal(row.name, '我的恐慌'); assert.equal(row.canonicalName, '恐慌指数 VIX');
  assert.equal(row.priceText, '18.50'); assert.equal(row.stale, true); assert.equal(quotes.vix.ts, ts);
  const replaced = core.saveIndexTarget(renamed, 'vix', 'gold', '黄金观察');
  row = core.buildManagedIndexRows(quotes, ['gold'], replaced)[0];
  assert.equal(row.key, 'gold'); assert.equal(row.kind, 'future'); assert.equal(row.valueUnit, 'USD');
  assert.equal(row.priceText, '—'); assert.equal(row.canonicalName, '黄金期货');
  assert.throws(() => core.saveIndexTarget(replaced, null, 'gold'), /已在监控/);
  assert.throws(() => core.saveIndexTarget(replaced, 'vix', 'dxy'), /不存在/);
  assert.throws(() => core.saveIndexTarget([], null, '^GSPC'), /行情目录/);
  assert.throws(() => core.saveIndexTarget([], null, 'vix', 'a'.repeat(41)), /最多 40/);
});

test('stock edits preserve list order, reject duplicate codes, clean aliases and clear changed-symbol cache', () => {
  const next = core.saveStockTarget(['AAPL', 'NVDA'], { AAPL: '苹果', NVDA: '英伟达', BAD: '无效' }, 'AAPL', 'brk.b', '伯克希尔');
  assert.deepEqual(next.symbols, ['BRK-B', 'NVDA']);
  assert.deepEqual(next.aliases, { 'BRK-B': '伯克希尔', NVDA: '英伟达' });
  const ts = Date.now() - 600000;
  const quotes = { 'US:AAPL': { key: 'US:AAPL', symbol: 'AAPL', name: 'Apple', currency: 'USD', market: 'US', last: 200, changePct: 1, ts, source: 'fixture' } };
  const merged = core.mergeStockQuotes(quotes, [], next.symbols);
  assert.equal(merged['US:AAPL'], undefined);
  assert.equal(core.buildStockRows(merged, next.symbols, 60, Date.now(), next.aliases)[0].priceText, '—');
  const renamed = core.saveStockTarget(['AAPL'], {}, 'AAPL', 'AAPL', '苹果');
  const row = core.buildStockRows(quotes, renamed.symbols, 60, Date.now(), renamed.aliases)[0];
  assert.equal(row.name, '苹果'); assert.equal(row.canonicalName, 'Apple'); assert.equal(quotes['US:AAPL'].ts, ts);
  assert.throws(() => core.saveStockTarget(['AAPL', 'NVDA'], {}, 'AAPL', 'NVDA'), /已在自选/);
  assert.throws(() => core.saveStockTarget(['AAPL'], {}, 'MSFT', 'NVDA'), /不存在/);
  assert.throws(() => core.saveStockTarget([], {}, null, 'AAPL', '换行\n名称'), /换行/);
  assert.deepEqual(core.saveStockTarget(['AAPL'], { AAPL: '苹果' }, 'AAPL', 'AAPL', '').aliases, {});
  const full = Array.from({ length: 20 }, (_, i) => `STK${i}`);
  assert.equal(core.saveStockTarget(full, {}, 'STK0', 'AAPL').symbols.length, 20);
  assert.deepEqual(core.normalizeStockAliases({ AAPL: '保留', MSFT: '已删除' }, ['AAPL']), { AAPL: '保留' });
});
