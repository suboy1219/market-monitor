const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');
const { fetchIndexSnapshot } = require('../packages/core/dist');

const root = path.resolve(__dirname, '..');
const config = esbuild.transformSync(fs.readFileSync(path.join(root, 'apps/android/src/config.ts'), 'utf8'), { loader: 'ts', format: 'cjs' }).code;

test('browser assets, installed app scope and index requests stay inside the mounted directory', async () => {
  const html = fs.readFileSync(path.join(root, 'apps/browser/index.html'), 'utf8');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'apps/browser/manifest.webmanifest'), 'utf8'));
  for (const [pathname, directory] of [['/', '/'], ['/index.html', '/'], ['/market/', '/market/'], ['/market/index.html', '/market/']]) {
    const module = { exports: {} };
    vm.runInNewContext(config, { module, location: { origin: 'https://s1219.cn', pathname }, require: () => ({ Platform: { OS: 'web' } }) });
    const pageUrl = new URL(pathname, 'https://s1219.cn');
    for (const [, relative] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      assert.ok(new URL(relative, pageUrl).pathname.startsWith(directory));
    }
    const manifestUrl = new URL('manifest.webmanifest', pageUrl);
    for (const field of ['id', 'start_url', 'scope']) assert.equal(new URL(manifest[field], manifestUrl).pathname, directory);
    for (const icon of manifest.icons) assert.ok(new URL(icon.src, manifestUrl).pathname.startsWith(directory));
    const stop = new Error('transport reached');
    await assert.rejects(fetchIndexSnapshot(module.exports.MARKET_DATA_SOURCE, async url => {
      assert.equal(url, `https://s1219.cn${directory}v1/indices`);
      throw stop;
    }), error => error === stop);
  }
});

test('native market source keeps its independent cache identity', () => {
  const module = { exports: {} };
  vm.runInNewContext(config, { module, require: () => ({ Platform: { OS: 'android' } }) });
  assert.equal(module.exports.MARKET_DATA_SOURCE, 'native:public-https:v1');
});
