import { HistoryPoint, HistoryRequest, HistorySnapshot, historyInstrument } from '@market-monitor/core';
import { buildHistorySnapshot, createPublicTransport, fetchPublicHistory, PublicTransport } from '@market-monitor/public-market';
import { fetchProvider } from './providers';
import { fetchStockProvider } from './stocks';
export { parseYahooHistory } from '@market-monitor/public-market';
export type HistoryProvider = (request: HistoryRequest) => Promise<HistorySnapshot>;
const DAY = 86400000;

export async function fetchHistoryProvider(request: HistoryRequest, env: NodeJS.ProcessEnv = process.env, loadJson?: PublicTransport['getJson'], now = Date.now()): Promise<HistorySnapshot> {
  const mode = env.MARKET_PROVIDER || 'development';
  if (mode === 'demo') {
    const quote = request.kind === 'index'
      ? (await fetchProvider({ MARKET_PROVIDER: 'demo' })).quotes.find(q => q.key === request.id)
      : (await fetchStockProvider([request.id], { MARKET_PROVIDER: 'demo' })).quotes[0];
    if (!quote) throw new Error('No demo history for this instrument');
    const def = historyInstrument(request), seed = [...request.id].reduce((sum, char) => sum + char.charCodeAt(0), 0);
    const values: Omit<HistoryPoint, 'change'>[] = [], end = Math.floor(now / DAY) * DAY;
    for (let ts = end - 400 * DAY; ts < end; ts += DAY) {
      const day = new Date(ts).getUTCDay();
      if (def.kind !== 'crypto' && def.kind !== 'score' && !['usdtrmb', 'usdcrmb'].includes(request.id) && (day === 0 || day === 6)) continue;
      const n = ts / DAY, movement = Math.sin(n / 17 + seed) * 0.09 + Math.sin(n / 3 + seed) * 0.025;
      const close = def.kind === 'score' ? Math.max(0, Math.min(100, 50 + movement * 280)) : quote.last * (1 + movement);
      values.push({ date: new Date(ts).toISOString().slice(0, 10), ts, close: Number(close.toFixed(def.decimals)) });
    }
    return buildHistorySnapshot(request, values, '演示数据 · 虚拟历史，非真实行情', true, now);
  }
  if (mode !== 'development') throw new Error('History provider not configured');
  return fetchPublicHistory(request, loadJson || createPublicTransport(), now);
}
