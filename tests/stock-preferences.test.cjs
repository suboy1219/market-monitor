const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const esbuild = require('esbuild');
const compiled = esbuild.buildSync({ entryPoints: ['apps/android/src/stockPreferences.ts'], bundle: true, platform: 'node', format: 'cjs', write: false }).outputFiles[0].text;
const moduleForTest = { exports: {} };
vm.runInNewContext(compiled, { module: moduleForTest, exports: moduleForTest.exports });
const { readStockPreferences, writeStockPreferences, STOCK_PREFERENCES_KEY } = moduleForTest.exports;

function store(entries = []) {
  const data = new Map(entries), writes = [];
  return { data, writes, multiGet: async keys => keys.map(key => [key, data.get(key) ?? null]),
    setItem: async (key, value) => { writes.push(key); data.set(key, value); } };
}

test('legacy stock list survives corrupt aliases and restoration never writes defaults', async () => {
  const storage = store([['market-monitor:stocks:watchlist:v1', '["AAPL","700"]'], ['market-monitor:stocks:aliases:v1', '{broken']]);
  const result = await readStockPreferences(storage);
  assert.deepEqual(Array.from(result.symbols), ['AAPL', '0700.HK']);
  assert.equal(Object.keys(result.aliases).length, 0); assert.equal(storage.writes.length, 0);
});

test('stock symbols and aliases are committed in one document and an explicit empty list stays empty', async () => {
  const storage = store();
  await writeStockPreferences(storage, { symbols: ['AAPL', '700'], aliases: { AAPL: '苹果', BAD: 'unknown' } });
  assert.deepEqual(storage.writes, [STOCK_PREFERENCES_KEY]);
  const saved = JSON.parse(storage.data.get(STOCK_PREFERENCES_KEY));
  assert.deepEqual(saved.symbols, ['AAPL', '0700.HK']); assert.deepEqual(saved.aliases, { AAPL: '苹果' });
  await writeStockPreferences(storage, { symbols: [], aliases: {} });
  assert.equal((await readStockPreferences(storage)).symbols.length, 0);
});

test('corrupt or unavailable preference reads never overwrite existing storage with empty state', async () => {
  const storage = store([[STOCK_PREFERENCES_KEY, '{broken']]);
  await assert.rejects(readStockPreferences(storage));
  assert.equal(storage.data.get(STOCK_PREFERENCES_KEY), '{broken'); assert.equal(storage.writes.length, 0);
  storage.multiGet = async () => { throw new Error('storage unavailable'); };
  await assert.rejects(readStockPreferences(storage), /storage unavailable/);
  assert.equal(storage.writes.length, 0);
});
