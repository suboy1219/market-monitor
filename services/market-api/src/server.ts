import { createServer, Server } from 'node:http';
import { INDEX_CATALOG, MAX_STOCKS, mergeQuotes, normalizeStockSymbol, stockIdentity, parseStockSnapshot, QuoteMap, StockQuoteMap } from '@market-monitor/core';
import { fetchProvider, ProviderResult } from './providers';
import { fetchStockProvider, StockProvider } from './stocks';

export function createMarketServer(provider: () => Promise<ProviderResult> = fetchProvider, stockProvider: StockProvider = fetchStockProvider): { server: Server; close: () => void } {
  let quotes: QuoteMap = {}, lastAttempt = 0, lastSuccess = 0;
  let everySec = 60, demo = false, pending: Promise<void> | undefined;
  let errors: string[] = [];
  let stockQuotes: StockQuoteMap = {}, stockDemo = false;
  const stockAttempts = new Map<string, number>(), stockPending = new Map<string, Promise<void>>();
  const stockErrors = new Map<string, string[]>();
  async function refreshStocks(symbols: string[]): Promise<void> {
    const due = symbols.filter(symbol => !stockPending.has(symbol) && Date.now() - (stockAttempts.get(symbol) || 0) >= 60000);
    if (due.length) {
      for (const symbol of due) stockAttempts.set(symbol, Date.now());
      const work = Promise.resolve().then(async () => {
        try {
          const result = await stockProvider(due);
          const validated = parseStockSnapshot({ ok: true, ...result }, due);
          if (result.demo !== stockDemo) { stockQuotes = {}; stockErrors.clear(); stockDemo = result.demo; }
          for (const symbol of due) {
            const key = stockIdentity(symbol).key, quote = validated.quotes.find(row => row.symbol === symbol);
            if (quote && (!stockQuotes[key] || quote.ts >= stockQuotes[key].ts)) stockQuotes[key] = quote;
            const symbolErrors = validated.errors.filter(message => message.startsWith(`${symbol} `));
            stockErrors.set(symbol, symbolErrors.length ? symbolErrors : quote ? [] : [`${symbol} 暂无报价，请稍后刷新`]);
          }
        } catch {
          for (const symbol of due) stockErrors.set(symbol, [`${symbol} 行情源暂不可用，保留最近快照`]);
        } finally {
          for (const symbol of due) stockPending.delete(symbol);
          // Bound local cache growth when users try many different symbols.
          for (const symbol of stockAttempts.keys()) {
            if (stockAttempts.size <= 200) break;
            if (!stockPending.has(symbol)) { stockAttempts.delete(symbol); stockErrors.delete(symbol); delete stockQuotes[stockIdentity(symbol).key]; }
          }
        }
      });
      for (const symbol of due) stockPending.set(symbol, work);
    }
    await Promise.all(symbols.map(symbol => stockPending.get(symbol)));
  }
  async function refresh(): Promise<void> {
    if (pending) return pending;
    if (Date.now() - lastAttempt < everySec * 1000) return;
    lastAttempt = Date.now();
    pending = (async () => {
      try {
        const result = await provider();
        if (!result.quotes.length) throw new Error('no quotes');
        quotes = mergeQuotes(result.demo !== demo ? {} : quotes, result.quotes);
        everySec = result.everySec; demo = result.demo; errors = result.errors;
        lastSuccess = Date.now();
      } catch { errors = ['行情源暂不可用，保留最近快照']; }
    })().finally(() => { pending = undefined; });
    return pending;
  }
  const server = createServer(async (req, res) => {
    const requestUrl = new URL(req.url || '/', 'http://localhost'), path = requestUrl.pathname;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method !== 'GET') { res.writeHead(405, { Allow: 'GET' }); res.end(JSON.stringify({ error: 'method_not_allowed' })); return; }
    if (path === '/health') { res.end(JSON.stringify({ ok: true, service: 'market-monitor', lastSuccess, count: Object.keys(quotes).length })); return; }
    if (path === '/v1/indices/catalog') { res.end(JSON.stringify({ ok: true, indices: INDEX_CATALOG })); return; }
    if (path === '/v1/stocks') {
      let symbols: string[];
      try {
        const inputs = (requestUrl.searchParams.get('symbols') || '').split(',');
        if (!inputs.length || inputs.length > MAX_STOCKS || requestUrl.searchParams.getAll('symbols').length !== 1) throw new Error('invalid symbols');
        symbols = [...new Set(inputs.map(normalizeStockSymbol))];
      } catch { res.writeHead(400); res.end(JSON.stringify({ error: '请输入 1–20 个有效美股或港股代码，例如 AAPL,0700.HK' })); return; }
      const cold = symbols.some(symbol => !stockQuotes[stockIdentity(symbol).key]);
      if (cold) await refreshStocks(symbols); else void refreshStocks(symbols);
      const available = symbols.map(symbol => stockQuotes[stockIdentity(symbol).key]).filter(Boolean);
      // Empty or partial results still carry per-symbol errors; clients retain original timestamps.
      res.end(JSON.stringify({ ok: true, schemaVersion: 1, quotes: available, everySec: 60, demo: stockDemo,
        errors: [...new Set(symbols.flatMap(symbol => stockErrors.get(symbol) || []))] }));
      return;
    }
    if (path !== '/v1/indices') { res.writeHead(404); res.end(JSON.stringify({ error: 'not_found' })); return; }
    if (!Object.keys(quotes).length) await refresh(); else void refresh();
    const available = Object.values(quotes);
    res.writeHead(available.length ? 200 : 503);
    res.end(JSON.stringify({ ok: available.length > 0, schemaVersion: 1, quotes: available, everySec, demo, errors, lastSuccess }));
  });
  const timer = setInterval(() => { void refresh(); }, 15000);
  timer.unref();
  return { server, close: () => { clearInterval(timer); server.close(); } };
}

if (require.main === module) {
  const host = process.env.HOST || '127.0.0.1', port = Number(process.env.PORT || 8787);
  const app = createMarketServer();
  app.server.listen(port, host, () => { console.log(`Market Monitor API: http://${host}:${port} (${process.env.MARKET_PROVIDER || 'development'})`); });
  process.once('SIGINT', app.close);
  process.once('SIGTERM', app.close);
}
