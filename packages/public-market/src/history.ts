import { HistoryPoint, HistoryRequest, HistorySnapshot, historyStart } from '@market-monitor/core';
import { createPublicTransport, PublicTransport } from './network';
import { parseYahooStock } from './stocks';
import { buildHistorySnapshot } from './historyBuilder';
import { fetchAlternateHistory, HistorySourceOptions } from './historySources';
export { buildHistorySnapshot } from './historyBuilder';

export type HistoryProvider = (request: HistoryRequest) => Promise<HistorySnapshot>;
type Json = Record<string, any>;
const DAY = 86400000;
// Preserve the exact market instrument. In particular ^VIX is spot, NQ=F is a
// future, and ^TYX is a yield. Stablecoins never use a USD/CNY substitute.
const yahooIndices: Record<string, [string, string]> = {
  vix: ['^VIX', 'INDEX'], ndx: ['NQ=F', 'FUTURE'], gold: ['GC=F', 'FUTURE'], oil: ['CL=F', 'FUTURE'],
  dxy: ['DX-Y.NYB', 'INDEX'], ust30: ['^TYX', 'INDEX'], hkdcny: ['HKDCNY=X', 'CURRENCY'],
  hsi: ['^HSI', 'INDEX'], hscei: ['^HSCE', 'INDEX'],
  sp500: ['^GSPC', 'INDEX'], dji: ['^DJI', 'INDEX'], ixic: ['^IXIC', 'INDEX'],
};
function dayInZone(ts: number, zone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(ts);
  const part = (type: string) => parts.find(p => p.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function parseYahooHistory(request: HistoryRequest, raw: Json, now = Date.now()): HistorySnapshot {
  const chart = raw.chart?.result?.[0], meta = chart?.meta;
  const expected = request.kind === 'stock' ? [request.id, 'EQUITY'] : yahooIndices[request.id];
  if (!expected || meta?.symbol !== expected[0] || meta?.instrumentType !== expected[1]) throw new Error('History identity mismatch');
  if (request.kind === 'stock') parseYahooStock(request.id, raw); // Also checks currency and exchange.
  if (request.id === 'ust30' && meta.currency !== 'USD') throw new Error('Yield identity mismatch');
  const timestamps = chart.timestamp, closes = chart.indicators?.quote?.[0]?.close;
  if (!Array.isArray(timestamps) || !Array.isArray(closes) || typeof meta.exchangeTimezoneName !== 'string') throw new Error('Missing daily history');
  const values: Omit<HistoryPoint, 'change'>[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const ts = timestamps[i] * 1000, close = closes[i];
    if (typeof timestamps[i] !== 'number' || typeof close !== 'number' || !Number.isFinite(ts) || ts <= 0 || ts > now) continue;
    const date = dayInZone(ts, meta.exchangeTimezoneName);
    // Yahoo's last daily candle can be live; never label it as a completed close.
    const regular = meta.currentTradingPeriod?.regular;
    if (regular?.end * 1000 > now && date === dayInZone(regular.start * 1000, meta.exchangeTimezoneName)) continue;
    values.push({ date, ts, close });
  }
  return buildHistorySnapshot(request, values, `Yahoo ${expected[0]} · ${request.kind === 'stock' ? '日线未复权收盘' : '日线收盘'} · ${meta.exchangeTimezoneName}`, false, now);
}

export async function fetchPublicHistory(request: HistoryRequest, load: PublicTransport | PublicTransport['getJson'] = createPublicTransport(), now = Date.now(), options: HistorySourceOptions = {}): Promise<HistorySnapshot> {
  const transport: PublicTransport = typeof load === 'function' ? { getJson: load, getText: async () => { throw new Error('Text transport not provided'); } } : load;
  const loadJson = transport.getJson;
  let alternativeError: unknown;
  try {
    const alternative = await fetchAlternateHistory(request, transport, now, options);
    if (alternative) return alternative;
  } catch (error) { alternativeError = error; }
  const start = historyStart(request.range, now) - 7 * DAY;
  if (request.kind === 'index' && ['btc', 'usdtrmb', 'usdcrmb'].includes(request.id)) {
    const [coin, currency] = request.id === 'btc' ? ['bitcoin', 'usd'] : [request.id === 'usdtrmb' ? 'tether' : 'usd-coin', 'cny'];
    const days = Math.min(365, Math.ceil((now - start) / DAY));
    const data = await loadJson(`https://api.coingecko.com/api/v3/coins/${coin}/market_chart?vs_currency=${currency}&days=${days}&interval=daily&precision=full`);
    if (!Array.isArray(data.prices)) throw new Error('Missing crypto history');
    // Daily samples at 00:00 UTC are observations, not exchange closing prices.
    const values = data.prices.filter((row: any) => Array.isArray(row) && typeof row[0] === 'number' && row[0] % DAY === 0)
      .map((row: any) => ({ ts: row[0], close: row[1], date: new Date(row[0]).toISOString().slice(0, 10) }));
    return buildHistorySnapshot(request, values, `CoinGecko ${coin} · ${currency.toUpperCase()} · 每日 00:00 UTC 采样`, false, now);
  }
  if (request.kind === 'index' && request.id === 'btcfg') {
    const data = await loadJson(`https://api.alternative.me/fng/?limit=${Math.ceil((now - start) / DAY) + 1}&format=json`);
    if (!Array.isArray(data.data)) throw new Error('Missing sentiment history');
    return buildHistorySnapshot(request, data.data.map((row: any) => ({ ts: Number(row.timestamp) * 1000, close: Number(row.value),
      date: new Date(Number(row.timestamp) * 1000).toISOString().slice(0, 10) })), 'Alternative.me · 日度情绪分 · UTC', false, now);
  }
  if (request.kind === 'index' && request.id === 'cnnfg') {
    const data = await loadJson(`https://production.dataviz.cnn.io/index/fearandgreed/graphdata/${new Date(start).toISOString().slice(0, 10)}`, {
      Origin: 'https://www.cnn.com', Referer: 'https://www.cnn.com/markets/fear-and-greed' });
    const rows = data.fear_and_greed_historical?.data;
    if (!Array.isArray(rows)) throw new Error('Missing sentiment history');
    // CNN labels its completed daily records with UTC-midnight dates. The extra
    // live point has an intraday timestamp and must not replace a daily record.
    const values = rows.filter((row: any) => typeof row.x === 'number' && row.x > 0 && row.x % DAY === 0)
      .map((row: any) => ({ ts: row.x, close: row.y, date: new Date(row.x).toISOString().slice(0, 10) }));
    return buildHistorySnapshot(request, values, 'CNN · 日度情绪分 · 源日期 UTC', false, now);
  }
  const symbol = request.kind === 'stock' ? request.id : yahooIndices[request.id]?.[0];
  if (!symbol) throw alternativeError || new Error('No matching history instrument');
  const data = await loadJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&period1=${Math.floor(start / 1000)}&period2=${Math.floor(now / 1000)}`);
  return parseYahooHistory(request, data, now);
}
