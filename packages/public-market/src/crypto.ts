import { IndexQuote, mergeQuotes, parseSnapshot, QuoteMap } from '@market-monitor/core';
import { PublicJson, PublicTransport } from './network';

function numeric(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}

function price(key: string, last: unknown, pct: unknown, ts: number, source: string): IndexQuote[] {
  const value = numeric(last), changePct = numeric(pct);
  if (value === null) return [];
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

export async function fetchPublicCrypto(transport: PublicTransport): Promise<IndexQuote[]> {
  let quotes: QuoteMap = {};
  async function collect(work: () => Promise<IndexQuote[]>) {
    try {
      const rows = await work();
      quotes = mergeQuotes(quotes, rows);
    }
    catch { /* Independent sources may fail without discarding successful coins. */ }
  }
  async function daily(coin: 'usdt' | 'usdc'): Promise<IndexQuote[]> {
    const urls = [
      `https://latest.currency-api.pages.dev/v1/currencies/${coin}.min.json`,
      `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${coin}.min.json`,
    ];
    for (const url of urls) {
      try {
        const rows = parseDailyStablecoin(await transport.getJson(url), coin);
        if (rows.length) return rows;
      } catch { /* The provider documents both mirrors; retain their source dates. */ }
    }
    return [];
  }
  // Start reachable alternatives immediately. A blocked CoinGecko request must
  // not consume the fallback's request budget. Merge by original source time.
  await Promise.all([
    collect(async () => parseCoinLoreBitcoin(await transport.getJson('https://api.coinlore.net/api/tickers/?start=0&limit=1'))),
    collect(async () => parseCoinGecko(await transport.getJson('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,tether,usd-coin&vs_currencies=usd,cny&include_24hr_change=true&include_last_updated_at=true&precision=full'))),
    collect(() => daily('usdt')),
    collect(() => daily('usdc')),
  ]);
  return Object.values(quotes);
}
