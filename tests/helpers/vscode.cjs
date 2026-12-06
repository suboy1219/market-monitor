const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function fixture({ state = new Map(), configuration = {}, fetch: transport } = {}) {
  const commands = new Map(), subscriptions = [], bars = [], panels = [], sidebars = [], timers = new Map(), messages = [], calls = [], listeners = [];
  Object.assign(configuration, { dataSource: configuration.dataSource || 'api', apiUrl: configuration.apiUrl || 'http://127.0.0.1:8787' });
  let timerId = 0, provider, now = Date.now(), price = 20, demo = false, fail = false;
  const uri = value => ({ path: value, toString: () => value });
  function webviewSurface() {
    let onDispose, onVisibility, callback;
    const panel = {
      visible: true, reveals: 0, disposed: false,
      reveal() { this.reveals++; },
      dispose() { this.disposed = true; onDispose?.(); },
      onDidDispose(fn) { onDispose = fn; return { dispose() {} }; },
      onDidChangeVisibility(fn) { onVisibility = fn; return { dispose() {} }; },
      setVisible(value) { this.visible = value; onVisibility?.(); },
      webview: { cspSource: 'vscode-resource:', asWebviewUri: value => value,
        onDidReceiveMessage(fn) { callback = fn; return { dispose() {} }; },
        async postMessage(value) { panel.responses.push(value); await panel.onMessage?.(value); return true; } },
      responses: [], async send(message) { await callback(message); return this.responses.findLast(item => item.id === message.id && item.id !== undefined); },
    };
    return panel;
  }
  const vscode = {
    ThemeIcon: class {}, ThemeColor: class {}, StatusBarAlignment: { Left: 1 }, ViewColumn: { Active: -1 },
    Uri: { parse: uri, joinPath(base, ...segments) { return uri([base.path, ...segments].join('/')); } },
    env: { async openExternal(value) { calls.push(['openExternal', value.toString()]); return true; } },
    window: {
      registerWebviewViewProvider(id, value) { provider = value; return { dispose() {} }; },
      createStatusBarItem() { const bar = { show() {}, dispose() { this.disposed = true; } }; bars.push(bar); return bar; },
      showInformationMessage(message) { messages.push(message); return Promise.resolve(); },
      createWebviewPanel() {
        const panel = webviewSurface();
        panels.push(panel); return panel;
      },
    },
    commands: { registerCommand(id, callback) { commands.set(id, callback); return { dispose() {} }; }, async executeCommand(...args) { calls.push(args); } },
    workspace: { getConfiguration() { return { get: (key, fallback) => configuration[key] ?? fallback }; }, onDidChangeConfiguration(fn) { listeners.push(fn); return { dispose() {} }; } },
  };
  const sandbox = {
    module: { exports: {} }, require: name => name === 'vscode' ? vscode : require(name),
    AbortController, AbortSignal, TextDecoder, URL,
    fetch: async (url, options) => {
      calls.push([url, options]);
      if (fail) throw new Error('offline');
      if (transport) return transport(url, options);
      const quotes = url.includes('/v1/stocks?') ? new URL(url).searchParams.get('symbols').split(',').map(symbol => ({
        key: `${symbol.endsWith('.HK') ? 'HK' : 'US'}:${symbol}`, symbol, name: symbol, market: symbol.endsWith('.HK') ? 'HK' : 'US', currency: symbol.endsWith('.HK') ? 'HKD' : 'USD', last: price, changePct: 1, ts: now, source: 'fixture' }))
        : [{ key: 'vix', last: price, pct: 1, ts: now, source: 'fixture' }];
      return { ok: true, json: async () => ({ ok: true, demo, quotes }) };
    },
    setTimeout(fn, ms) { const id = ++timerId; timers.set(id, { fn, ms }); return id; }, clearTimeout(id) { timers.delete(id); },
  };
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../../apps/vscode/dist/extension.js'), 'utf8'), sandbox);
  sandbox.module.exports.activate({ subscriptions, extensionUri: uri('/extension'), globalState: { get: (key, fallback) => state.has(key) ? state.get(key) : fallback, async update(key, value) { if (value === undefined) state.delete(key); else state.set(key, value); } } });
  let rpcId = 0;
  return { commands, state, bars, panels, sidebars, timers, messages, calls, configuration,
    async openSidebar() {
      const view = webviewSurface(); sidebars.push(view);
      provider.resolveWebviewView(view);
      await view.send({ type: 'sidebar.ready' });
      return view;
    },
    setQuote(value, ts = Date.now(), isDemo = false) { price = value; now = ts; demo = isDemo; },
    setFailure(value) { fail = value; },
    async rpc(method, params = {}) {
      if (!panels.length || panels.at(-1).disposed) commands.get('marketMonitor.open')();
      const response = await panels.at(-1).send({ id: ++rpcId, method, params });
      if (response?.error) throw new Error(response.error);
      return response?.result;
    },
    changeConfig(values) { Object.assign(configuration, values); for (const fn of listeners) fn({ affectsConfiguration: () => true }); },
    async tick() { const timer = [...timers.entries()].find(([, item]) => item.ms === 60000); if (!timer) throw new Error('No poll timer'); timers.delete(timer[0]); await timer[1].fn(); await settle(); },
    dispose() { for (const item of subscriptions) item.dispose(); },
  };
}
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve)); };
module.exports = { fixture, settle };
