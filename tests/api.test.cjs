const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createMarketServer } = require('../services/market-api/dist/server');
const { fetchProvider } = require('../services/market-api/dist/providers');

async function api(t, provider) {
  const app = createMarketServer(provider);
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  t.after(() => { app.close(); app.server.closeAllConnections(); });
  return `http://127.0.0.1:${app.server.address().port}`;
}
test('API serves all three clients a timestamped versioned snapshot and coalesces cold requests', async t => {
  let calls = 0;
  const url = await api(t, async () => { calls++; await new Promise(r => setTimeout(r, 15)); return fetchProvider({ MARKET_PROVIDER: 'demo' }); });
  const responses = await Promise.all([fetch(`${url}/v1/indices`), fetch(`${url}/v1/indices`)]);
  const data = await responses[0].json();
  assert.equal(calls, 1); assert.equal(responses[1].status, 200);
  assert.equal(data.demo, true); assert.equal(data.schemaVersion, 1); assert.equal(data.quotes.length, 12);
  assert.equal((await fetch(`${url}/v1/indices/catalog`).then(r => r.json())).indices.length, 12);
  assert.equal((await fetch(`${url}/health`).then(r => r.json())).count, 12);
  assert.equal((await fetch(`${url}/orders`)).status, 404);
  assert.equal((await fetch(`${url}/v1/indices`, { method: 'POST' })).status, 405);
});
test('provider failures produce 503 without fabricated prices or leaked error details', async t => {
  const url = await api(t, async () => { throw new Error('secret credential'); });
  const response = await fetch(`${url}/v1/indices`), data = await response.json();
  assert.equal(response.status, 503); assert.deepEqual(data.quotes, []);
  assert.equal(JSON.stringify(data).includes('secret credential'), false);
});
test('private CPG adapter requires explicit server credentials', async () => {
  await assert.rejects(fetchProvider({ MARKET_PROVIDER: 'cpg' }), /required/);
  await assert.rejects(fetchProvider({ MARKET_PROVIDER: 'unknown' }), /Unsupported/);
});
test('an upstream outage preserves successful prices and their original timestamp', async t => {
  let first = true;
  const ts = Date.now() - 300000;
  const url = await api(t, async () => {
    if (!first) throw new Error('upstream outage');
    first = false;
    return { quotes: [{ key: 'vix', last: 17, changePct: 1, change: 0.17, ts, source: 'test' }], everySec: 0, demo: false, errors: [] };
  });
  await fetch(`${url}/v1/indices`);
  await fetch(`${url}/v1/indices`);
  await new Promise(resolve => setImmediate(resolve));
  const data = await fetch(`${url}/v1/indices`).then(r => r.json());
  assert.equal(data.quotes[0].last, 17);
  assert.equal(data.quotes[0].ts, ts);
  assert.ok(data.errors.length);
});
