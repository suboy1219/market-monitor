import { HistoryPoint, HistoryRequest, HistorySnapshot, STOCK_CATALOG, historyStart } from '@market-monitor/core';
import { buildHistorySnapshot } from './historyBuilder';
import { PublicTransport } from './network';
import { parseDailyStablecoin } from './crypto';
import { tencentEquityCode, tencentHistoryCodes, tencentStockCode, tencentStockFields } from './tencentStocks';

const DAY = 86400000;
type Value = Omit<HistoryPoint, 'change'>;
export interface HistorySourceOptions { signal?: AbortSignal; cached?: HistorySnapshot }
const futures: Record<string, string> = { ndx: 'NQ', gold: 'GC', oil: 'CL' };
const indices: Record<string, string> = { hsi: 'hkHSI', hstech: 'hkHSTECH', hscei: 'hkHSCEI', sp500: 'us.INX', dji: 'us.DJI', ixic: 'us.IXIC' };
function validDate(date: unknown): date is string {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
}
function dated(date: unknown, close: unknown, offset = 'Z'): Value | null {
  if (!validDate(date) || close === '' || close === null || close === undefined) return null;
  const price = Number(close);
  return Number.isFinite(price) ? { date, ts: Date.parse(`${date}T00:00:00${offset}`), close: price } : null;
}
function recent(values: Value[]): Value[] { return values.sort((a, b) => a.date.localeCompare(b.date)).slice(-800); }

export function parseSinaFutureHistory(request: HistoryRequest, raw: unknown, now = Date.now()): HistorySnapshot {
  const symbol = futures[request.id];
  if (request.kind !== 'index' || !symbol || !Array.isArray(raw)) throw new Error('Futures history identity mismatch');
  const today = new Date(now).toISOString().slice(0, 10), values: Value[] = [];
  for (const row of raw) {
    // The upstream labels a trading date and includes a changing current bar.
    // Only completed earlier dates are used; no spot NDX or receipt time fallback.
    const value = dated(row?.date, row?.close);
    if (value && value.date < today) values.push(value);
  }
  return buildHistorySnapshot(request, recent(values), `Sina ${symbol} 连续期货 · 日线收盘 · 源日期（不含当日未完成日线）`, false, now);
}

function stockCode(symbol: string): string | null {
  if (!STOCK_CATALOG.some(item => item.symbol === symbol)) return null;
  return symbol.endsWith('.HK') ? `hk${symbol.slice(0, -3).padStart(5, '0')}` : `us${symbol.replace('-', '.')}${symbol === 'BRK-B' ? '.N' : '.OQ'}`;
}
export function parseTencentHistory(request: HistoryRequest, raw: Record<string, any>, now = Date.now()): HistorySnapshot {
  const code = request.kind === 'stock' ? tencentHistoryCodes(request.id).find(candidate => raw.data?.[candidate]) : indices[request.id];
  const item = code && raw.data?.[code], info = code && item?.qt?.[code];
  const expected = code?.startsWith('hk') ? code.slice(2) : code?.slice(2);
  if (!code || raw.code !== 0 || info?.[2] !== expected || !Array.isArray(item?.day)) throw new Error('Tencent history identity mismatch');
  const hk = code.startsWith('hk');
  if (request.kind === 'stock' && info[hk ? 75 : 35] !== (hk ? 'HKD' : 'USD')) throw new Error('History currency mismatch');
  if (request.kind === 'stock' && tencentEquityCode(request.id, info) !== code) throw new Error('Tencent history identity mismatch');
  const values: Value[] = [];
  for (const row of item.day) {
    const value = Array.isArray(row) ? dated(row[0], row[2], hk ? '+08:00' : 'Z') : null;
    if (!value) continue;
    // Use dates from raw, unadjusted day bars. Reject qfqday/hfqday rather than
    // relabeling adjusted equity prices as unadjusted. Allow only finished bars.
    if (Date.parse(`${value.date}T${hk ? '16:10:00+08:00' : '22:00:00Z'}`) > now) continue;
    values.push(value);
  }
  return buildHistorySnapshot(request, recent(values), `Tencent ${code.slice(2)} · ${request.kind === 'stock' ? '日线未复权收盘' : '现货指数日线收盘'} · 源日期 ${hk ? 'UTC+8' : '美东'}`, false, now);
}

export function parseVixHistory(request: HistoryRequest, text: string, now = Date.now()): HistorySnapshot {
  if (request.kind !== 'index' || request.id !== 'vix' || !text.trimStart().startsWith('DATE,OPEN,HIGH,LOW,CLOSE')) throw new Error('Cboe VIX history identity mismatch');
  const values: Value[] = [];
  for (const line of text.trim().split(/\r?\n/).slice(1)) {
    const [date, , , , close] = line.split(','), parts = date?.split('/');
    const value = parts?.length === 3 ? dated(`${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`, close) : null;
    if (value && value.date < new Date(now).toISOString().slice(0, 10)) values.push(value);
  }
  return buildHistorySnapshot(request, recent(values), 'Cboe VIX 现货指数 · 官方日线收盘 · 美东源日期', false, now);
}

export function parseTreasuryHistory(request: HistoryRequest, text: string, now = Date.now()): HistorySnapshot {
  if (request.kind !== 'index' || request.id !== 'ust30' || !text.trimStart().startsWith('DATE,TYX')) throw new Error('Cboe yield history identity mismatch');
  const values: Value[] = [];
  for (const line of text.trim().split(/\r?\n/).slice(1)) {
    const [date, raw] = line.split(','), parts = date?.split('/');
    // The Cboe CSV's TYX index level is ten times the percentage yield.
    // Convert to the app's yield-in-percent unit; never use a bond price.
    const value = parts?.length === 3 && raw ? dated(`${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`, Number(raw) / 10) : null;
    if (value && value.date < new Date(now).toISOString().slice(0, 10)) values.push(value);
  }
  return buildHistorySnapshot(request, recent(values), 'Cboe TYX · 30年美债收益率 %（原指数值 ÷ 10） · 美东源日期', false, now);
}

export function parseSinaForexHistory(request: HistoryRequest, raw: unknown, now = Date.now()): HistorySnapshot {
  const symbol = request.id === 'dxy' ? 'DINIW' : request.id === 'hkdcny' ? 'fx_shkdcnh' : null;
  if (request.kind !== 'index' || !symbol || typeof raw !== 'string') throw new Error('Forex history identity mismatch');
  const values: Value[] = [], today = new Date(now).toISOString().slice(0, 10);
  for (const record of raw.split('|')) {
    const row = record.split(','), value = dated(row[0], row[4]);
    if (value && value.date < today) values.push(value);
  }
  return buildHistorySnapshot(request, recent(values), `Sina ${symbol} · 日线收盘 · 源日期${request.id === 'hkdcny' ? ' · 离岸 CNH' : ''}`, false, now);
}

export function parseCoinLoreHistory(request: HistoryRequest, raw: Record<string, any>, now = Date.now()): HistorySnapshot {
  if (request.kind !== 'index' || request.id !== 'btc') throw new Error('Bitcoin history identity mismatch');
  const values: Value[] = [];
  for (const [key, row] of Object.entries(raw)) {
    if (!Array.isArray(row) || String(row[0]) !== key || typeof row[0] !== 'number' || row[0] <= 0 || row[0] % 86400 !== 0 || typeof row[4] !== 'number') continue;
    const ts = row[0] * 1000;
    if (ts + DAY <= now) values.push({ ts, date: new Date(ts).toISOString().slice(0, 10), close: row[4] });
  }
  return buildHistorySnapshot(request, recent(values), 'CoinLore BTC/USD · 日线收盘 · UTC', false, now);
}

export async function fetchStablecoinHistory(request: HistoryRequest, transport: PublicTransport, now: number, options: HistorySourceOptions = {}): Promise<HistorySnapshot> {
  if (request.kind !== 'index' || !['usdtrmb', 'usdcrmb'].includes(request.id)) throw new Error('Stablecoin history identity mismatch');
  const coin = request.id === 'usdtrmb' ? 'usdt' : 'usdc';
  const source = `Currency API ${coin.toUpperCase()}/CNY · 日度参考价（非实时） · 源日期 UTC`;
  const values = new Map<string, Value>();
  if (options.cached?.kind === request.kind && options.cached.id === request.id && options.cached.source === source && !options.cached.demo) {
    for (const row of options.cached.points) values.set(row.date, row);
  }
  const dates: string[] = [], start = historyStart(request.range, now) - DAY, today = Math.floor(now / DAY) * DAY;
  for (let ts = today; ts >= start; ts -= DAY) dates.push(new Date(ts).toISOString().slice(0, 10));
  const pending = dates.filter((date, index) => index < 2 || !values.has(date));
  let failures = 0;
  await Promise.all(Array.from({ length: Math.min(10, pending.length) }, async () => {
    while (pending.length && !options.signal?.aborted && failures < 10) {
      const date = pending.shift()!;
      let value: Value | undefined;
      for (const url of [`https://${date}.currency-api.pages.dev/v1/currencies/${coin}.min.json`, `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${date}/v1/currencies/${coin}.min.json`]) {
        if (options.signal?.aborted) break;
        try {
          const raw = await transport.getJson(url);
          const row = raw.date === date ? parseDailyStablecoin(raw, coin)[0] : null;
          if (row) { value = { date, ts: row.ts, close: row.last }; break; }
        } catch { /* Each archive date and each coin must keep their own identity. */ }
      }
      if (value) { values.set(date, value); failures = 0; } else failures++;
    }
  }));
  const result = buildHistorySnapshot(request, recent([...values.values()]), source, false, now);
  result.points = result.points.map(row => {
    const previous = values.get(new Date(row.ts - DAY).toISOString().slice(0, 10));
    const saved = values.get(row.date) as HistoryPoint | undefined;
    return { ...row, change: previous?.close ? (row.close / previous.close - 1) * 100 : saved?.change ?? null };
  });
  const missing = dates.filter(date => !values.has(date)).length;
  if (missing) result.errors = [`部分日期尚未取得，已保留 ${result.points.length} 条真实参考价；刷新可补齐。`];
  return result;
}

export async function fetchAlternateHistory(request: HistoryRequest, transport: PublicTransport, now: number, options: HistorySourceOptions): Promise<HistorySnapshot | null> {
  if (request.kind === 'stock' || indices[request.id]) {
    let code = request.kind === 'stock' ? stockCode(request.id) : indices[request.id];
    if (!code && request.kind === 'stock') {
      // Discover the exchange suffix from a typed quote instead of guessing
      // Nasdaq for every manually added US equity (e.g. UBER is UBER.N).
      const text = await transport.getText(`https://qt.gtimg.cn/q=${tencentStockCode(request.id)}`);
      const fields = tencentStockFields(text, request.id);
      if (!fields) return null;
      code = tencentEquityCode(request.id, fields);
    }
    if (!code) return null;
    const url = request.id === 'hstech'
      ? 'https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get?param=hkHSTECH,day,,,400,qfq'
      : `https://web.ifzq.gtimg.cn/appstock/app/kline/kline?param=${code},day,,,400`;
    return parseTencentHistory(request, await transport.getJson(url), now);
  }
  if (futures[request.id]) return parseSinaFutureHistory(request, await transport.getJson(`https://stock2.finance.sina.com.cn/futures/api/json_v2.php/GlobalFuturesService.getGlobalFuturesDailyKLine?symbol=${futures[request.id]}`), now);
  if (request.id === 'vix') return parseVixHistory(request, await transport.getText('https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv'), now);
  if (request.id === 'ust30') return parseTreasuryHistory(request, await transport.getText('https://cdn.cboe.com/api/global/us_indices/daily_prices/TYX_History.csv'), now);
  if (request.id === 'dxy' || request.id === 'hkdcny') return parseSinaForexHistory(request, await transport.getJson(`https://vip.stock.finance.sina.com.cn/forex/api/json_v2.php/NewForexService.getDayKLine?symbol=${request.id === 'dxy' ? 'DINIW' : 'fx_shkdcnh'}`), now);
  if (request.id === 'btc') return parseCoinLoreHistory(request, await transport.getJson('https://api.coinlore.net/api/coin/ohlcv/?coin=90'), now);
  if (request.id === 'usdtrmb' || request.id === 'usdcrmb') return fetchStablecoinHistory(request, transport, now, options);
  return null;
}
