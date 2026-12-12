import {
  INDEX_CATALOG, MAX_STOCKS, HistoryRequest, IndexQuote, StockQuote,
  mergeQuotes, mergeStockQuotes, normalizeHistoryRequest, normalizeStockSymbol,
  parseSnapshot, parseStockSnapshot, parseHistorySnapshot,
} from '@market-monitor/core';
import { createPublicTransport, fetchPublicIndices, fetchPublicStocks, fetchPublicHistory } from '@market-monitor/public-market';

interface Env { ASSETS: Fetcher }
interface Dependencies {
  indices: typeof fetchPublicIndices;
  stocks: typeof fetchPublicStocks;
  history: typeof fetchPublicHistory;
  now: () => number;
}
type Snapshot = Record<string, unknown> & { ok: boolean; quotes?: (IndexQuote | StockQuote)[]; points?: unknown[]; errors: string[] };
interface Cached { attempted: number; snapshot: Snapshot }
type QuoteCache = Pick<Cache, 'match' | 'put'>;
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
function json(data: unknown, status = 200) { return Response.json(data, { status, headers }); }
const defaults: Dependencies = { indices: fetchPublicIndices, stocks: fetchPublicStocks, history: fetchPublicHistory, now: Date.now };

// No Node server, credentials, trading routes, paid storage, or background polling.
// Each edge retains snapshots for a day; only upstream timestamps identify quotes.
export function createWorker(overrides: Partial<Dependencies> = {}) {
  const deps = { ...defaults, ...overrides };
  const pending = new Map<string, Promise<Snapshot>>();
  async function snapshot(key: Request, cache: QuoteCache, ttl: number, load: (previous?: Snapshot) => Promise<Snapshot>): Promise<Snapshot> {
    const existing = pending.get(key.url);
    if (existing) return existing;
    const work = (async () => {
      let previous: Cached | undefined;
      try { previous = await (await cache.match(key))?.json<Cached>(); } catch { /* Cache is best effort. */ }
      const now = deps.now();
      if (previous && now - previous.attempted < ttl && now >= previous.attempted) return previous.snapshot;
      let result: Snapshot;
      try {
        result = await load(previous?.snapshot);
      } catch {
        result = previous?.snapshot.ok
          ? { ...previous.snapshot, errors: ['行情源暂不可用，保留最近快照和原始时间'] }
          : { ok: false, schemaVersion: 1, demo: false, everySec: 60, quotes: [], error: '行情源暂不可用，请稍后刷新', errors: ['行情源暂不可用，请稍后刷新'] };
      }
      try {
        await cache.put(key, Response.json({ attempted: now, snapshot: result }, { headers: { 'Cache-Control': 'public, max-age=86400' } }));
      } catch { /* Cache failures must not discard valid upstream data. */ }
      return result;
    })();
    pending.set(key.url, work);
    try { return await work; } finally { pending.delete(key.url); }
  }
  return {
    async fetch(request: Request, env: Env, _ctx?: ExecutionContext, cache: QuoteCache = caches.default): Promise<Response> {
      const url = new URL(request.url), path = url.pathname;
      if (path !== '/health' && !path.startsWith('/v1/')) {
        // Serve only the published asset directory; do not expose source files.
        if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, HEAD' } });
        return env.ASSETS.fetch(request);
      }
      if (request.method !== 'GET') return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET' } });
      if (path === '/health') return json({ ok: true, service: 'market-monitor-cloudflare', provider: 'public-https' });
      if (path === '/v1/indices/catalog') return json({ ok: true, indices: INDEX_CATALOG });
      const transport = createPublicTransport();
      const key = new URL('/__market_cache' + path, url.origin);
      let load: (previous?: Snapshot) => Promise<Snapshot>;
      let ttl = 60000;
      if (path === '/v1/indices') {
        load = async previous => {
          const raw = await deps.indices(transport);
          const fresh = parseSnapshot({ ok: true, ...raw }, deps.now());
          if (!fresh.quotes.length) throw new Error('No quotes');
          const old = previous?.ok ? parseSnapshot(previous, deps.now()).quotes : [];
          const quotes = Object.values(mergeQuotes(mergeQuotes({}, old), fresh.quotes));
          return { ...fresh, ok: true, quotes, errors: raw.errors };
        };
      } else if (path === '/v1/stocks') {
        let symbols: string[];
        try {
          const inputs = (url.searchParams.get('symbols') || '').split(',');
          if (url.searchParams.getAll('symbols').length !== 1 || inputs.length > MAX_STOCKS) throw new Error('symbols');
          symbols = [...new Set(inputs.map(normalizeStockSymbol))].sort();
        } catch { return json({ ok: false, error: '请输入 1–20 个有效美股或港股代码，例如 AAPL,0700.HK' }, 400); }
        key.searchParams.set('symbols', symbols.join(','));
        load = async previous => {
          const fresh = parseStockSnapshot({ ok: true, ...await deps.stocks(symbols, transport) }, symbols, deps.now());
          if (!fresh.quotes.length) throw new Error('No quotes');
          const old = previous?.ok ? parseStockSnapshot(previous, symbols, deps.now()).quotes : [];
          const quotes = Object.values(mergeStockQuotes(mergeStockQuotes({}, old, symbols), fresh.quotes, symbols));
          return { ...fresh, ok: true, quotes };
        };
      } else if (path === '/v1/history') {
        let target: HistoryRequest;
        try {
          if (['kind', 'id', 'range'].some(k => url.searchParams.getAll(k).length !== 1) || url.searchParams.getAll('refresh').length > 1 || (url.searchParams.has('refresh') && url.searchParams.get('refresh') !== '1')) throw new Error('history');
          target = normalizeHistoryRequest(url.searchParams.get('kind'), url.searchParams.get('id'), url.searchParams.get('range'));
        } catch { return json({ ok: false, error: '请指定有效标的与历史区间（1mo、3mo、6mo、1y）' }, 400); }
        key.search = new URLSearchParams({ kind: target.kind, id: target.id, range: target.range }).toString();
        // Bound upstream work even when a public client sends refresh=1 repeatedly.
        ttl = 300000;
        load = async () => {
          const fresh = parseHistorySnapshot({ ok: true, ...await deps.history(target, transport, deps.now()) }, target, deps.now());
          if (!fresh.points.length) throw new Error('No history');
          return { ...fresh, ok: true };
        };
      } else { return json({ ok: false, error: 'not_found' }, 404); }
      if (pending.size >= 100 && !pending.has(key.href)) return json({ ok: false, error: '行情繁忙，请稍后刷新' }, 503);
      const result = await snapshot(new Request(key), cache, ttl, load);
      return json(result, result.ok ? 200 : 503);
    },
  };
}

export default createWorker();
