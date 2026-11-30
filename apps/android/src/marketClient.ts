import { fetchHistorySnapshot, fetchIndexSnapshot, fetchStockSnapshot, HistoryRequest, HistorySnapshot } from '@market-monitor/core';

async function json(url: string, signal?: AbortSignal, timeoutMs = 15000) {
  const controller = new AbortController(), abort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`行情服务 HTTP ${response.status}`);
    return await response.json();
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}
export const loadIndexSnapshot = (source: string, signal?: AbortSignal) => fetchIndexSnapshot(source, url => json(url, signal));
export const loadStockSnapshot = (source: string, symbols: readonly string[], signal?: AbortSignal) => fetchStockSnapshot(source, symbols, url => json(url, signal));
export const loadHistorySnapshot = (source: string, request: HistoryRequest, signal?: AbortSignal, force = false, _cached?: HistorySnapshot) => fetchHistorySnapshot(source, request, url => json(`${url}${force ? '&refresh=1' : ''}`, signal, 42000));
