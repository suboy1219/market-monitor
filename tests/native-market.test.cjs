const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const esbuild = require('esbuild');
const { createPublicTransport } = require('../packages/public-market/dist');

const source = 'native:public-https:v1';
const now = Date.now(), ts = Math.floor((now - 600000) / 1000);
const compiled = esbuild.buildSync({ entryPoints: ['apps/android/src/marketClient.native.ts'], bundle: true, platform: 'node', format: 'cjs', write: false }).outputFiles[0].text;
function client(Url = URL, Clock = Date) {
  const module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports, fetch: (...args) => global.fetch(...args), URL: Url, Date: Clock, AbortController, setTimeout, clearTimeout, console });
  return module.exports;
}
function chart(symbol, stock = false) {
  const day = new Date(now - 86400000).toISOString().slice(0, 10);
  return { chart: { result: [{ meta: { symbol, regularMarketPrice: 100, chartPreviousClose: 99, regularMarketTime: ts,
    exchangeName: symbol.endsWith('.HK') ? 'HKG' : 'NMS', currency: symbol.endsWith('.HK') ? 'HKD' : 'USD',
    instrumentType: stock ? 'EQUITY' : symbol.endsWith('=F') ? 'FUTURE' : 'INDEX', exchangeTimezoneName: 'UTC' },
    timestamp: [Date.parse(`${day}T00:00Z`) / 1000], indicators: { quote: [{ close: [98] }] } }] } };
}
function fixture(url) {
  if (url.includes('gtimg.cn') || url.includes('sinajs.cn')) return new Response('');
  if (url.includes('simple/price')) return Response.json({ bitcoin: { usd: 90000, usd_24h_change: 1, last_updated_at: ts }, tether: { cny: 7.11, cny_24h_change: -0.2, last_updated_at: ts }, 'usd-coin': { cny: 7.12, cny_24h_change: 0.3, last_updated_at: ts } });
  if (url.includes('cnn.io')) return Response.json({ fear_and_greed: { score: 30, previous_close: 28, timestamp: new Date(ts * 1000).toISOString() } });
  if (url.includes('alternative.me')) return Response.json({ data: [{ value: '20', timestamp: String(ts) }, { value: '19', timestamp: String(ts - 86400) }] });
  const symbol = decodeURIComponent(new URL(url).pathname.split('/').pop());
  return Response.json(chart(symbol, symbol === 'AAPL' || symbol.endsWith('.HK')));
}

test('native client bundle excludes server-only credential adapters', () => {
  assert.doesNotMatch(compiled, /CPG_READ_KEY|CPG_INDEX_URL|X-Etf-Note-Key|process\.env|node:http|createMarketServer/);
});

test('background deadline bounds feeds that ignore fetch cancellation and preserves domestic quotes', async t => {
  const feeds = require('./fixtures/index-feeds.cjs');
  t.mock.method(global, 'fetch', async url => {
    if (url.includes('gtimg.cn')) return new Response(feeds.tencent);
    if (url.includes('sinajs.cn')) return new Response(feeds.sina);
    return new Promise(() => {});
  });
  const native = client();
  const deadline = ms => new Promise((_resolve, reject) => setTimeout(() => reject(new Error('Request timeout')), ms / 1000));
  const snapshot = await native.loadIndexSnapshot(source, undefined, deadline);
  assert.ok(snapshot.quotes.some(quote => quote.key === 'vix'));
  assert.equal(snapshot.quotes.some(quote => quote.key === 'cnnfg'), false);
});

test('public transport blocks local/HTTP/credential URLs and already-aborted requests without sending them', async t => {
  let calls = 0;
  t.mock.method(global, 'fetch', async () => { calls++; return Response.json({}); });
  const transport = createPublicTransport();
  for (const url of ['https://www.bitstamp.net/api/v2/balance/', 'https://www.bitstamp.net/api/v2/ticker/ethusd/', 'https://api.coinpaprika.com/v1/tickers/eth-ethereum', 'https://api.coinpaprika.com/v1/tickers/btc-bitcoin?quotes=USDT', 'https://api.exchange.coinbase.com/accounts', 'https://api.exchange.coinbase.com/products/BTC-USDT/ticker', 'https://api-pub.bitfinex.com/v2/auth/r/wallets', 'https://api-pub.bitfinex.com/v2/trades/tBTCF0:USTF0/hist?limit=1']) await assert.rejects(transport.getJson(url), /Unsupported/);
  for (const url of ['http://10.0.2.2:8787/v1/indices', 'https://127.0.0.1/v1/indices', 'https://example.com/quotes', 'https://user:pass@query1.finance.yahoo.com/quotes', 'https://cdn.jsdelivr.net/npm/unrelated/index.js', 'https://latest.currency-api.pages.dev/v1/currencies/usd.min.json', 'https://api.coinlore.net:443/api/tickers/', 'https://api.coinlore.net@evil.example/quotes', 'https://api.coinlore.net/\\evil.example', 'https://api.coinlore.net/api/#fragment']) await assert.rejects(transport.getJson(url), /Unsupported/);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(createPublicTransport(controller.signal).getJson('https://query1.finance.yahoo.com/quotes'), /aborted/);
  assert.equal(calls, 0);
});

test('native indices, US/HK stocks and history load from public HTTPS only, retaining identities and source times', async t => {
  const requests = [];
  t.mock.method(global, 'fetch', async (url, options) => {
    const address = new URL(url); requests.push(address);
    assert.equal(address.protocol, 'https:'); assert.equal(options.credentials, 'omit');
    assert.ok(!['10.0.2.2', 'localhost', '127.0.0.1'].includes(address.hostname));
    return fixture(url);
  });
  const native = client();
  const indices = await native.loadIndexSnapshot(source);
  assert.equal(indices.demo, false);
  assert.equal(indices.quotes.find(q => q.key === 'ndx').source, 'Yahoo NQ=F');
  assert.equal(indices.quotes.find(q => q.key === 'vix').source, 'Yahoo ^VIX');
  assert.equal(indices.quotes.find(q => q.key === 'ust30').source, 'Yahoo ^TYX');
  assert.equal(indices.quotes.find(q => q.key === 'usdtrmb').last, 7.11);
  assert.equal(indices.quotes.find(q => q.key === 'usdcrmb').last, 7.12);
  assert.ok(indices.quotes.every(q => q.ts === ts * 1000));
  const stocks = await native.loadStockSnapshot(source, ['AAPL', '0700.HK']);
  assert.equal(stocks.quotes.find(q => q.symbol === 'AAPL').currency, 'USD');
  assert.equal(stocks.quotes.find(q => q.symbol === '0700.HK').currency, 'HKD');
  const history = await native.loadHistorySnapshot(source, { kind: 'index', id: 'vix', range: '6mo' });
  assert.equal(history.points.length, 1); assert.equal(history.points[0].close, 98);
  assert.equal(history.demo, false);
  assert.ok(requests.length > 5);
  await assert.rejects(native.loadIndexSnapshot('http://10.0.2.2:8787'), /配置无效/);
});

test('native cancellation stops source requests promptly and outages return no invented quotes', async t => {
  t.mock.method(global, 'fetch', async (_url, { signal }) => new Promise((_resolve, reject) => {
    if (signal.aborted) reject(new Error('aborted'));
    else signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
  }));
  const native = client(), controller = new AbortController();
  const pending = native.loadIndexSnapshot(source, controller.signal);
  controller.abort();
  await assert.rejects(pending, /暂时无法连接/);
  const stocks = await native.loadStockSnapshot(source, ['AAPL'], controller.signal);
  assert.equal(stocks.quotes.length, 0); assert.equal(stocks.demo, false); assert.equal(stocks.errors.length, 1);
});

test('native indices retain thirteen domestic instruments without overseas connectivity', async t => {
  const feeds = require('./fixtures/index-feeds.cjs');
  t.mock.method(global, 'fetch', async url => {
    if (url.includes('gtimg.cn')) return new Response(feeds.tencent);
    if (url.includes('sinajs.cn')) return new Response(feeds.sina);
    throw new TypeError('Network request failed');
  });
  const snapshot = await client().loadIndexSnapshot(source);
  assert.equal(snapshot.quotes.length, 13); assert.equal(snapshot.demo, false);
  assert.equal(snapshot.quotes.find(q => q.key === 'vix').ts, feeds.chinaTs);
  assert.equal(snapshot.quotes.find(q => q.key === 'ust30').ts, feeds.bondTs);
  for (const key of ['cnnfg', 'btcfg', 'btc', 'usdtrmb', 'usdcrmb']) assert.equal(snapshot.quotes.some(q => q.key === key), false);
});

test('native stocks use reachable domestic quotes with Yahoo blocked and preserve market timestamps', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-07T15:00Z') });
  const { tencentStock, spcx } = require('./fixtures/stock-feeds.cjs');
  const requests = [];
  t.mock.method(global, 'fetch', async url => {
    requests.push(url);
    if (url.includes('qt.gtimg.cn')) return new Response(tencentStock('AAPL') + tencentStock('0700.HK') + spcx);
    throw new Error('HTTP 403');
  });
  const snapshot = await client().loadStockSnapshot(source, ['AAPL', '0700.HK', 'SPCX']);
  assert.equal(snapshot.quotes.length, 3); assert.equal(snapshot.errors.length, 0);
  assert.equal(snapshot.quotes.find(q => q.symbol === 'AAPL').last, 355.58);
  assert.equal(snapshot.quotes.find(q => q.symbol === 'AAPL').ts, Date.parse('2026-11-25T21:00:02Z'));
  assert.equal(snapshot.quotes.find(q => q.symbol === '0700.HK').currency, 'HKD');
  assert.equal(snapshot.quotes.find(q => q.symbol === 'SPCX').last, 137.5);
  assert.equal(snapshot.quotes.find(q => q.symbol === 'SPCX').ts, Date.parse('2026-12-01T21:00:01Z'));
  assert.equal(requests.length, 1); assert.equal(snapshot.demo, false);
});

test('native premarket uses Tencent and Sina only, sends the Referer and preserves the print time', async t => {
  const { tencentTsla, sinaTsla, now: current } = require('./fixtures/extended-stock-feeds.cjs');
  const requests = [];
  t.mock.method(global, 'fetch', async (url, options) => {
    requests.push(url);
    if (url.includes('qt.gtimg.cn')) return new Response(tencentTsla);
    if (url.includes('hq.sinajs.cn')) {
      assert.equal(options.headers.Referer, 'https://finance.sina.com.cn');
      return new Response(sinaTsla);
    }
    assert.fail('Native premarket must not request Yahoo');
  });
  class Clock extends Date { static now() { return current; } }
  const snapshot = await client(URL, Clock).loadStockSnapshot(source, ['TSLA']);
  assert.equal(requests.length, 2); assert.equal(snapshot.errors.length, 0);
  assert.equal(snapshot.quotes[0].last, 376.8334); assert.equal(snapshot.quotes[0].quoteSession, 'pre');
  assert.equal(snapshot.quotes[0].ts, Date.parse('2026-12-07T13:04Z'));
});

test('native history uses reachable NQ, raw stock and VIX sources when Yahoo is blocked', async t => {
  const day = new Date(now - 86400000).toISOString().slice(0,10);
  const [year,month,date] = day.split('-');
  const info=[]; info[2]='AAPL.OQ'; info[35]='USD'; info[56]='GP';
  t.mock.method(global, 'fetch', async url => {
    if(url.includes('stock2.finance.sina.com.cn')) return Response.json([{date:day,close:'20001'}]);
    if(url.includes('web.ifzq.gtimg.cn')) return Response.json({code:0,data:{'usAAPL.OQ':{qt:{'usAAPL.OQ':info},day:[[day,'350','355.58']]}}});
    if(url.includes('cdn.cboe.com')) return new Response(`DATE,OPEN,HIGH,LOW,CLOSE\n${month}/${date}/${year},18,20,17,19`);
    throw new Error('HTTP 403');
  });
  const native=client();
  for(const [kind,id,close] of [['index','ndx',20001],['stock','AAPL',355.58],['index','vix',19]]) {
    const result=await native.loadHistorySnapshot(source,{kind,id,range:'6mo'});
    assert.equal(result.points.at(-1).close,close);assert.equal(result.points.at(-1).date,day);assert.equal(result.demo,false);
    assert.equal(result.points.at(-1).ts,Date.parse(`${day}T00:00Z`));
  }
});

test('native client recovers crypto through free alternatives when CoinGecko is blocked', async t => {
  const feeds = require('./fixtures/index-feeds.cjs');
  const date = new Date(now - 86400000).toISOString().slice(0, 10);
  t.mock.method(global, 'fetch', async url => {
    if (url.includes('gtimg.cn')) return new Response(feeds.tencent);
    if (url.includes('sinajs.cn')) return new Response(feeds.sina);
    if (url.includes('coinlore.net')) return Response.json({ data: [{ id: '90', symbol: 'BTC', nameid: 'bitcoin', price_usd: '60000', percent_change_24h: '1' }], info: { time: ts } });
    if (url.includes('currency-api.pages.dev')) throw new TypeError('mirror unavailable');
    if (url.includes('cdn.jsdelivr.net')) {
      const coin = url.includes('/usdt.') ? 'usdt' : 'usdc';
      return Response.json({ date, [coin]: { cny: coin === 'usdt' ? 6.98 : 7.02 } });
    }
    throw new TypeError('Network request failed');
  });
  // Match RN Libraries/Blob/URL.js: queryless file URLs gain a trailing slash.
  // Request allowlisting must still accept the exact original CDN file path.
  class NativeURL extends URL {
    constructor(input) { super(!input.endsWith('/') && !/[?#]/.test(input) ? `${input}/` : input); }
    get username() { return this.href.includes('/npm/@') ? 'cdn.jsdelivr.net/npm/' : super.username; }
  }
  const snapshot = await client(NativeURL).loadIndexSnapshot(source);
  assert.equal(snapshot.quotes.find(q => q.key === 'btc').last, 60000);
  assert.equal(snapshot.quotes.find(q => q.key === 'usdtrmb').last, 6.98);
  assert.equal(snapshot.quotes.find(q => q.key === 'usdcrmb').last, 7.02);
  assert.equal(snapshot.quotes.find(q => q.key === 'usdtrmb').ts, Date.parse(`${date}T00:00:00Z`));
  assert.equal(snapshot.demo, false);
});
