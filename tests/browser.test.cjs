const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createBrowserPreview } = require('../scripts/preview-browser.cjs');
const { fetchProvider } = require('../services/market-api/dist/providers');

test('browser preview serves the shared app and same-origin demo API without exposing workspace files', async t => {
  const app = createBrowserPreview(() => fetchProvider({ MARKET_PROVIDER: 'demo' }));
  t.after(() => app.close());
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const page = await fetch(base);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<script src="\.\/app.js"/);
  const bundle = await fetch(`${base}/app.js`);
  assert.equal(bundle.status, 200);
  assert.match(bundle.headers.get('content-type'), /javascript/);
  const snapshot = await fetch(`${base}/v1/indices`).then(r => r.json());
  assert.equal(snapshot.demo, true);
  assert.equal(snapshot.quotes.length, 18);
  assert.ok(snapshot.quotes.every(q => q.ts > 0));
  const stocks = await fetch(`${base}/v1/stocks?symbols=AAPL,MSFT`).then(r => r.json());
  assert.equal(stocks.demo, true); assert.equal(stocks.quotes.length, 2);
  assert.ok(stocks.quotes.every(q => q.market === 'US' && q.currency === 'USD'));
  for (const file of ['/.env', '/package.json', '/scripts/preview-browser.cjs', '/toString']) {
    assert.equal((await fetch(`${base}${file}`)).status, 404);
  }
  assert.equal((await fetch(base, { method: 'POST' })).status, 405);
  assert.equal((await fetch(`${base}/v1/indices`, { method: 'POST' })).status, 405);
});
