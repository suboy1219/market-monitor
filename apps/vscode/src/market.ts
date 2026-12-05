import { fetchHistorySnapshot, fetchIndexSnapshot, fetchStockSnapshot, HistoryRequest, HistorySnapshot, normalizeHistoryRequest, normalizeStockWatchlist, parseHistorySnapshot, parseSnapshot, parseStockSnapshot } from '@market-monitor/core';
import { assertPublicMarketUrl, fetchPublicHistory, fetchPublicIndices, fetchPublicStocks, PublicTransport } from '@market-monitor/public-market';

export interface MarketSource { mode: 'public' | 'api'; apiUrl: string }
export function sourceId(source: MarketSource) { return source.mode === 'public' ? 'vscode:public-https:v1' : source.apiUrl; }

// Requests run in the extension host, outside the webview's browser/CORS context.
// Public feeds use the same allowlist, parsers and identity checks as Android.
const sourceScope = {};
export function publicTransport(signal: AbortSignal): PublicTransport {
  async function request(url: string, headers: Record<string, string> = {}) {
    assertPublicMarketUrl(url);
    const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      redirect: 'error', credentials: 'omit', headers: { 'User-Agent': 'Mozilla/5.0 MarketMonitor/0.2', ...headers } });
    if (!response.ok) throw new Error(`行情源 HTTP ${response.status}`);
    return response;
  }
  return { sourceScope,
    getJson: async (url, headers) => (await request(url, headers)).json(),
    getText: async (url, headers) => {
      const response = await request(url, headers);
      const encoding = /^https:\/\/(qt\.gtimg\.cn|hq\.sinajs\.cn)\//.test(url) ? 'gb18030' : 'utf-8';
      return new TextDecoder(encoding).decode(await response.arrayBuffer());
    },
  };
}
async function json(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal, credentials: 'omit', redirect: 'error' });
  if (!response.ok) throw new Error(`行情服务 HTTP ${response.status}`);
  return response.json();
}
export async function loadIndices(source: MarketSource, signal: AbortSignal) {
  if (source.mode === 'api') return fetchIndexSnapshot(source.apiUrl, url => json(url, signal));
  const snapshot = parseSnapshot({ ok: true, ...await fetchPublicIndices(publicTransport(signal), { signal, yahooConcurrency: 2 }) });
  if (!snapshot.quotes.length) throw new Error('暂时无法连接行情数据源，请检查网络后刷新');
  return snapshot;
}
export async function loadStocks(source: MarketSource, symbols: readonly string[], signal: AbortSignal) {
  const normalized = normalizeStockWatchlist(symbols);
  if (source.mode === 'api') return fetchStockSnapshot(source.apiUrl, normalized, url => json(url, signal));
  return parseStockSnapshot({ ok: true, ...await fetchPublicStocks(normalized, publicTransport(signal)) }, normalized);
}
export async function loadHistory(source: MarketSource, request: HistoryRequest, signal: AbortSignal, force = false, cached?: HistorySnapshot) {
  const target = normalizeHistoryRequest(request.kind, request.id, request.range);
  if (source.mode === 'api') return fetchHistorySnapshot(source.apiUrl, target, url => json(`${url}${force ? '&refresh=1' : ''}`, signal));
  return parseHistorySnapshot({ ok: true, ...await fetchPublicHistory(target, publicTransport(signal), Date.now(), { signal, cached }) }, target);
}
