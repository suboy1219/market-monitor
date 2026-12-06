const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const esbuild = require('esbuild');
const { fixture, settle } = require('./helpers/vscode.cjs');
const PREFS = 'market-monitor:preferences:v1', STOCKS = 'market-monitor:stocks:preferences:v2', CACHE = 'market-monitor:snapshot:v1';

test('dashboard checks VS Code releases through the host and opens only project links', async () => {
  const app = fixture({ fetch: async url => ({ ok: true, json: async () => url.includes('api.github.com')
    ? [{ tag_name: 'android-v99.0.0', draft: false, prerelease: false }, { tag_name: 'vscode-v0.2.2', draft: false, prerelease: false }]
    : { ok: true, quotes: [] } }) });
  try {
    const result = await app.rpc('updates.check');
    assert.equal(result.version, '0.2.2');
    await app.rpc('project.open', { url: result.url });
    assert.ok(app.calls.some(call => call[0] === 'openExternal' && call[1].endsWith('/vscode-v0.2.2')));
    await assert.rejects(app.rpc('project.open', { url: 'command:workbench.action.quit' }), /无效/);
    assert.match(app.panels[0].webview.html, /connect-src 'none'/);
  } finally { app.dispose(); }
});

test('bundled extension migrates local selections, opens one protected App panel, persists App settings and disposes polling', async () => {
  const app = fixture({ state: new Map([['indices.watchlist', [{ key: 'vix', alias: '波动率' }, { key: 'gold', alias: '' }]], ['enabled', ['vix']], ['stocks.watchlist', ['AAPL', '0700.HK']], ['stocks.aliases', { AAPL: '苹果' }]]) });
  await settle();
  assert.equal(app.bars.filter(item => !item.disposed).length, 1);
  assert.match(app.bars.at(-1).text, /波动率 20.00/);
  assert.equal(JSON.parse(await app.rpc('storage.get', { key: PREFS })).watchlist.length, 1);
  assert.equal(JSON.parse(await app.rpc('storage.get', { key: STOCKS })).aliases.AAPL, '苹果');
  assert.equal(app.panels.length, 1);
  app.commands.get('marketMonitor.open')(); assert.equal(app.panels.length, 1);
  assert.match(app.panels[0].webview.html, /connect-src 'none'/);
  assert.match(app.panels[0].webview.html, /script-src 'nonce-/);
  assert.match(app.panels[0].webview.html, /dist\/dashboard.js/);
  await app.rpc('storage.set', { key: PREFS, value: JSON.stringify({ watchlist: [{ key: 'vix', alias: 'VIX' }, { key: 'gold', alias: '' }], themeMode: 'dark' }) });
  assert.equal(JSON.parse(app.state.get(`app.${PREFS}`)).themeMode, 'dark');
  await app.rpc('storage.set', { key: STOCKS, value: JSON.stringify({ schemaVersion: 2, symbols: ['0700.HK'], aliases: { '0700.HK': '腾讯' } }) });
  await app.rpc('market.stocks', { symbols: ['0700.HK'] });
  const sidebar = await app.openSidebar();
  assert.ok(sidebar.responses.at(-1).state.stocks.some(item => item.name === '腾讯' && item.price === '20.000' && item.unit === 'HKD'));
  await assert.rejects(app.rpc('storage.get', { key: 'broker.secret' }), /无效/);
  await assert.rejects(app.rpc('storage.remove', { keys: [PREFS] }), /只能清理/);
  await assert.rejects(app.rpc('execute', { command: 'anything' }), /不支持/);
  app.dispose();
  assert.equal(app.timers.size, 0); assert.ok(app.bars.every(item => item.disposed)); assert.equal(app.panels[0].disposed, true);
});

test('failed or older quotes retain source timestamps and background polling survives panel close', async () => {
  const app = fixture(); await settle();
  const saved = JSON.parse(app.state.get(`app.${CACHE}`));
  await app.rpc('bootstrap'); app.panels[0].dispose();
  app.setQuote(10, saved.snapshot.quotes[0].ts - 1000);
  await app.commands.get('marketMonitor.refresh')();
  assert.equal(JSON.parse(app.state.get(`app.${CACHE}`)).snapshot.quotes[0].last, 20);
  app.setFailure(true); await app.tick();
  const retained = JSON.parse(app.state.get(`app.${CACHE}`));
  assert.equal(retained.snapshot.quotes[0].ts, saved.snapshot.quotes[0].ts);
  const sidebar = await app.openSidebar();
  assert.match(sidebar.responses.at(-1).state.error, /更新失败/);
  app.dispose();
});

test('sidebar follows source times, selections and visibility, accepts only its own UI actions', async () => {
  const app = fixture(); await settle();
  const view = await app.openSidebar();
  const state = () => view.responses.at(-1).state;
  assert.match(view.webview.html, /connect-src 'none'/);
  assert.match(view.webview.html, /script-src 'nonce-/);
  assert.match(view.webview.html, /dist\/sidebar.js/);
  assert.equal(view.webview.options.enableScripts, true);
  assert.equal(state().indices[0].price, '20.00');
  const timestamp = state().indices[0].timestamp;
  app.setQuote(10, timestamp - 1000);
  await view.send({ type: 'sidebar.refresh' }); await settle();
  assert.equal(state().refreshing, false);
  assert.equal(state().indices[0].timestamp, timestamp);
  assert.equal(state().indices[0].price, '20.00');
  app.setFailure(true); await app.tick();
  assert.match(state().error, /更新失败/);
  assert.equal(state().indices[0].timestamp, timestamp);
  assert.equal(state().indices[0].price, '20.00');
  const count = view.responses.length;
  await view.send({ type: 'storage.set', key: PREFS, value: '{}' });
  assert.equal(view.responses.length, count);
  view.setVisible(false); await app.tick();
  assert.equal(view.responses.length, count);
  view.setVisible(true);
  assert.ok(view.responses.length > count);
  await view.send({ type: 'sidebar.open' });
  assert.equal(app.panels.length, 1);
  await app.rpc('storage.set', { key: PREFS, value: JSON.stringify({ watchlist: [{ key: 'ust30', alias: '长债收益' }, { key: 'ndx', alias: '' }] }) });
  assert.deepEqual(Array.from(state().indices, row => row.id), ['index:ust30', 'index:ndx']);
  assert.match(state().indices[0].detail, /30 年美债收益率/);
  assert.match(state().indices[1].description, /现货/);
  view.dispose();
  const disposedCount = view.responses.length;
  await app.tick();
  assert.equal(view.responses.length, disposedCount);
  app.dispose();
  assert.equal(app.timers.size, 0);
});

test('status bar checkboxes persist indices and stocks, allow clearing all, and follow watchlist order', async () => {
  const saved = new Map([['app.' + STOCKS, JSON.stringify({ schemaVersion: 2, symbols: ['AAPL'], aliases: { AAPL: '苹果' } })]]);
  let app = fixture({ state: saved }); await settle();
  let view = await app.openSidebar();
  const active = () => app.bars.filter(bar => !bar.disposed);
  const selected = () => [...view.responses.at(-1).state.indices, ...view.responses.at(-1).state.stocks].filter(row => row.statusBar).map(row => row.id);
  assert.deepEqual(selected(), ['index:vix', 'index:cnnfg', 'index:ndx']);
  await Promise.all([
    view.send({ type: 'sidebar.statusBar', id: 'index:gold', checked: true }),
    view.send({ type: 'sidebar.statusBar', id: 'stock:AAPL', checked: true }),
  ]);
  assert.equal(active().length, 5); // Explicit choices are not capped at the legacy default of three.
  assert.match(active().at(-1).text, /苹果 20.00/);
  assert.equal(app.panels.length, 0);
  app.dispose();
  app = fixture({ state: saved }); await settle(); view = await app.openSidebar();
  assert.deepEqual(selected(), ['index:vix', 'index:cnnfg', 'index:ndx', 'index:gold', 'stock:AAPL']);
  app.changeConfig({ statusBarItems: 0 });
  assert.equal(active().length, 5);
  await app.rpc('storage.set', { key: PREFS, value: JSON.stringify({ watchlist: [{ key: 'gold', alias: '黄金关注' }, { key: 'vix', alias: '' }, { key: 'oil', alias: '' }] }) });
  assert.deepEqual(selected(), ['index:gold', 'index:vix', 'stock:AAPL']);
  assert.match(active()[0].text, /黄金关注/);
  await app.rpc('storage.set', { key: STOCKS, value: JSON.stringify({ schemaVersion: 2, symbols: [], aliases: {} }) });
  assert.equal(active().length, 2);
  for (const id of selected()) await view.send({ type: 'sidebar.statusBar', id, checked: false });
  assert.equal(active().length, 0);
  app.dispose();
  app = fixture({ state: saved }); await settle(); view = await app.openSidebar();
  assert.deepEqual(selected(), []); assert.equal(active().length, 0);
  app.dispose();
});

test('status bar selection rejects invalid messages and retains the saved choice after a write failure', async () => {
  const saved = new Map();
  const app = fixture({ state: saved, configuration: { statusBarItems: 0 } }); await settle();
  const view = await app.openSidebar();
  assert.equal(app.bars.filter(bar => !bar.disposed).length, 0);
  for (const message of [{ id: 'index:unknown', checked: true }, { id: 'stock:AAPL', checked: true }, { id: 'index:vix', checked: 'true' }]) {
    await view.send({ type: 'sidebar.statusBar', ...message });
    assert.match(view.responses.at(-1).state.selectionError, /无效/);
    assert.equal(saved.has('app.market-monitor:status-bar:v1'), false);
  }
  await view.send({ type: 'sidebar.statusBar', id: 'index:vix', checked: true });
  const originalSet = saved.set.bind(saved);
  saved.set = (key, value) => {
    if (key === 'app.market-monitor:status-bar:v1') throw new Error('磁盘写入失败');
    return originalSet(key, value);
  };
  await view.send({ type: 'sidebar.statusBar', id: 'index:vix', checked: false });
  assert.equal(view.responses.at(-1).state.indices[0].statusBar, true);
  assert.match(view.responses.at(-1).state.selectionError, /保存失败/);
  assert.equal(app.bars.filter(bar => !bar.disposed).length, 1);
  saved.set = originalSet;
  await view.send({ type: 'sidebar.statusBar', id: 'index:vix', checked: false });
  assert.equal(view.responses.at(-1).state.selectionError, '');
  assert.equal(app.bars.filter(bar => !bar.disposed).length, 0);
  app.dispose();
});

test('notifications strictly cross thresholds once, ignore stale/demo data, rearm on newer source times and clear removed targets', async () => {
  const app = fixture(); await settle();
  await app.rpc('alerts.save', { id: 'index:vix', name: 'VIX', side: 'upper', text: '21' });
  assert.equal(app.messages.length, 0);
  let ts = Date.now() - 10000;
  app.setQuote(22, ts); await app.rpc('market.indices');
  // The first fixture observation was newer; it cannot be replaced by this one.
  assert.equal(app.messages.length, 0);
  ts = Date.now() + 1000;
  app.setQuote(21, ts); await app.rpc('market.indices'); assert.equal(app.messages.length, 0);
  app.setQuote(22, ++ts); await app.rpc('market.indices'); assert.equal(app.messages.length, 1);
  await app.rpc('market.indices'); assert.equal(app.messages.length, 1);
  app.setQuote(20, ++ts); await app.rpc('market.indices');
  app.configuration.notifications = false;
  app.setQuote(22, ++ts); await app.rpc('market.indices'); assert.equal(app.messages.length, 1);
  app.configuration.notifications = true;
  await app.rpc('market.indices'); assert.equal(app.messages.length, 2);
  const count = app.messages.length;
  app.setQuote(5, ++ts, true); await app.rpc('market.indices');
  app.setQuote(22, ++ts, true); await app.rpc('market.indices'); assert.equal(app.messages.length, count);
  await assert.rejects(app.rpc('alerts.save', { id: 'index:unknown', name: 'bad', side: 'upper', text: '1' }));
  await assert.rejects(app.rpc('alerts.save', { id: 'index:vix', name: 'VIX', side: 'upper', text: 'Infinity' }));
  await app.rpc('storage.set', { key: PREFS, value: JSON.stringify({ watchlist: [], themeMode: 'light' }) });
  assert.equal(Object.keys(app.state.get('priceAlerts')).length, 0);
  assert.equal(app.bars.filter(item => !item.disposed).length, 0);
  app.dispose();
});

test('changing source cancels pending work, reloads the panel, and keeps selections isolated from old quotes', async () => {
  let finish, signal;
  const app = fixture({ fetch: async (url, options) => {
    signal = options.signal;
    return new Promise(resolve => { finish = () => resolve({ ok: true, json: async () => ({ ok: true, quotes: [{ key: 'vix', last: 20, ts: Date.now(), source: 'old' }] }) }); });
  } });
  await settle(); await app.rpc('bootstrap');
  const previousFinish = finish, previousSignal = signal;
  app.changeConfig({ apiUrl: 'https://example.com' });
  await settle();
  assert.equal(previousSignal.aborted, true); assert.equal(app.panels[0].disposed, true);
  assert.equal((await app.rpc('bootstrap')).source, 'https://example.com');
  previousFinish(); await settle();
  assert.equal(app.state.has(`app.${CACHE}`), false);
  app.dispose(); finish(); await settle(); assert.equal(app.timers.size, 0);
});

test('public transport accepts only approved HTTPS sources and correctly decodes Chinese stock names', async () => {
  const built = esbuild.buildSync({ entryPoints: ['apps/vscode/src/market.ts'], bundle: true, platform: 'node', format: 'cjs', write: false }).outputFiles[0].text;
  const calls = [], module = { exports: {} };
  vm.runInNewContext(built, { module, exports: module.exports, require, AbortSignal, AbortController, TextDecoder,
    fetch: async (url, options) => { calls.push([url, options]); return { ok: true, arrayBuffer: async () => Uint8Array.from([0xc6, 0xbb, 0xb9, 0xfb]).buffer }; } });
  const transport = module.exports.publicTransport(new AbortController().signal);
  assert.equal(await transport.getText('https://qt.gtimg.cn/q=usAAPL'), '苹果');
  for (const url of ['http://qt.gtimg.cn/q=x', 'https://broker.example.com', 'https://qt.gtimg.cn@evil.com']) await assert.rejects(transport.getText(url));
  assert.equal(calls.length, 1); assert.equal(calls[0][1].redirect, 'error'); assert.equal(calls[0][1].credentials, 'omit');
});

test('alert evaluator preserves empty units, ignores old/repeated observations, and applies longer freshness to sentiment and daily references', () => {
  const module = { exports: {} };
  vm.runInNewContext(esbuild.buildSync({ entryPoints: ['apps/vscode/src/alerts.ts'], bundle: true, platform: 'node', format: 'cjs', write: false }).outputFiles[0].text, { module, exports: module.exports });
  const evaluate = module.exports.evaluateAlert, now = Date.now();
  const rule = { name: 'VIX', upper: { threshold: 21 } };
  assert.equal(evaluate('index:vix', rule, { last: 22, ts: now - 16 * 60000, source: 'fixture' }, now).length, 0);
  const messages = evaluate('index:vix', rule, { last: 22, ts: now, source: 'fixture' }, now);
  assert.equal(messages.length, 1); assert.equal(messages[0], 'VIX 22 > 21');
  assert.equal(evaluate('index:vix', rule, { last: 20, ts: now, source: 'fixture' }, now).length, 0);
  assert.equal(rule.upper.triggered, true);
  const sentiment = { name: 'CNN', lower: { threshold: 30 } };
  assert.equal(evaluate('index:cnnfg', sentiment, { last: 20, ts: now - 24 * 3600000, source: 'fixture' }, now).length, 1);
  const stable = { name: 'USDT', upper: { threshold: 7 } };
  assert.equal(evaluate('index:usdtrmb', stable, { last: 7.2, ts: now - 24 * 3600000, source: '日度参考' }, now).length, 1);
});
