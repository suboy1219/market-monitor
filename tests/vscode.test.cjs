const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('VS Code extension runs bundled core without workspace dependency and disposes polling', async () => {
  const commands = new Map(), state = new Map(), bars = [], subscriptions = [], trees = new Map();
  let provider, cleared = false;
  const configCallbacks = [];
  const picks = [], inputs = [];
  const configuration = { apiUrl: 'http://127.0.0.1:8787', statusBarItems: 3 };
  const vscode = {
    EventEmitter: class { event = () => {}; fire() {} dispose() {} },
    TreeItem: class { constructor(label) { this.label = label; } },
    ThemeIcon: class {}, ThemeColor: class {}, StatusBarAlignment: { Left: 1 }, ConfigurationTarget: { Global: 1 },
    window: {
      registerTreeDataProvider(id, value) { provider = value; trees.set(id, value); return { dispose() {} }; },
      createStatusBarItem() { const item = { show() {}, dispose() { this.disposed = true; } }; bars.push(item); return item; },
      async showQuickPick(items, options) {
        if (options.title === '添加股票：美股七姐妹或手动输入') {
          const expected = ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'AMZN', 'GOOGL', 'META'].filter(symbol => !(state.get('stocks.watchlist') || []).includes(symbol));
          assert.deepEqual(Array.from(items, item => item.symbol).filter(Boolean), expected);
        }
        if (picks.length) {
          const selection = picks.shift();
          return options.canPickMany ? items.filter(row => selection.includes(row.key || row.symbol)) : items.find(row => (row.key || row.symbol) === selection);
        }
        return options.canPickMany ? items.filter(row => row.key === 'vix' || row.symbol === 'AAPL') : items.find(row => row.key === 'vix' || row.symbol === 'AAPL');
      },
      async showInputBox() { return inputs.length ? inputs.shift() : 'aapl'; },
    },
    commands: { registerCommand(id, callback) { commands.set(id, callback); return { dispose() {} }; } },
    workspace: {
      getConfiguration() { return { get: (key, fallback) => configuration[key] ?? fallback }; },
      onDidChangeConfiguration(callback) { configCallbacks.push(callback); return { dispose() {} }; },
    },
  };
  let lastRequest;
  const context = {
    module: { exports: {} }, exports: {}, require(name) { assert.equal(name, 'vscode'); return vscode; },
    fetch: async url => { lastRequest = url; return { ok: true, json: async () => ({ ok: true, demo: true, quotes: url.includes('/v1/stocks?')
      ? new URL(url).searchParams.get('symbols').split(',').map(symbol => ({ key: `${symbol.endsWith('.HK') ? 'HK' : 'US'}:${symbol}`, symbol, name: symbol === 'AAPL' ? 'Apple' : symbol === 'MSFT' ? 'Microsoft' : '腾讯控股', market: symbol.endsWith('.HK') ? 'HK' : 'US', currency: symbol.endsWith('.HK') ? 'HKD' : 'USD', last: symbol === 'MSFT' ? 300 : 200, changePct: 1, ts: Date.now(), source: 'fixture' }))
      : [{ key: 'vix', last: 18.5, pct: 1, ts: Date.now(), source: 'fixture' }] }) }; },
    AbortController, setTimeout, clearTimeout, setInterval: () => 1, clearInterval: () => { cleared = true; },
  };
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../apps/vscode/dist/extension.js'), 'utf8'), context);
  context.module.exports.activate({ subscriptions, globalState: { get: key => state.get(key), async update(key, value) { state.set(key, value); } } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(lastRequest, 'http://127.0.0.1:8787/v1/indices');
  assert.equal(provider.demo, true); assert.equal(provider.rows[0].priceText, '18.50');
  assert.equal(bars.filter(item => !item.disposed).length, 3);
  assert.match(bars.filter(item => !item.disposed)[0].text, /演示/);
  await commands.get('marketMonitor.select')();
  assert.equal(state.get('enabled').length, 1);
  assert.equal(provider.getChildren().length, 2); // Demo banner and selected VIX.
  configuration.apiUrl = 'http://localhost:8788';
  for (const callback of configCallbacks) callback({ affectsConfiguration: () => true });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(lastRequest, 'http://localhost:8788/v1/indices');
  assert.equal(trees.get('marketMonitor.stocks').getChildren()[0].label, '添加股票自选');
  await commands.get('marketMonitor.stocks.add')();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.get('stocks.watchlist')[0], 'AAPL');
  assert.equal(lastRequest, 'http://localhost:8788/v1/stocks?symbols=AAPL');
  assert.match(trees.get('marketMonitor.stocks').getChildren()[1].label, /AAPL  200.00 USD/);
  assert.equal(state.get('stocks.snapshot').snapshot.quotes[0].currency, 'USD');
  inputs.push('MSFT', '微软');
  await commands.get('marketMonitor.stocks.edit')({ id: 'AAPL' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.get('stocks.watchlist')[0], 'MSFT'); assert.equal(state.get('stocks.aliases').MSFT, '微软');
  assert.match(trees.get('marketMonitor.stocks').getChildren()[1].label, /MSFT  300.00 USD/);
  assert.equal(state.get('stocks.snapshot').snapshot.quotes.length, 1);
  assert.equal(state.get('stocks.snapshot').snapshot.quotes[0].symbol, 'MSFT');
  picks.push(['MSFT']);
  await commands.get('marketMonitor.stocks.remove')();
  assert.equal(state.get('stocks.watchlist').length, 0);
  assert.equal(trees.get('marketMonitor.stocks').getChildren()[0].label, '添加股票自选');
  await commands.get('marketMonitor.indices.remove')({ id: 'gold' });
  picks.push(''); inputs.push('0700.HK'); await commands.get('marketMonitor.stocks.add')();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.get('stocks.watchlist')[0], '0700.HK');
  assert.match(trees.get('marketMonitor.stocks').getChildren()[1].label, /0700\.HK  200\.000 HKD/);
  assert.match(trees.get('marketMonitor.stocks').getChildren()[1].tooltip, /HK · HKD/);
  picks.push(''); inputs.push('brk.b'); await commands.get('marketMonitor.stocks.add')();
  assert.equal(state.get('stocks.watchlist')[1], 'BRK-B');
  picks.push('gold'); inputs.push('我的黄金');
  await commands.get('marketMonitor.indices.edit')({ id: 'vix' });
  const gold = provider.rows.find(row => row.key === 'gold');
  assert.equal(gold.name, '我的黄金'); assert.equal(gold.valueUnit, 'USD'); assert.equal(gold.priceText, '—');
  assert.equal(state.get('enabled')[0], 'gold'); assert.equal(provider.rows.some(row => row.key === 'vix'), false);
  await commands.get('marketMonitor.indices.remove')({ id: 'gold' });
  picks.push('vix'); inputs.push(''); await commands.get('marketMonitor.indices.add')();
  assert.equal(provider.rows.find(row => row.key === 'vix').priceText, '18.50');
  assert.equal(state.get('indices.watchlist').find(row => row.key === 'vix').alias, '');
  for (const subscription of subscriptions) subscription.dispose();
  assert.equal(cleared, true);
  assert.equal(bars.every(item => item.disposed), true);
});
