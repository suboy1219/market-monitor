const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const esbuild = require('esbuild');
const compiled = esbuild.buildSync({ entryPoints: ['apps/android/src/releases.ts'], bundle: true, platform: 'node', format: 'cjs', write: false }).outputFiles[0].text;
function client(fetch, timers = {}) {
  const module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports, fetch, AbortController, setTimeout, clearTimeout, ...timers });
  return module.exports;
}
const release = (tag_name, extra = {}) => ({ tag_name, draft: false, prerelease: false, ...extra });
const { compareVersions, selectRelease, isProjectLink } = client();

test('release selection compares numeric platform versions instead of repository latest or list order', () => {
  assert.equal(compareVersions('0.1.10', '0.1.9'), 1);
  assert.equal(compareVersions('0.1.15', '0.1.15'), 0);
  assert.equal(compareVersions('0.9.99', '1.0.0'), -1);
  assert.throws(() => compareVersions('unknown', '0.1.0'));
  const found = selectRelease([
    release('windows-v9.0.0'), release('android-v0.1.9'), release('android-v0.1.16'),
    release('vscode-v10.0.0'), release('android-v0.1.15'), release('android-v9.0.0', { draft: true }),
    release('android-v8.0.0', { prerelease: true }), release('android-v2.0.0-rc.1'),
    release('android-v99999999999999999999.0.0'), null, { tag_name: 'android-v7.0.0' },
  ], 'android');
  assert.equal(found.version, '0.1.16');
  assert.equal(found.url, 'https://github.com/suboy1219/market-monitor/releases/tag/android-v0.1.16');
  assert.equal(selectRelease([release('browser-v0.1.0-preview'), release('android-v1.0.0')], 'browser'), null);
});

test('release check paginates and keeps the highest platform version across pages', async () => {
  const calls = [];
  const api = client(async (url, options) => {
    calls.push(url); assert.equal(options.credentials, 'omit');
    assert.equal(options.headers.Accept, 'application/vnd.github+json');
    return { ok: true, json: async () => calls.length === 1 ? Array.from({ length: 100 }, () => release('windows-v1.0.0'))
      : [release('android-v0.1.16'), release('android-v0.1.9')] };
  });
  const found = await api.checkForUpdate({ platform: 'android', version: '0.1.15' });
  assert.equal(found.version, '0.1.16'); assert.equal(calls.length, 2);
  assert.match(calls[1], /per_page=100&page=2$/);
});

test('empty releases differ from failed checks, rate limits and invalid responses', async () => {
  const info = { platform: 'android', version: '0.1.15' };
  assert.equal(await client(async () => ({ ok: true, json: async () => [] })).checkForUpdate(info), null);
  await assert.rejects(client(async () => ({ ok: false, status: 403 })).checkForUpdate(info), /请求受限/);
  await assert.rejects(client(async () => ({ ok: false, status: 500 })).checkForUpdate(info), /HTTP 500/);
  await assert.rejects(client(async () => ({ ok: true, json: async () => ({}) })).checkForUpdate(info), /格式异常/);
  await assert.rejects(client(async () => { throw new Error('offline'); }).checkForUpdate(info), /无法连接 GitHub/);
});

test('timeout settles even if a transport ignores abort, and pre-cancelled requests never fetch', async () => {
  let expire, signal, cleared = false;
  const api = client(async (_url, options) => { signal = options.signal; return new Promise(() => {}); }, {
    setTimeout(callback, ms) { assert.equal(ms, 12000); expire = callback; return 7; },
    clearTimeout(id) { assert.equal(id, 7); cleared = true; },
  });
  const result = api.checkForUpdate({ platform: 'android', version: '0.1.15' });
  expire(); await assert.rejects(result, /超时/);
  assert.equal(signal.aborted, true); assert.equal(cleared, true);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(client(() => { throw new Error('must not fetch'); }).checkForUpdate({ platform: 'android', version: '0.1.15' }, controller.signal), /取消/);
});

test('project links are restricted to this repository and validated platform release pages', () => {
  assert.ok(isProjectLink('https://github.com/suboy1219/market-monitor'));
  assert.ok(isProjectLink('https://github.com/suboy1219/market-monitor/releases'));
  assert.ok(isProjectLink('https://github.com/suboy1219/market-monitor/releases/tag/vscode-v0.2.2'));
  for (const value of ['command:workbench.action.quit', 'https://github.com/other/project',
    'https://github.com/suboy1219/market-monitor.evil', 'https://github.com/suboy1219/market-monitor/releases/tag/android-v1.0.0?redirect=evil', null]) assert.equal(isProjectLink(value), false);
});
