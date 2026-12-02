const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function themeHarness(saved = new Map()) {
  const memory = new Map(saved), appStorage = new Map(), applied = [];
  const store = {
    failRead: false, failFlush: false,
    async get(key, fallback) { if (this.failRead) throw new Error('unavailable'); return memory.has(key) ? memory.get(key) : fallback; },
    async put(key, value) { memory.set(key, value); },
    async flush() { if (this.failFlush) throw new Error('disk full'); for (const [key, value] of memory) saved.set(key, value); },
  };
  const source = fs.readFileSync('apps/harmony/entry/src/main/ets/market/Theme.ets', 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(code, {
    module: mod, exports: mod.exports,
    AppStorage: { setOrCreate(key, value) { appStorage.set(key, value); } },
    require(name) {
      if (name === '@kit.ArkData') return { preferences: { async getPreferences(_context, options) {
        assert.equal(options.name, 'market_monitor_appearance'); return store;
      } } };
      if (name === '@kit.AbilityKit') return { ConfigurationConstant: { ColorMode: { COLOR_MODE_DARK: 0, COLOR_MODE_LIGHT: 1 } } };
      throw new Error(name);
    },
  });
  const context = { getApplicationContext() { return { setColorMode(value) { applied.push(value); } }; } };
  return { ...mod.exports, context, store, saved, memory, appStorage, applied };
}

test('Harmony remembers explicit light and dark themes across restarts without writing defaults', async () => {
  const theme = themeHarness();
  assert.equal(await theme.readTheme(theme.context), 'light');
  assert.equal(theme.saved.size, 0);
  for (const mode of ['dark', 'light']) {
    await theme.saveTheme(theme.context, mode);
    const restarted = themeHarness(theme.saved);
    assert.equal(await restarted.readTheme(restarted.context), mode);
    restarted.applyTheme(restarted.context, mode);
    assert.equal(restarted.appStorage.get('marketTheme'), mode);
    assert.deepEqual(restarted.applied, [mode === 'dark' ? 0 : 1]);
  }
  await assert.rejects(theme.saveTheme(theme.context, 'invalid'), /亮色或暗色/);
  assert.equal(theme.saved.get('theme_v1'), 'light');
});

test('Harmony failed theme saves roll back cached preferences and keep the active appearance', async () => {
  const theme = themeHarness(new Map([['theme_v1', 'dark']]));
  theme.applyTheme(theme.context, 'dark');
  theme.store.failFlush = true;
  await assert.rejects(theme.saveTheme(theme.context, 'light'), /保存失败/);
  assert.equal(theme.memory.get('theme_v1'), 'dark');
  assert.equal(theme.saved.get('theme_v1'), 'dark');
  assert.equal(theme.appStorage.get('marketTheme'), 'dark');
  theme.store.failFlush = false;
  await theme.store.flush();
  assert.equal(await themeHarness(theme.saved).readTheme(theme.context), 'dark');
});

test('Harmony failed theme reads preserve preferences and allow retry', async () => {
  const theme = themeHarness(new Map([['theme_v1', 'dark']]));
  theme.store.failRead = true;
  await assert.rejects(theme.readTheme(theme.context));
  await assert.rejects(theme.saveTheme(theme.context, 'light'));
  assert.equal(theme.saved.get('theme_v1'), 'dark');
  theme.store.failRead = false;
  assert.equal(await theme.readTheme(theme.context), 'dark');
});
