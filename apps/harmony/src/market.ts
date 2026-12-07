import { buildRows, DEFAULT_INDEX_KEYS, INDEX_CATALOG, isStale, mergeQuotes, moveWatchItem, normalizeEnabled, normalizeIndexWatchlist, parseSnapshot, QuoteMap } from '@market-monitor/core';
import { addStock, buildStockRows, MAX_STOCKS, mergeStockQuotes, normalizeStockWatchlist, parseStockSnapshot, STOCK_RECOMMENDATIONS, stockIdentity, stockSession, StockQuoteMap } from '@market-monitor/core';
import { assertPublicMarketUrl as assertSourceUrl, cryptoSourceHealthJson, fetchPublicIndices, fetchPublicStocks } from '@market-monitor/public-market';

// Keep dynamic TS inside a generated ES module. ArkTS exchanges explicit models
// and JSON strings rather than importing the shared TS's dynamic types.
export type RequestText = (url: string, headersJson: string) => Promise<string>;
const publicSourceScope = {};
export function sourceHealthJson(): string { return cryptoSourceHealthJson(publicSourceScope); }

// Quote refreshes and sorting may finish in either order. Run each change
// against the last committed document so neither can overwrite the other.
export class SavedMarketState {
  private tail: Promise<void> = Promise.resolve();
  constructor(private value: string) {}
  read(): string { return this.value; }
  update(change: (saved: string) => string, persist: (next: string, previous: string) => Promise<void>): Promise<string> {
    const result = this.tail.then(async () => {
      const previous = this.value, next = change(previous);
      await persist(next, previous);
      this.value = next;
      return next;
    });
    this.tail = result.then(() => {}, () => {});
    return result;
  }
}
export interface IndexRow {
  key: string;
  name: string;
  price: string;
  change: string;
  unit: string;
  source: string;
  sourceTime: string;
  stale: boolean;
  tone: string;
}
export interface IndexChoice { key: string; name: string; description: string; enabled: boolean }
interface IndexState {
  version: 1;
  source: 'harmony:public-https:v1';
  enabled: string[];
  order: string[];
  quotes: QuoteMap;
  everySec: number;
}

function readState(saved: string): IndexState {
  if (!saved) return { version: 1, source: 'harmony:public-https:v1', enabled: [...DEFAULT_INDEX_KEYS], order: [...DEFAULT_INDEX_KEYS], quotes: {}, everySec: 60 };
  const raw = JSON.parse(saved);
  if (!raw || raw.version !== 1 || raw.source !== 'harmony:public-https:v1' || !Array.isArray(raw.enabled) || !raw.quotes || typeof raw.quotes !== 'object' || Array.isArray(raw.quotes)) {
    throw new Error('本地行情记录格式不正确，请保留数据后检查');
  }
  const snapshot = parseSnapshot({ ok: true, quotes: Object.values(raw.quotes), everySec: raw.everySec });
  const enabled = normalizeEnabled(raw.enabled);
  const order = normalizeIndexWatchlist(Array.isArray(raw.order) ? raw.order : raw.enabled).map(item => item.key).filter(key => enabled.includes(key));
  for (const key of enabled) if (!order.includes(key)) order.push(key);
  return { version: 1, source: 'harmony:public-https:v1', enabled, order, quotes: mergeQuotes({}, snapshot.quotes), everySec: snapshot.everySec };
}

export function restoreIndexState(saved: string): string { return JSON.stringify(readState(saved)); }
export function indexRowsJson(saved: string, now = Date.now()): string {
  const state = readState(saved);
  const rows = buildRows(state.quotes, state.enabled, state.everySec, now);
  return JSON.stringify(state.order.map(key => rows.find(row => row.key === key)!).map(row => {
    const quote = state.quotes[row.key];
    return { key: row.key, name: row.name, price: row.priceText, change: row.changeText,
      unit: row.valueUnit === '%' ? '' : row.valueUnit, source: row.source,
      sourceTime: quote ? `${new Date(quote.ts + 8 * 3600000).toISOString().slice(0, 19).replace('T', ' ')} UTC+8` : '暂无数据',
      stale: row.stale, tone: row.tone } satisfies IndexRow;
  }));
}
export function indexChoicesJson(saved: string): string {
  const state = readState(saved);
  return JSON.stringify(INDEX_CATALOG.map(def => ({ key: def.key, name: def.name, description: def.description, enabled: state.enabled.includes(def.key) } satisfies IndexChoice)));
}
export function toggleIndex(saved: string, key: string): string {
  if (!INDEX_CATALOG.some(def => def.key === key)) throw new Error('不支持的标的');
  const state = readState(saved);
  state.enabled = normalizeEnabled(state.enabled.includes(key) ? state.enabled.filter(item => item !== key) : [...state.enabled, key]);
  state.order = state.order.filter(item => state.enabled.includes(item));
  if (state.enabled.includes(key) && !state.order.includes(key)) state.order.push(key);
  return JSON.stringify(state);
}
export function moveIndexInState(saved: string, source: string, target: string): string {
  const state = readState(saved);
  state.order = moveWatchItem(state.order, source, target, key => key);
  return JSON.stringify(state);
}
export async function loadIndices(request: RequestText): Promise<string> {
  async function getText(url: string, headers: Record<string, string> = {}): Promise<string> {
    assertPublicMarketUrl(url);
    return request(url, JSON.stringify({ Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 MarketMonitor/0.1 HarmonyOS', ...headers }));
  }
  const result = await fetchPublicIndices({ sourceScope: publicSourceScope, getText, getJson: async (url, headers) => JSON.parse(await getText(url, headers)) }, { yahooConcurrency: 2 });
  if (!result.quotes.length) throw new Error('暂未取得行情，请检查网络后刷新；已有报价保留原时间。');
  return JSON.stringify({ ok: true, ...result });
}
export function mergeIndexState(saved: string, snapshotJson: string): string {
  const state = readState(saved), snapshot = parseSnapshot(JSON.parse(snapshotJson));
  if (snapshot.demo || !snapshot.quotes.length) throw new Error('未取得有效的真实行情');
  state.quotes = mergeQuotes(state.quotes, snapshot.quotes);
  state.everySec = snapshot.everySec;
  return JSON.stringify(state);
}
export function missingIndices(saved: string, snapshotJson: string): string {
  const state = readState(saved), snapshot = parseSnapshot(JSON.parse(snapshotJson));
  const missing = INDEX_CATALOG.filter(def => state.enabled.includes(def.key) && !snapshot.quotes.some(quote => quote.key === def.key));
  const notices = missing.length ? [`本次未取得：${missing.map(def => def.name).join('、')}；已有报价保留原时间。`] : [];
  const bitcoin = snapshot.quotes.find(quote => quote.key === 'btc');
  if (state.enabled.includes('btc') && bitcoin && isStale(bitcoin)) notices.push('比特币备用源仍未提供新报价，保留原始源时间。');
  return notices.join(' ');
}
// Wrap rather than re-export: generated .d.ts must resolve without npm packages
// in the independent DevEco project.
export function assertPublicMarketUrl(url: string): void { assertSourceUrl(url); }

// Use the app's available area rather than the physical display, so narrow
// split-screen windows return to tabs even on a landscape tablet.
export function useDualPane(width: number, height: number): boolean {
  return Number.isFinite(width) && Number.isFinite(height) && height > 0 && width >= 840 && width > height;
}

export interface StockRow extends IndexRow { symbol: string; market: string; absoluteChange: string; session: string; quoteSession: string }
export interface StockChoice { symbol: string; name: string; market: string; enabled: boolean }
interface StockState {
  version: 1;
  source: 'harmony:public-stocks:v1';
  symbols: string[];
  quotes: StockQuoteMap;
  everySec: number;
}
function readStockState(saved: string): StockState {
  if (!saved) return { version: 1, source: 'harmony:public-stocks:v1', symbols: [], quotes: {}, everySec: 60 };
  const raw = JSON.parse(saved);
  if (!raw || raw.version !== 1 || raw.source !== 'harmony:public-stocks:v1' || !Array.isArray(raw.symbols) || !raw.quotes || typeof raw.quotes !== 'object' || Array.isArray(raw.quotes)) {
    throw new Error('本地个股记录格式不正确，请保留数据后检查');
  }
  const symbols = normalizeStockWatchlist(raw.symbols);
  const snapshot = parseStockSnapshot({ ok: true, quotes: Object.values(raw.quotes), everySec: raw.everySec }, symbols);
  return { version: 1, source: 'harmony:public-stocks:v1', symbols, quotes: mergeStockQuotes({}, snapshot.quotes, symbols), everySec: snapshot.everySec };
}
export function restoreStockState(saved: string): string { return JSON.stringify(readStockState(saved)); }
export function stockRowsJson(saved: string, now = Date.now()): string {
  const state = readStockState(saved);
  return JSON.stringify(buildStockRows(state.quotes, state.symbols, state.everySec, now).map(row => {
    const quote = state.quotes[row.key];
    return { key: row.key, symbol: row.symbol, market: row.market, name: row.name, price: row.priceText,
      session: `${stockSession(row.market, now).label} · 时段参考`,
      quoteSession: row.quoteSessionText,
      change: row.changeText, absoluteChange: row.absoluteChangeText, unit: row.currency, source: row.source,
      sourceTime: quote ? `${new Date(quote.ts + 8 * 3600000).toISOString().slice(0, 19).replace('T', ' ')} UTC+8` : '暂无数据',
      stale: row.stale, tone: row.tone } satisfies StockRow;
  }));
}
export function stockChoicesJson(saved: string): string {
  const state = readStockState(saved);
  return JSON.stringify(STOCK_RECOMMENDATIONS.map(item => ({ symbol: item.symbol, name: item.name, market: item.market, enabled: state.symbols.includes(item.symbol) } satisfies StockChoice)));
}
export function addStockToState(saved: string, input: string): string {
  const state = readStockState(saved);
  state.symbols = addStock(state.symbols, input);
  return JSON.stringify(state);
}
export function removeStockFromState(saved: string, symbol: string): string {
  const state = readStockState(saved);
  state.symbols = state.symbols.filter(item => item !== stockIdentity(symbol).symbol);
  state.quotes = mergeStockQuotes(state.quotes, [], state.symbols);
  return JSON.stringify(state);
}
export function moveStockInState(saved: string, source: string, target: string): string {
  const state = readStockState(saved);
  state.symbols = moveWatchItem(state.symbols, source, target, symbol => symbol);
  return JSON.stringify(state);
}
export function stockLimit(): number { return MAX_STOCKS; }
export async function loadStocks(saved: string, request: RequestText, now = Date.now()): Promise<string> {
  const state = readStockState(saved);
  const getText = (url: string, headers: Record<string, string> = {}) => {
    assertPublicMarketUrl(url);
    return request(url, JSON.stringify({ Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 MarketMonitor/0.1 HarmonyOS', ...headers }));
  };
  const result = await fetchPublicStocks(state.symbols, { getText, getJson: async (url, headers) => JSON.parse(await getText(url, headers)) }, now);
  if (state.symbols.length && !result.quotes.length) throw new Error('暂未取得个股行情，请稍后刷新；已有报价保留原时间。');
  return JSON.stringify({ ok: true, ...result });
}
export function mergeStockState(saved: string, snapshotJson: string): string {
  const state = readStockState(saved), snapshot = parseStockSnapshot(JSON.parse(snapshotJson), state.symbols);
  if (snapshot.demo || !snapshot.quotes.length) throw new Error('未取得有效的真实个股行情');
  state.quotes = mergeStockQuotes(state.quotes, snapshot.quotes, state.symbols);
  state.everySec = snapshot.everySec;
  return JSON.stringify(state);
}
export function missingStocks(saved: string, snapshotJson: string): string {
  const state = readStockState(saved), snapshot = parseStockSnapshot(JSON.parse(snapshotJson), state.symbols);
  const missing = state.symbols.filter(symbol => !snapshot.quotes.some(quote => quote.symbol === symbol));
  return [...snapshot.errors, ...(missing.length ? [`本次未取得：${missing.join('、')}；已有报价保留原时间。`] : [])].join('；');
}
