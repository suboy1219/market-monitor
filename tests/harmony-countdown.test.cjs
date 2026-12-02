const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

// Exercise the actual panel lifecycle methods with SDK/timer substitutes.
// Native ArkUI rendering is checked separately through the signed device build.
function panelHarness(kind) {
  const name = kind === 'index' ? 'Index' : 'StockPanel';
  const source = fs.readFileSync(`apps/harmony/entry/src/main/ets/pages/${name}.ets`, 'utf8');
  const body = source.slice(source.indexOf(`struct ${name} {`) + `struct ${name} {`.length, source.indexOf('  @Builder'))
    .replace(/@\w+(?:\([^)]*\))?\s*/g, '');
  const code = ts.transpileModule(`class Panel { ${body} } globalThis.Panel = Panel;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  }).outputText;
  let now = 100000, calls = 0, fail = false;
  const timers = new Map();
  const load = async () => { calls++; if (fail) throw new Error('offline'); return '{}'; };
  const context = {
    Date: { now: () => now },
    SavedMarketState: class {}, PublicHttp: class { cancel() {} },
    loadIndices: load, loadStocks: load, missingIndices: () => '', missingStocks: () => '',
    setInterval: (fn, ms) => { assert.equal(ms, 1000); timers.set(1, fn); return 1; },
    clearInterval: id => timers.delete(id), clearTimeout() {},
  };
  vm.runInNewContext(code, context);
  const panel = new context.Panel();
  Object.assign(panel, { ready: true, visible: true, mounted: true, active: true, rows: [{ key: 'vix' }] });
  panel.renderRows = () => {};
  panel.save = async () => {};
  return { panel, calls: () => calls, fail: () => { fail = true; }, timers,
    async tick(ms) { now += ms; for (const fn of timers.values()) fn(); await new Promise(setImmediate); },
    async settle() { await new Promise(setImmediate); },
  };
}

for (const kind of ['index', 'stock']) {
  test(`Harmony ${kind} countdown matches its request deadline, resets on failure and waits for drag release`, async () => {
    const h = panelHarness(kind), p = h.panel;
    p.start(); await h.settle();
    assert.equal(h.calls(), 1); assert.equal(p.refreshLabel(), '60 秒后刷新');
    await h.tick(5000); assert.equal(p.refreshLabel(), '55 秒后刷新');
    await p.refresh(); assert.equal(h.calls(), 2); assert.equal(p.refreshLabel(), '60 秒后刷新');
    p.touching = true;
    await h.tick(60000); assert.equal(h.calls(), 2); assert.equal(p.refreshLabel(), '松手后刷新');
    p.touching = false; h.fail();
    await h.tick(1000); await h.settle();
    assert.equal(h.calls(), 3); assert.equal(p.message, 'Error: offline');
    assert.equal(p.refreshLabel(), '60 秒后刷新');
    p.stop(); assert.equal(h.timers.size, 0); assert.equal(p.nextRefreshAt, 0);
    await h.tick(60000); assert.equal(h.calls(), 3);
    p.start(); await h.settle(); assert.equal(h.calls(), 4);
    p.stop(); p.rows = [];
    assert.match(p.refreshLabel(), /添加.*后自动刷新/);
  });
}
