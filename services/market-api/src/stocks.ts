import { normalizeStockSymbol, parseStockSnapshot, StockQuote } from '@market-monitor/core';
import { getJson } from './providers';

export interface StockProviderResult { quotes: StockQuote[]; everySec: number; demo: boolean; errors: string[] }
export type StockProvider = (symbols: readonly string[]) => Promise<StockProviderResult>;
const samples: Record<string, [string, number, number]> = {
  AAPL: ['Apple', 230.5, 1.25], MSFT: ['Microsoft', 425.2, -0.68], NVDA: ['NVIDIA', 138.4, 2.31],
  TSLA: ['Tesla', 315.6, -1.12], AMZN: ['Amazon', 205.3, 0.84], GOOGL: ['Alphabet', 175.8, 0.42],
  META: ['Meta Platforms', 580.1, 1.08], 'BRK-B': ['Berkshire Hathaway Class B', 465.2, -0.25],
  AMD: ['Advanced Micro Devices', 145.7, 1.45], NFLX: ['Netflix', 890.2, -0.37],
};
const usExchanges = new Set(['NMS', 'NGM', 'NCM', 'NYQ', 'ASE', 'PCX', 'BTS']);

export function parseYahooStock(symbol: string, raw: Record<string, any>): StockQuote {
  const meta = raw.chart?.result?.[0]?.meta;
  if (!meta || meta.symbol !== symbol || meta.currency !== 'USD' || meta.instrumentType !== 'EQUITY' || !usExchanges.has(meta.exchangeName)) {
    throw new Error('Not a supported US equity');
  }
  const last = meta.regularMarketPrice, previous = meta.chartPreviousClose ?? meta.previousClose;
  if (typeof last !== 'number' || !Number.isFinite(last) || last <= 0 || typeof meta.regularMarketTime !== 'number') throw new Error('Missing stock quote');
  const ref = typeof previous === 'number' && Number.isFinite(previous) && previous > 0 ? previous : null;
  return { key: `US:${symbol}`, symbol, name: meta.longName || meta.shortName || symbol, market: 'US', currency: 'USD', last,
    change: ref === null ? null : last - ref, changePct: ref === null ? null : (last / ref - 1) * 100,
    ts: meta.regularMarketTime * 1000, source: `Yahoo ${meta.exchangeName} · 常规交易时段` };
}

export async function fetchStockProvider(symbols: readonly string[], env: NodeJS.ProcessEnv = process.env, loadJson = getJson): Promise<StockProviderResult> {
  const mode = env.MARKET_PROVIDER || 'development', demo = mode === 'demo';
  const quotes: StockQuote[] = [], errors: string[] = [];
  if (!['demo', 'development'].includes(mode)) return { quotes, errors: ['当前行情模式未配置美股数据源'], everySec: 60, demo: false };
  // Bounded concurrency; quotes always retain the upstream regularMarketTime.
  const pending = [...symbols];
  await Promise.all(Array.from({ length: Math.min(4, pending.length) }, async () => {
    while (pending.length) {
      const symbol = normalizeStockSymbol(pending.shift());
      try {
        if (demo) {
          const sample = Object.prototype.hasOwnProperty.call(samples, symbol) ? samples[symbol] : null;
          if (!sample) { errors.push(`${symbol} 暂无演示数据，可试用 AAPL、MSFT、NVDA`); continue; }
          const [name, last, pct] = sample;
          quotes.push({ key: `US:${symbol}`, symbol, name, market: 'US', currency: 'USD', last, changePct: pct,
            change: last - last / (1 + pct / 100), ts: Date.now(), source: '演示数据 · 非真实行情' });
        } else {
          const raw = await loadJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`);
          const result = parseStockSnapshot({ ok: true, quotes: [parseYahooStock(symbol, raw)] }, [symbol]);
          if (!result.quotes.length) throw new Error('Invalid stock timestamp');
          quotes.push(result.quotes[0]);
        }
      } catch { errors.push(`${symbol} 暂无报价，请检查代码或稍后刷新`); }
    }
  }));
  return { quotes, errors, everySec: 60, demo };
}
