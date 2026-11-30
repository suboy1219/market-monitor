import { INDEX_CATALOG, IndexQuote, parseSnapshot } from '@market-monitor/core';

type Json = Record<string, any>;
export interface ProviderResult { quotes: IndexQuote[]; errors: string[]; everySec: number; demo: boolean }
const UA = 'Mozilla/5.0 MarketMonitor/0.1';
export async function getJson(url: string, headers: Record<string, string> = {}): Promise<Json> {
  const response = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': UA, ...headers }, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json() as Promise<Json>;
}
export { parseTencentQuotes, parseSinaQuotes } from '@market-monitor/public-market';
import { createPublicTransport, fetchPublicIndices } from '@market-monitor/public-market';

export async function fetchProvider(env: NodeJS.ProcessEnv = process.env): Promise<ProviderResult> {
  const mode = env.MARKET_PROVIDER || 'development';
  if (mode === 'demo') {
    const values = [18.2, 47, 23450, 95000, 52, 2750, 103.25, 69.4, 4.75, 0.9258, 7.2058, 7.2041, 24000, 5200, 8700, 6000, 44000, 19500];
    return { demo: true, everySec: 60, errors: [], quotes: INDEX_CATALOG.map((def, i) => ({
      key: def.key, last: values[i], change: null, changePct: i % 2 ? -0.42 : 0.63, ts: Date.now(), source: '演示数据 · 非真实行情' })) };
  }
  if (mode === 'cpg') {
    if (!env.CPG_INDEX_URL || !env.CPG_READ_KEY) throw new Error('CPG_INDEX_URL and CPG_READ_KEY are required');
    const url = new URL(env.CPG_INDEX_URL);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('CPG_INDEX_URL must be HTTPS without credentials');
    const data = await getJson(url.toString(), { 'X-Etf-Note-Key': env.CPG_READ_KEY });
    const snapshot = parseSnapshot(data);
    return { quotes: snapshot.quotes, everySec: snapshot.everySec, demo: false, errors: [] };
  }
  if (mode !== 'development') throw new Error('Unsupported MARKET_PROVIDER');
  return fetchPublicIndices({ ...createPublicTransport(), getJson });
}
