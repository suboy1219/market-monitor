const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

test('Harmony enables keep-screen-on on creation and resume, releases it in background and tolerates failure', async () => {
  const code = ts.transpileModule(fs.readFileSync('apps/harmony/entry/src/main/ets/entryability/EntryAbility.ets', 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = { exports: {} }, states = new Map(), calls = [], errors = [];
  vm.runInNewContext(code, {
    module: mod, exports: mod.exports,
    AppStorage: { setOrCreate: (key, value) => states.set(key, value) },
    require(name) {
      if (name === '@kit.AbilityKit') return { UIAbility: class {} };
      if (name === '@kit.PerformanceAnalysisKit') return { hilog: { info() {}, error: (...args) => errors.push(args) } };
      if (name === '../market/Theme') return { readTheme: async () => 'light', applyTheme() {} };
      throw new Error(name);
    },
  });
  const ability = new mod.exports.default();
  let loaded = 0, fail = false;
  const stage = { getMainWindowSync: () => ({ async setWindowKeepScreenOn(enabled) { calls.push(enabled); if (fail) throw new Error('window unavailable'); } }), async loadContent() { loaded++; } };
  ability.onForeground();
  ability.onWindowStageCreate(stage);
  await new Promise(setImmediate);
  assert.equal(loaded, 1);
  assert.deepEqual(calls, [true]);
  ability.onBackground();
  assert.equal(states.get('marketForeground'), false);
  ability.onForeground();
  assert.equal(states.get('marketForeground'), true);
  await new Promise(setImmediate);
  assert.deepEqual(calls, [true, false, true]);
  fail = true;
  ability.onForeground();
  await new Promise(setImmediate);
  assert.equal(errors.length, 1);
  ability.onWindowStageDestroy();
  ability.onForeground();
  assert.equal(calls.length, 4);
});
