import { IndexQuote, isStale, parseSnapshot } from '@market-monitor/core';
import { PublicJson, PublicTransport } from './network';
import { QuoteSource, QuoteSourceSelector } from './sourceSelection';

function numeric(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}

function price(key: string, last: unknown, pct: unknown, ts: number, source: string): IndexQuote[] {
  const value = numeric(last), changePct = numeric(pct);
  if (value === null || value <= 0) return [];
  const change = changePct === null || changePct <= -100 ? null : value - value / (1 + changePct / 100);
  return parseSnapshot({ ok: true, quotes: [{ key, last: value, change, changePct, ts, source }] }).quotes;
}

export function parseCoinLoreBitcoin(data: PublicJson): IndexQuote[] {
  const row = Array.isArray(data.data) ? data.data.find((item: PublicJson) => item?.id === '90' && item.symbol === 'BTC' && item.nameid === 'bitcoin') : null;
  // info.time is the provider's aggregate snapshot time, not a trade timestamp.
  const stamp = numeric(data.info?.time);
  if (!row || stamp === null) return [];
  return price('btc', row.price_usd, row.percent_change_24h, stamp * 1000, 'CoinLore BTC/USD · 聚合报价 · 源快照时间');
}

// The fixed endpoint is the BTC/USD spot market, never a USDT pair or future.
export function parseBitstampBitcoin(data: PublicJson): IndexQuote[] {
  const stamp = numeric(data.timestamp);
  if (stamp === null || data.market_type !== 'SPOT') return [];
  return price('btc', data.last, data.percent_change_24, stamp * 1000, 'Bitstamp BTC/USD · 现货 · 源快照时间');
}

export function parseCoinPaprikaBitcoin(data: PublicJson): IndexQuote[] {
  if (data.id !== 'btc-bitcoin' || data.symbol !== 'BTC' || typeof data.last_updated !== 'string' || !/Z$/.test(data.last_updated)) return [];
  const stamp = Date.parse(data.last_updated);
  if (!Number.isFinite(stamp)) return [];
  return price('btc', data.quotes?.USD?.price, data.quotes?.USD?.percent_change_24h, stamp, 'CoinPaprika BTC/USD · 聚合报价 · 源快照时间');
}

export function parseCoinbaseBitcoin(data: PublicJson): IndexQuote[] {
  if (typeof data.time !== 'string' || !/Z$/.test(data.time) || numeric(data.trade_id) === null) return [];
  const stamp = Date.parse(data.time);
  if (!Number.isFinite(stamp)) return [];
  // This endpoint supplies no 24h change. Do not borrow it from another venue.
  return price('btc', data.price, null, stamp, 'Coinbase BTC/USD · 现货 · 成交时间');
}

export function parseBitfinexBitcoin(data: PublicJson): IndexQuote[] {
  const trade = Array.isArray(data) && data.length === 1 ? data[0] : null;
  if (!Array.isArray(trade) || trade.length !== 4 || typeof trade[1] !== 'number') return [];
  return price('btc', trade[3], null, trade[1], 'Bitfinex BTC/USD · 现货 · 成交时间');
}

export function parseDailyStablecoin(data: PublicJson, coin: 'usdt' | 'usdc'): IndexQuote[] {
  if (typeof data.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) return [];
  const ts = Date.parse(`${data.date}T00:00:00Z`);
  if (!Number.isFinite(ts) || new Date(ts).toISOString().slice(0, 10) !== data.date) return [];
  // Read each stablecoin's own CNY field. Never use the USD base, a peg of 1,
  // or an unrelated fiat rate when a coin is missing. Only a source date exists.
  return price(coin === 'usdt' ? 'usdtrmb' : 'usdcrmb', data[coin]?.cny, null, ts,
    `Currency API ${coin.toUpperCase()}/CNY · 日度参考价（非实时） · ${data.date} UTC`);
}

function parseCoinGecko(data: PublicJson): IndexQuote[] {
  return ([['btc', 'bitcoin', 'usd'], ['usdtrmb', 'tether', 'cny'], ['usdcrmb', 'usd-coin', 'cny']] as const).flatMap(([key, coin, currency]) => {
    const row = data[coin], stamp = numeric(row?.last_updated_at);
    return stamp === null ? [] : price(key, row?.[currency], row?.[`${currency}_24h_change`], stamp * 1000, `CoinGecko ${currency.toUpperCase()}`);
  });
}

interface CryptoSelection { btc: QuoteSourceSelector; usdt: QuoteSourceSelector; usdc: QuoteSourceSelector }
const selections = new WeakMap<object, CryptoSelection>();
function selectionFor(scope?: object): CryptoSelection {
  let selection = scope ? selections.get(scope) : undefined;
  if (!selection) {
    selection = { btc: new QuoteSourceSelector(), usdt: new QuoteSourceSelector(), usdc: new QuoteSourceSelector() };
    if (scope) selections.set(scope, selection);
  }
  return selection;
}
export function cryptoSourceHealthJson(scope: object): string {
  const selection = selections.get(scope);
  return JSON.stringify(selection ? { btc: selection.btc.report(), usdt: selection.usdt.report(), usdc: selection.usdc.report() } : {});
}

export async function fetchPublicCrypto(transport: PublicTransport): Promise<IndexQuote[]> {
  const selection = selectionFor(transport.sourceScope);
  // A cold probe shares the multi-coin request; warm refreshes do not start it
  // when a faster, healthy source has already been established for every coin.
  let gecko: Promise<IndexQuote[]> | undefined;
  const geckoQuote = (key: string) => {
    gecko ??= transport.getJson('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,tether,usd-coin&vs_currencies=usd,cny&include_24hr_change=true&include_last_updated_at=true&precision=full').then(parseCoinGecko);
    return gecko.then(rows => rows.find(row => row.key === key));
  };
  const source = (id: string, url: string, parse: (data: PublicJson) => IndexQuote[]): QuoteSource => ({ id,
    load: async () => parse(await transport.getJson(url))[0] });
  const bitcoin = selection.btc.select([
    { id: 'coingecko', load: () => geckoQuote('btc') },
    source('coinlore', 'https://api.coinlore.net/api/tickers/?start=0&limit=1', parseCoinLoreBitcoin),
    source('bitstamp', 'https://www.bitstamp.net/api/v2/ticker/btcusd/', parseBitstampBitcoin),
    source('coinpaprika', 'https://api.coinpaprika.com/v1/tickers/btc-bitcoin', parseCoinPaprikaBitcoin),
    source('coinbase', 'https://api.exchange.coinbase.com/products/BTC-USD/ticker', parseCoinbaseBitcoin),
    source('bitfinex', 'https://api-pub.bitfinex.com/v2/trades/tBTCUSD/hist?limit=1', parseBitfinexBitcoin),
  ], quote => isStale(quote) ? 0 : 1);
  const daily = (coin: 'usdt' | 'usdc') => selection[coin].select([
    { id: 'coingecko', load: () => geckoQuote(coin === 'usdt' ? 'usdtrmb' : 'usdcrmb') },
    source('currency-pages', `https://latest.currency-api.pages.dev/v1/currencies/${coin}.min.json`, data => parseDailyStablecoin(data, coin)),
    source('currency-jsdelivr', `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${coin}.min.json`, data => parseDailyStablecoin(data, coin)),
  ], quote => {
    // A live own-CNY quote outranks a daily reference. Daily publication can
    // legitimately lag one UTC day; its source date remains explicit in the UI.
    if (!quote.source.startsWith('Currency API')) return isStale(quote) ? 0 : 2;
    return quote.ts >= Math.floor(Date.now() / 86400000) * 86400000 - 86400000 ? 1 : 0;
  });
  return (await Promise.all([bitcoin, daily('usdt'), daily('usdc')])).filter((quote): quote is IndexQuote => !!quote);
}
