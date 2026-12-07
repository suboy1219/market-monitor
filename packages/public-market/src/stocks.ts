import { normalizeStockSymbol, parseStockSnapshot, stockIdentity, stockSession, STOCK_CATALOG, StockQuote } from '@market-monitor/core';
import { createPublicTransport, PublicTransport } from './network';
import { tencentEquityCode, tencentStockCode, tencentStockFields } from './tencentStocks';
import { parseSinaExtendedStocks, sinaStockCode } from './extendedStocks';
export { parseSinaExtendedStocks } from './extendedStocks';
export interface PublicStockResult { quotes: StockQuote[]; everySec: number; demo: boolean; errors: string[] }

const usExchanges = new Set(['NMS', 'NGM', 'NCM', 'NYQ', 'ASE', 'PCX', 'BTS']);
const knownStocks = new Map(STOCK_CATALOG.map(item => [item.symbol, item]));

function sourceTime(value: string, us: boolean): number {
  const local = value.replace(/\//g, '-').replace(' ', 'T');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(local)) throw new Error('Missing stock source time');
  const clock = local.slice(11);
  // Reject pre/post-market records. The short closing-report window includes
  // delayed closing prints, rather than substituting extended-session prices.
  if (clock < '09:30:00' || clock > (us ? '16:05:00' : '16:15:00')) throw new Error('Outside regular stock session');
  if (!us) {
    const ts = Date.parse(`${local}+08:00`);
    if (Number.isFinite(ts) && new Date(ts + 8 * 3600000).toISOString().slice(0, 19) === local) return ts;
  } else {
    const format = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    for (const offset of ['-04:00', '-05:00']) {
      const ts = Date.parse(`${local}${offset}`);
      if (!Number.isFinite(ts)) continue;
      const parts = format.formatToParts(ts), part = (type: string) => parts.find(p => p.type === type)?.value;
      const observed = `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}:${part('second')}`;
      if (observed === local) return ts;
    }
  }
  throw new Error('Invalid stock source time');
}

export function parseTencentStocks(text: string, symbols: readonly string[], now = Date.now()): StockQuote[] {
  const quotes: StockQuote[] = [];
  for (const symbol of symbols) {
    const identity = stockIdentity(symbol), us = identity.market === 'US';
    const fields = tencentStockFields(text, symbol);
    if (!fields || fields[0] !== (us ? '200' : '100')) continue;
    const last = Number(fields[3]), previous = Number(fields[4]);
    if (!fields[3] || !Number.isFinite(last) || last <= 0) continue;
    const ref = fields[4] && Number.isFinite(previous) && previous > 0 ? previous : null;
    try {
      tencentEquityCode(symbol, fields);
      const sourceName = fields[1]?.includes('\ufffd') ? (us ? fields[46] : '') : fields[1];
      quotes.push(...parseStockSnapshot({ ok: true, quotes: [{ ...identity, name: knownStocks.get(symbol)?.name || sourceName || symbol, last,
        change: ref === null ? null : last - ref, changePct: ref === null ? null : (last / ref - 1) * 100,
        ts: sourceTime(fields[30] || '', us), source: `Tencent ${fields[2]} · ${identity.currency} · 源时间 ${us ? 'America/New_York' : 'UTC+8'}` }] }, [symbol], now).quotes);
    } catch { /* A malformed row cannot discard another equity or invent a time. */ }
  }
  return quotes;
}

export function parseYahooStock(symbol: string, raw: Record<string, any>, now = Date.now()): StockQuote {
  const identity = stockIdentity(symbol);
  const meta = raw.chart?.result?.[0]?.meta;
  const exchangeMatches = identity.market === 'HK' ? meta?.exchangeName === 'HKG' : usExchanges.has(meta?.exchangeName);
  if (!meta || meta.symbol !== identity.symbol || meta.currency !== identity.currency || meta.instrumentType !== 'EQUITY' || !exchangeMatches) {
    throw new Error('Not a supported US/HK equity');
  }
  const last = meta.regularMarketPrice, previous = meta.chartPreviousClose ?? meta.previousClose;
  if (typeof last !== 'number' || !Number.isFinite(last) || last <= 0 || typeof meta.regularMarketTime !== 'number') throw new Error('Missing stock quote');
  const ref = typeof previous === 'number' && Number.isFinite(previous) && previous > 0 ? previous : null;
  const regular: StockQuote = { ...identity, name: meta.longName || meta.shortName || identity.symbol, last,
    change: ref === null ? null : last - ref, changePct: ref === null ? null : (last / ref - 1) * 100,
    ts: meta.regularMarketTime * 1000, source: `Yahoo ${meta.exchangeName} · 常规交易时段` };
  // Untimed preMarketPrice/postMarketPrice/fulldayPrice are deliberately ignored.
  // Only an actual newer intraday print inside the source's session is eligible.
  const chart = raw.chart.result[0], times = chart.timestamp, closes = chart.indicators?.quote?.[0]?.close;
  if (identity.market !== 'US' || meta.dataGranularity !== '1m' || !Array.isArray(times) || !Array.isArray(closes)) return regular;
  let best = regular;
  for (let i = 0; i < times.length; i++) {
    const ts = typeof times[i] === 'number' ? times[i] * 1000 : NaN, price = closes[i];
    if (!Number.isFinite(ts) || ts <= best.ts || ts > now + 60000 || typeof price !== 'number' || !Number.isFinite(price) || price <= 0) continue;
    for (const session of ['pre', 'post'] as const) {
      const period = meta.currentTradingPeriod?.[session];
      if (typeof period?.start !== 'number' || typeof period?.end !== 'number' || ts < period.start * 1000 || ts >= period.end * 1000) continue;
      // The regular close must precede this extended session. A stale premarket
      // bar must never replace a regular-session quote or use yesterday's move.
      if (session === 'pre' && regular.ts >= period.start * 1000) continue;
      if (session === 'post') {
        const regularPeriod = meta.currentTradingPeriod?.regular;
        if (typeof regularPeriod?.start !== 'number' || regular.ts < regularPeriod.start * 1000 || regular.ts > period.start * 1000 + 5 * 60000) continue;
      }
      best = { ...regular, last: price, change: price - last, changePct: (price / last - 1) * 100, ts, quoteSession: session,
        source: `Yahoo ${meta.exchangeName} · ${session === 'pre' ? '盘前' : '盘后'} · 分钟行情` };
    }
  }
  return best;
}

export async function fetchPublicStocks(symbols: readonly string[], transport: PublicTransport = createPublicTransport(), now = Date.now()): Promise<PublicStockResult> {
  const normalized = [...new Set(symbols.map(symbol => normalizeStockSymbol(symbol)))];
  const quotes: StockQuote[] = [], errors: string[] = [];
  if (normalized.length) {
    try { quotes.push(...parseTencentStocks(await transport.getText(`https://qt.gtimg.cn/q=${normalized.map(tencentStockCode).join(',')}`), normalized, now)); }
    catch { /* Keep Yahoo as a per-symbol fallback when the domestic feed fails. */ }
  }
  const extended = stockSession('US', now).phase !== 'regular';
  const usQuotes = quotes.filter(quote => quote.market === 'US');
  if (extended && usQuotes.length) {
    try {
      const text = await transport.getText(`https://hq.sinajs.cn/list=${usQuotes.map(quote => sinaStockCode(quote.symbol)).join(',')}`, { Referer: 'https://finance.sina.com.cn' });
      for (const quote of parseSinaExtendedStocks(text, usQuotes, now)) quotes[quotes.findIndex(row => row.symbol === quote.symbol)] = quote;
    } catch { /* Domestic extended source failed; retain verified regular prices. */ }
  }
  // Keep the domestic path independent of Yahoo reachability. If only the
  // extended feed fails, retain and label the domestic regular close instead
  // of adding a blocked overseas request for every stock on every refresh.
  const pending = normalized.filter(symbol => !quotes.some(quote => quote.symbol === symbol));
  await Promise.all(Array.from({ length: Math.min(2, pending.length) }, async () => {
    while (pending.length) {
      const symbol = normalizeStockSymbol(pending.shift());
      try {
        const raw = await transport.getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1m&range=1d&includePrePost=true`);
        const result = parseStockSnapshot({ ok: true, quotes: [parseYahooStock(symbol, raw, now)] }, [symbol], now);
        if (!result.quotes.length) throw new Error('Invalid stock timestamp');
        const quote = result.quotes[0], index = quotes.findIndex(row => row.symbol === symbol);
        if (index < 0) quotes.push(quote);
        else if (quote.ts > quotes[index].ts) quotes[index] = quote;
      } catch { if (!quotes.some(quote => quote.symbol === symbol)) errors.push(`${symbol} 行情源暂不可用，请稍后刷新`); }
    }
  }));
  if (['pre', 'post'].includes(stockSession('US', now).phase)) {
    const phase = stockSession('US', now).phase;
    for (const quote of quotes) {
      if (quote.market === 'US' && quote.quoteSession !== phase) errors.push(`${quote.symbol} 暂未取得${phase === 'pre' ? '盘前' : '盘后'}报价，保留${quote.quoteSession === 'pre' ? '盘前' : quote.quoteSession === 'post' ? '盘后' : '常规时段'}源记录`);
    }
  }
  return { quotes, errors, everySec: 60, demo: false };
}
