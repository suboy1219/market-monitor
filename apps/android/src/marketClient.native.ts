import { HistoryRequest, HistorySnapshot, normalizeHistoryRequest, normalizeStockWatchlist, parseHistorySnapshot, parseSnapshot, parseStockSnapshot } from '@market-monitor/core';
import { createPublicTransport, fetchPublicHistory, fetchPublicIndices, fetchPublicStocks } from '@market-monitor/public-market';

// Native requests go directly to public HTTPS feeds. The source string only
// identifies local caches; it is never used as a network service address.
async function direct<T>(source: string, signal: AbortSignal | undefined, work: (transport: ReturnType<typeof createPublicTransport>, signal: AbortSignal) => Promise<T>, timeoutMs = 18000, deadline?: (ms: number) => Promise<never>): Promise<T> {
  if (source !== 'native:public-https:v1') throw new Error('行情来源配置无效');
  const controller = new AbortController(), abort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, timeoutMs);
  try {
    const pending = work(createPublicTransport(controller.signal, deadline), controller.signal);
    return await (deadline ? Promise.race([pending, deadline(timeoutMs).catch(error => { abort(); throw error; })]) : pending);
  }
  finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}
export async function loadIndexSnapshot(source: string, signal?: AbortSignal, deadline?: (ms: number) => Promise<never>) {
  return direct(source, signal, async (transport, requestSignal) => {
    const result = await fetchPublicIndices(transport, { signal: requestSignal, yahooConcurrency: 2 });
    const snapshot = parseSnapshot({ ok: true, ...result });
    if (!snapshot.quotes.length) throw new Error('暂时无法连接行情数据源，请检查网络后刷新。');
    return snapshot;
  }, 18000, deadline);
}
export async function loadStockSnapshot(source: string, symbols: readonly string[], signal?: AbortSignal, deadline?: (ms: number) => Promise<never>) {
  const normalized = normalizeStockWatchlist(symbols);
  return direct(source, signal, async transport => parseStockSnapshot({ ok: true, ...await fetchPublicStocks(normalized, transport) }, normalized), 18000, deadline);
}
export async function loadHistorySnapshot(source: string, request: HistoryRequest, signal?: AbortSignal, _force = false, cached?: HistorySnapshot) {
  const target = normalizeHistoryRequest(request.kind, request.id, request.range);
  return direct(source, signal, async (transport, requestSignal) => {
    try { return parseHistorySnapshot({ ok: true, ...await fetchPublicHistory(target, transport, Date.now(), { signal: requestSignal, cached }) }, target); }
    catch { throw new Error('暂未取得该标的的历史数据，请稍后重试。'); }
  }, 42000);
}
