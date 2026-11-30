import { buildManagedIndexRows, buildStockRows, IndexWatchItem, QuoteMap, StockQuoteMap } from '@market-monitor/core';

export function indexWidgetRows(quotes: QuoteMap, watchlist: IndexWatchItem[], everySec = 60) {
  return buildManagedIndexRows(quotes, watchlist.map(item => item.key), watchlist, everySec).map(row => ({
    id: `index:${row.key}`, name: row.name, price: row.priceText, change: row.changeText,
    unit: row.valueUnit, tone: row.tone, source: row.source, everySec, quote: quotes[row.key] || null,
    freshForMs: row.kind === 'score' || row.source.includes('日度参考') ? 36 * 3600000 : 15 * 60000,
  }));
}
export function stockWidgetRows(quotes: StockQuoteMap, symbols: string[], aliases: Record<string, string>, everySec = 60) {
  return buildStockRows(quotes, symbols, everySec, Date.now(), aliases).map(row => ({
    id: `stock:${row.symbol}`, name: aliases[row.symbol] || row.symbol, price: row.priceText, change: row.changeText,
    unit: row.currency, tone: row.tone, source: row.source, everySec, quote: quotes[row.key] || null,
  }));
}
