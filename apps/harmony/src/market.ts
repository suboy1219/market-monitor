import { buildRows, DEFAULT_INDEX_KEYS, INDEX_CATALOG, mergeQuotes, normalizeEnabled, parseSnapshot, QuoteMap } from '@market-monitor/core';
import { assertPublicMarketUrl as assertSourceUrl, fetchPublicIndices } from '@market-monitor/public-market';

// Keep dynamic TS inside a generated ES module. ArkTS exchanges explicit models
// and JSON strings rather than importing the shared TS's dynamic types.
export type RequestText = (url: string, headersJson: string) => Promise<string>;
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
  quotes: QuoteMap;
  everySec: number;
}

function readState(saved: string): IndexState {
  if (!saved) return { version: 1, source: 'harmony:public-https:v1', enabled: [...DEFAULT_INDEX_KEYS], quotes: {}, everySec: 60 };
  const raw = JSON.parse(saved);
  if (!raw || raw.version !== 1 || raw.source !== 'harmony:public-https:v1' || !Array.isArray(raw.enabled) || !raw.quotes || typeof raw.quotes !== 'object' || Array.isArray(raw.quotes)) {
    throw new Error('本地行情记录格式不正确，请保留数据后检查');
  }
  const snapshot = parseSnapshot({ ok: true, quotes: Object.values(raw.quotes), everySec: raw.everySec });
  return { version: 1, source: 'harmony:public-https:v1', enabled: normalizeEnabled(raw.enabled), quotes: mergeQuotes({}, snapshot.quotes), everySec: snapshot.everySec };
}

export function restoreIndexState(saved: string): string { return JSON.stringify(readState(saved)); }
export function indexRowsJson(saved: string, now = Date.now()): string {
  const state = readState(saved);
  return JSON.stringify(buildRows(state.quotes, state.enabled, state.everySec, now).filter(row => row.enabled).map(row => {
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
  return JSON.stringify(state);
}
export async function loadIndices(request: RequestText): Promise<string> {
  async function getText(url: string, headers: Record<string, string> = {}): Promise<string> {
    assertPublicMarketUrl(url);
    return request(url, JSON.stringify({ Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 MarketMonitor/0.1 HarmonyOS', ...headers }));
  }
  const result = await fetchPublicIndices({ getText, getJson: async (url, headers) => JSON.parse(await getText(url, headers)) }, { yahooConcurrency: 2 });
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
  return missing.length ? `本次未取得：${missing.map(def => def.name).join('、')}；已有报价保留原时间。` : '';
}
// Wrap rather than re-export: generated .d.ts must resolve without npm packages
// in the independent DevEco project.
export function assertPublicMarketUrl(url: string): void { assertSourceUrl(url); }
