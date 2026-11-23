import { formatAge, formatChange, formatPrice, IndexQuote, isStale, JsonTransport, validateApiUrl } from './index';

export const MAX_STOCKS = 20;
export const STOCK_EXAMPLES = ['AAPL', 'MSFT', 'NVDA'] as const;
export interface StockQuote extends IndexQuote {
  symbol: string;
  name: string;
  market: 'US';
  currency: 'USD';
}
export type StockQuoteMap = Record<string, StockQuote>;
export interface StockSnapshot { schemaVersion: 1; quotes: StockQuote[]; everySec: number; demo: boolean; errors: string[] }

export function normalizeStockSymbol(value: unknown): string {
  const symbol = typeof value === 'string' ? value.trim().toUpperCase().replace('.', '-') : '';
  if (!/^[A-Z][A-Z0-9]{0,9}(?:-[A-Z])?$/.test(symbol)) throw new Error('请输入美股代码，如 AAPL、MSFT、BRK.B');
  return symbol;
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
  if (symbols.length >= MAX_STOCKS) throw new Error(`最多关注 ${MAX_STOCKS} 只美股`);
  return [...symbols, symbol];
}
export function parseStockSnapshot(raw: unknown, symbols: readonly string[], now = Date.now()): StockSnapshot {
  const data = raw as Partial<StockSnapshot> & { ok?: boolean } | null;
  if (!data || data.ok !== true || !Array.isArray(data.quotes)) throw new Error('个股行情响应格式不正确');
  const allowed = new Set(normalizeStockWatchlist(symbols)), seen = new Set<string>();
  const quotes: StockQuote[] = [];
  for (const row of data.quotes) {
    if (!row || typeof row.symbol !== 'string' || !allowed.has(row.symbol) || seen.has(row.symbol)) continue;
    if (row.key !== `US:${row.symbol}` || row.market !== 'US' || row.currency !== 'USD') continue;
    if (typeof row.last !== 'number' || !Number.isFinite(row.last) || row.last <= 0) continue;
    if (typeof row.ts !== 'number' || !Number.isFinite(row.ts) || row.ts <= 0 || row.ts > now + 60_000) continue;
    const numeric = (n: unknown) => typeof n === 'number' && Number.isFinite(n) ? n : null;
    seen.add(row.symbol);
    quotes.push({ key: row.key, symbol: row.symbol, name: typeof row.name === 'string' ? row.name.slice(0, 100) : row.symbol,
      market: 'US', currency: 'USD', last: row.last, ts: row.ts, change: numeric(row.change), changePct: numeric(row.changePct),
      source: typeof row.source === 'string' ? row.source.slice(0, 120) : 'market-api' });
  }
  const every = data.everySec;
  return { schemaVersion: 1, quotes, demo: data.demo === true,
    everySec: typeof every === 'number' && Number.isFinite(every) ? Math.max(15, Math.min(3600, every)) : 60,
    errors: Array.isArray(data.errors) ? data.errors.filter((e): e is string => typeof e === 'string').slice(0, MAX_STOCKS).map(e => e.slice(0, 160)) : [] };
}
export function mergeStockQuotes(previous: StockQuoteMap, quotes: readonly StockQuote[], symbols: readonly string[]): StockQuoteMap {
  const result: StockQuoteMap = {};
  for (const symbol of normalizeStockWatchlist(symbols)) {
    const key = `US:${symbol}`;
    if (previous[key]) result[key] = previous[key];
  }
  for (const quote of quotes) {
    if (symbols.includes(quote.symbol) && (!result[quote.key] || quote.ts >= result[quote.key].ts)) result[quote.key] = { ...quote };
  }
  return result;
}
export function buildStockRows(quotes: StockQuoteMap, symbols: readonly string[], everySec = 60, now = Date.now(), aliases: Record<string, string> = {}) {
  const format = { decimals: 2, changeUnit: 'percent' as const, valueUnit: 'USD' };
  return normalizeStockWatchlist(symbols).map(symbol => {
    const key = `US:${symbol}`, quote = quotes[key];
    return { key, symbol, name: aliases[symbol] || quote?.name || symbol, canonicalName: quote?.name || symbol, currency: 'USD', priceText: formatPrice(quote?.last, format),
      changeText: formatChange(quote?.changePct, format), absoluteChangeText: quote?.change == null ? '—' : `${quote.change >= 0 ? '+' : ''}${quote.change.toFixed(2)}`,
      ageText: formatAge(quote?.ts, now), stale: isStale(quote, now, everySec), source: quote?.source || '',
      tone: quote?.changePct == null || quote.changePct === 0 ? 'flat' : quote.changePct > 0 ? 'up' : 'down' };
  });
}
export async function fetchStockSnapshot(baseUrl: string, symbols: readonly string[], transport: JsonTransport): Promise<StockSnapshot> {
  const normalized = normalizeStockWatchlist(symbols);
  if (!normalized.length) return { schemaVersion: 1, quotes: [], everySec: 60, demo: false, errors: [] };
  const raw = await transport(`${validateApiUrl(baseUrl)}/v1/stocks?symbols=${encodeURIComponent(normalized.join(','))}`);
  return parseStockSnapshot(raw, normalized);
}
