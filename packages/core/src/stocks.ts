import { formatAge, formatChange, formatPrice, IndexQuote, isStale, JsonTransport, validateApiUrl } from './index';

export const MAX_STOCKS = 20;
export const STOCK_EXAMPLES = ['AAPL', 'MSFT', 'NVDA'] as const;
export type StockMarket = 'US' | 'HK';
export interface StockPreset { symbol: string; name: string; market: StockMarket; currency: 'USD' | 'HKD' }
export const STOCK_RECOMMENDATIONS: readonly StockPreset[] = [
  { symbol: 'AAPL', name: '苹果', market: 'US', currency: 'USD' },
  { symbol: 'MSFT', name: '微软', market: 'US', currency: 'USD' },
  { symbol: 'NVDA', name: '英伟达', market: 'US', currency: 'USD' },
  { symbol: 'TSLA', name: '特斯拉', market: 'US', currency: 'USD' },
  { symbol: 'AMZN', name: '亚马逊', market: 'US', currency: 'USD' },
  { symbol: 'GOOGL', name: '谷歌 A 类', market: 'US', currency: 'USD' },
  { symbol: 'META', name: 'Meta', market: 'US', currency: 'USD' },
];
// Keep provider metadata for manually added stocks separate from recommendations.
export const STOCK_CATALOG: readonly StockPreset[] = [
  ...STOCK_RECOMMENDATIONS,
  { symbol: 'BRK-B', name: '伯克希尔 B 类', market: 'US', currency: 'USD' },
  { symbol: 'AMD', name: 'AMD', market: 'US', currency: 'USD' },
  { symbol: 'NFLX', name: '奈飞', market: 'US', currency: 'USD' },
  { symbol: '0700.HK', name: '腾讯控股', market: 'HK', currency: 'HKD' },
  { symbol: '9988.HK', name: '阿里巴巴', market: 'HK', currency: 'HKD' },
  { symbol: '3690.HK', name: '美团', market: 'HK', currency: 'HKD' },
  { symbol: '1810.HK', name: '小米集团', market: 'HK', currency: 'HKD' },
  { symbol: '9618.HK', name: '京东集团', market: 'HK', currency: 'HKD' },
  { symbol: '1024.HK', name: '快手', market: 'HK', currency: 'HKD' },
  { symbol: '1211.HK', name: '比亚迪股份', market: 'HK', currency: 'HKD' },
  { symbol: '0941.HK', name: '中国移动', market: 'HK', currency: 'HKD' },
  { symbol: '1299.HK', name: '友邦保险', market: 'HK', currency: 'HKD' },
  { symbol: '0388.HK', name: '香港交易所', market: 'HK', currency: 'HKD' },
];
export interface StockQuote extends IndexQuote {
  symbol: string;
  name: string;
  market: StockMarket;
  currency: 'USD' | 'HKD';
  quoteSession?: 'regular' | 'pre' | 'post';
}
export type StockQuoteMap = Record<string, StockQuote>;
export interface StockSnapshot { schemaVersion: 1; quotes: StockQuote[]; everySec: number; demo: boolean; errors: string[] }

export function normalizeStockSymbol(value: unknown): string {
  const text = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (/^\d{1,5}(?:\.HK)?$/.test(text) && Number.parseInt(text, 10) > 0) return `${String(Number.parseInt(text, 10)).padStart(4, '0')}.HK`;
  const symbol = text.replace('.', '-');
  if (!/^[A-Z][A-Z0-9]{0,9}(?:-[A-Z])?$/.test(symbol)) throw new Error('请输入美股或港股代码，如 AAPL、BRK.B、0700.HK');
  return symbol;
}
export function stockIdentity(value: unknown) {
  const symbol = normalizeStockSymbol(value);
  const market: StockMarket = symbol.endsWith('.HK') ? 'HK' : 'US';
  const currency: 'USD' | 'HKD' = market === 'HK' ? 'HKD' : 'USD';
  return { symbol, key: `${market}:${symbol}`, market, currency };
}
export function normalizeStockWatchlist(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const symbols: string[] = [];
  for (const item of value) {
    try { const symbol = normalizeStockSymbol(item); if (!symbols.includes(symbol)) symbols.push(symbol); } catch { /* Drop corrupt saved entries. */ }
    if (symbols.length === MAX_STOCKS) break;
  }
  return symbols;
}
export function addStock(value: unknown, input: unknown): string[] {
  const symbols = normalizeStockWatchlist(value), symbol = normalizeStockSymbol(input);
  if (symbols.includes(symbol)) throw new Error(`${symbol} 已在自选中`);
  if (symbols.length >= MAX_STOCKS) throw new Error(`最多关注 ${MAX_STOCKS} 只股票`);
  return [...symbols, symbol];
}
export function parseStockSnapshot(raw: unknown, symbols: readonly string[], now = Date.now()): StockSnapshot {
  const data = raw as Partial<StockSnapshot> & { ok?: boolean } | null;
  if (!data || data.ok !== true || !Array.isArray(data.quotes)) throw new Error('个股行情响应格式不正确');
  const allowed = new Set(normalizeStockWatchlist(symbols)), seen = new Set<string>();
  const quotes: StockQuote[] = [];
  for (const row of data.quotes) {
    if (!row || typeof row.symbol !== 'string' || !allowed.has(row.symbol) || seen.has(row.symbol)) continue;
    const identity = stockIdentity(row.symbol);
    if (identity.symbol !== row.symbol || row.key !== identity.key || row.market !== identity.market || row.currency !== identity.currency) continue;
    if (typeof row.last !== 'number' || !Number.isFinite(row.last) || row.last <= 0) continue;
    if (typeof row.ts !== 'number' || !Number.isFinite(row.ts) || row.ts <= 0 || row.ts > now + 60_000) continue;
    if (row.quoteSession !== undefined && !['regular', 'pre', 'post'].includes(row.quoteSession)) continue;
    if (identity.market === 'HK' && row.quoteSession && row.quoteSession !== 'regular') continue;
    const numeric = (n: unknown) => typeof n === 'number' && Number.isFinite(n) ? n : null;
    seen.add(row.symbol);
    quotes.push({ key: row.key, symbol: row.symbol, name: typeof row.name === 'string' ? row.name.slice(0, 100) : row.symbol,
      market: identity.market, currency: identity.currency, last: row.last, ts: row.ts, change: numeric(row.change), changePct: numeric(row.changePct),
      source: typeof row.source === 'string' ? row.source.slice(0, 120) : 'market-api',
      ...(row.quoteSession ? { quoteSession: row.quoteSession } : {}) });
  }
  const every = data.everySec;
  return { schemaVersion: 1, quotes, demo: data.demo === true,
    everySec: typeof every === 'number' && Number.isFinite(every) ? Math.max(15, Math.min(3600, every)) : 60,
    errors: Array.isArray(data.errors) ? data.errors.filter((e): e is string => typeof e === 'string').slice(0, MAX_STOCKS).map(e => e.slice(0, 160)) : [] };
}
export function mergeStockQuotes(previous: StockQuoteMap, quotes: readonly StockQuote[], symbols: readonly string[]): StockQuoteMap {
  const result: StockQuoteMap = {};
  for (const symbol of normalizeStockWatchlist(symbols)) {
    const { key } = stockIdentity(symbol);
    if (previous[key]) result[key] = previous[key];
  }
  for (const quote of quotes) {
    if (symbols.includes(quote.symbol) && (!result[quote.key] || quote.ts >= result[quote.key].ts)) result[quote.key] = { ...quote };
  }
  return result;
}
export function buildStockRows(quotes: StockQuoteMap, symbols: readonly string[], everySec = 60, now = Date.now(), aliases: Record<string, string> = {}) {
  return normalizeStockWatchlist(symbols).map(symbol => {
    const { key, market, currency } = stockIdentity(symbol), quote = quotes[key];
    const decimals = market === 'HK' ? 3 : 2;
    const format = { decimals, changeUnit: 'percent' as const, valueUnit: currency };
    const presetName = STOCK_CATALOG.find(item => item.symbol === symbol)?.name || symbol;
    return { key, symbol, market, name: aliases[symbol] || quote?.name || presetName, canonicalName: quote?.name || presetName, currency, priceText: formatPrice(quote?.last, format),
      changeText: formatChange(quote?.changePct, format), absoluteChangeText: quote?.change == null ? '—' : `${quote.change >= 0 ? '+' : ''}${quote.change.toFixed(decimals)}`,
      ageText: formatAge(quote?.ts, now), stale: isStale(quote, now, everySec), source: quote?.source || '',
      quoteSessionText: !quote ? '暂无报价' : quote.quoteSession === 'pre' ? '盘前报价' : quote.quoteSession === 'post' ? '盘后报价' : '常规时段报价',
      tone: quote?.changePct == null || quote.changePct === 0 ? 'flat' : quote.changePct > 0 ? 'up' : 'down' };
  });
}
export async function fetchStockSnapshot(baseUrl: string, symbols: readonly string[], transport: JsonTransport): Promise<StockSnapshot> {
  const normalized = normalizeStockWatchlist(symbols);
  if (!normalized.length) return { schemaVersion: 1, quotes: [], everySec: 60, demo: false, errors: [] };
  const raw = await transport(`${validateApiUrl(baseUrl)}/v1/stocks?symbols=${encodeURIComponent(normalized.join(','))}`);
  return parseStockSnapshot(raw, normalized);
}
