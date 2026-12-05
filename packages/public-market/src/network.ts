export type PublicJson = Record<string, any>;
export interface PublicTransport {
  // Share learned source health across refreshes on the same client/network.
  sourceScope?: object;
  getJson: (url: string, headers?: Record<string, string>) => Promise<PublicJson>;
  getText: (url: string, headers?: Record<string, string>) => Promise<string>;
}
const publicSourceScope = {};
const hosts = new Set(['qt.gtimg.cn', 'hq.sinajs.cn', 'api.coingecko.com', 'production.dataviz.cnn.io', 'api.alternative.me', 'query1.finance.yahoo.com', 'web.ifzq.gtimg.cn', 'api.coinlore.net', 'www.bitstamp.net', 'api.coinpaprika.com', 'api.exchange.coinbase.com', 'api-pub.bitfinex.com', 'cdn.jsdelivr.net', 'stock2.finance.sina.com.cn', 'vip.stock.finance.sina.com.cn', 'cdn.cboe.com']);

// Shared by fetch and platform-native transports; never broaden this in a client.
export function assertPublicMarketUrl(url: string): void {
  const host = /^https:\/\/([a-z0-9.-]+)(?:[/?][^\s\\#]*)?$/.exec(url)?.[1];
  const currencyHost = host && /^(latest|\d{4}-\d{2}-\d{2})\.currency-api\.pages\.dev$/.test(host);
  if (!host || (!hosts.has(host) && !currencyHost)) throw new Error('Unsupported public market source');
  if (host === 'www.bitstamp.net' && url !== 'https://www.bitstamp.net/api/v2/ticker/btcusd/') throw new Error('Unsupported public market source');
  if (host === 'api.coinpaprika.com' && url !== 'https://api.coinpaprika.com/v1/tickers/btc-bitcoin') throw new Error('Unsupported public market source');
  if (host === 'api.exchange.coinbase.com' && url !== 'https://api.exchange.coinbase.com/products/BTC-USD/ticker') throw new Error('Unsupported public market source');
  if (host === 'api-pub.bitfinex.com' && url !== 'https://api-pub.bitfinex.com/v2/trades/tBTCUSD/hist?limit=1') throw new Error('Unsupported public market source');
  if (host === 'cdn.jsdelivr.net' && !/^https:\/\/cdn\.jsdelivr\.net\/npm\/@fawazahmed0\/currency-api@(latest|\d{4}-\d{2}-\d{2})\/v1\/currencies\/(usdt|usdc)\.min\.json$/.test(url)) throw new Error('Unsupported public market source');
  if (currencyHost && !/^https:\/\/(latest|\d{4}-\d{2}-\d{2})\.currency-api\.pages\.dev\/v1\/currencies\/(usdt|usdc)\.min\.json$/.test(url)) throw new Error('Unsupported public market source');
}

// Portable HTTPS transport. No Node APIs, private adapters, credentials or local
// service addresses belong in this package, which is also bundled into Android.
export function createPublicTransport(signal?: AbortSignal, deadline?: (ms: number) => Promise<never>): PublicTransport {
  async function request<T>(url: string, headers: Record<string, string>, read: (response: Response) => Promise<T>): Promise<T> {
    // Accept only literal HTTPS hostnames and a path/query, with no authority
    // credentials, port, backslash or fragment. RN's partial URL implementation
    // appends slashes and can misread npm's path "@" as authority credentials.
    assertPublicMarketUrl(url);
    const controller = new AbortController(), abort = () => controller.abort();
    if (signal?.aborted) throw Object.assign(new Error('Request aborted'), { name: 'AbortError' });
    signal?.addEventListener('abort', abort);
    const timer = setTimeout(abort, 8000);
    try {
      const work = (async () => {
        const response = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 MarketMonitor/0.1', ...headers }, signal: controller.signal, credentials: 'omit' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return await read(response);
      })();
      return await (deadline ? Promise.race([work, deadline(8000).catch(error => { abort(); throw error; })]) : work);
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
  }
  return {
    sourceScope: publicSourceScope,
    getJson: (url, headers = {}) => request(url, headers, response => response.json()),
    getText: (url, headers = {}) => request(url, headers, response => response.text()),
  };
}
