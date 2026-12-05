const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const esbuild = require('esbuild');

test('alert distances use target minus raw price, preserve units and useful precision, and handle missing quotes', () => {
  const module = { exports: {} };
  const code = esbuild.transformSync(fs.readFileSync('apps/android/src/priceAlertDistance.ts', 'utf8'), { loader: 'ts', format: 'cjs' }).code;
  vm.runInNewContext(code, { module, exports: module.exports });
  const { priceAlertDistance: distance } = module.exports;
  assert.equal(distance(22, 21.5, 2), '+0.5');
  assert.equal(distance(22, 22.5, 2), '-0.5');
  assert.equal(distance(22, 22, 2), '0');
  assert.equal(distance(5.251, 5.25, 3), '+0.001');
  assert.equal(distance(7.25, 7.2499, 4), '+0.0001');
  assert.equal(distance(290.125, 300, 3), '-9.875');
  assert.equal(distance(22, 21.9999, 2), '+0.0001');
  assert.equal(distance(0.3, 0.1, 2), '+0.2');
  for (const price of [undefined, NaN, Infinity]) assert.equal(distance(22, price, 2), '—');
});

function client({ granted = false, version = 36, failSave = false } = {}) {
  const calls = [], rules = {};
  const bridge = {
    getPriceAlerts: async () => JSON.stringify({ rules, allowed: granted }),
    setPriceAlert: async (id, name, side, threshold) => {
      calls.push(['save', id, name, side, threshold]);
      if (failSave) throw new Error('disk full');
      rules[id] ||= {};
      if (threshold === null) delete rules[id][side]; else rules[id][side] = { threshold };
    },
    evaluatePriceAlerts: async () => calls.push(['evaluate']),
  };
  const module = { exports: {} };
  const code = esbuild.transformSync(fs.readFileSync('apps/android/src/priceAlerts.native.ts', 'utf8'), { loader: 'ts', format: 'cjs' }).code;
  vm.runInNewContext(code, { module, exports: module.exports, require: () => ({
    NativeModules: { MarketHome: bridge }, Platform: { OS: 'android', Version: version },
    PermissionsAndroid: { PERMISSIONS: { POST_NOTIFICATIONS: 'notify' }, check: async () => granted,
      request: async () => { calls.push(['permission']); return granted ? 'granted' : 'denied'; } },
  }) });
  return { ...module.exports, calls, rules };
}
test('target prices accept raw unit decimals and negative values, reject malformed or nonfinite input before saving', async () => {
  const api = client();
  assert.equal(api.parseAlertPrice(' 5.251 '), 5.251);
  assert.equal(api.parseAlertPrice('-.5'), -0.5);
  assert.equal(api.parseAlertPrice('0'), 0);
  assert.equal(api.parseAlertPrice(' '), null);
  for (const value of ['NaN', 'Infinity', '1e3', '0x10', '1,000', '5%', '.', '--1']) {
    await assert.rejects(api.savePriceAlert('index:ust30', '长债收益率', 'upper', value));
  }
  assert.equal(api.calls.length, 0);
});
test('permission denial preserves both rules and reports notifications disabled; clearing a side keeps the other', async () => {
  const api = client();
  await api.savePriceAlert('index:vix', 'VIX', 'upper', '30');
  const result = await api.savePriceAlert('index:vix', 'VIX', 'lower', '10');
  assert.equal(result.allowed, false);
  assert.equal(result.rule.upper.threshold, 30);
  assert.equal(result.rule.lower.threshold, 10);
  assert.deepEqual(api.calls.slice(0, 3).map(call => call[0]), ['save', 'permission', 'evaluate']);
  api.calls.length = 0;
  const cleared = await api.savePriceAlert('index:vix', 'VIX', 'lower', '');
  assert.equal(cleared.rule.lower, undefined);
  assert.equal(cleared.rule.upper.threshold, 30);
  assert.deepEqual(api.calls.map(call => call[0]), ['save']);
});
test('save failures never request permission or evaluate; older Android and existing grants skip the permission prompt', async () => {
  const broken = client({ failSave: true });
  await assert.rejects(broken.savePriceAlert('stock:0700.HK', '腾讯', 'lower', '300'), /disk full/);
  assert.deepEqual(broken.calls.map(call => call[0]), ['save']);
  for (const options of [{ granted: true }, { version: 32 }]) {
    const api = client(options);
    await api.savePriceAlert('stock:0700.HK', '腾讯', 'lower', '300.125');
    assert.deepEqual(api.calls.map(call => call[0]), ['save', 'evaluate']);
    assert.equal(api.rules['stock:0700.HK'].lower.threshold, 300.125);
  }
});
