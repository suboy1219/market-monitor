import { INDEX_CATALOG, IndexQuote, parseSnapshot } from '@market-monitor/core';

type Json = Record<string, any>;
export interface ProviderResult { quotes: IndexQuote[]; errors: string[]; everySec: number; demo: boolean }
const UA = 'Mozilla/5.0 MarketMonitor/0.1';
export async function getJson(url: string, headers: Record<string, string> = {}): Promise<Json> {
  const response = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': UA, ...headers }, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json() as Promise<Json>;
}
function number(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function quote(key: string, value: unknown, previous: unknown, source: string, ts: number, points = false): IndexQuote {
  const last = number(value), ref = number(previous);
  if (last === null) throw new Error('empty quote');
  const change = ref === null ? null : last - ref;
  return { key, last, change, changePct: change === null ? null : points ? change : ref === 0 ? null : change / ref! * 100, ts, source };
}

// These text feeds publish Beijing date/time fields, regardless of the server timezone.
function chinaTimestamp(date: string | undefined, time: string | undefined): number {
  if (!date || !time || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}:\d{2}$/.test(time)) throw new Error('missing source timestamp');
  const local = `${date}T${time}`, ts = Date.parse(`${local}+08:00`);
  if (!Number.isFinite(ts) || new Date(ts + 8 * 3600000).toISOString().slice(0, 19) !== local) throw new Error('invalid source timestamp');
  return ts;
}

export function parseTencentQuotes(text: string): IndexQuote[] {
  const rows: IndexQuote[] = [];
  for (const [key, code] of [['gold', 'hf_GC'], ['oil', 'hf_CL']]) {
    const match = text.match(new RegExp(`v_${code}="([^"]+)"`));
    if (!match) continue;
    const fields = match[1].split(',');
    try { rows.push(quote(key, fields[0], fields[7], `Tencent ${code} · 源时间 UTC+8`, chinaTimestamp(fields[12], fields[6]))); }
    catch { /* A malformed row must not discard the other instrument. */ }
  }
  return rows;
}

export function parseSinaQuotes(text: string): IndexQuote[] {
  const rows: IndexQuote[] = [];
  for (const [key, code, price, ref, date, time] of [
    ['ndx', 'hf_NQ', 0, 7, 12, 6], ['dxy', 'DINIW', 1, 3, 10, 0], ['hkdcny', 'fx_shkdcnh', 1, 3, 17, 0],
  ] as const) {
    const match = text.match(new RegExp(`hq_str_${code}="([^"]+)"`));
    if (!match) continue;
    const fields = match[1].split(',');
    try { rows.push(quote(key, fields[price], fields[ref], `Sina ${code} · 源时间 UTC+8`, chinaTimestamp(fields[date], fields[time]))); }
    catch { /* Missing source times stay missing instead of becoming receipt times. */ }
  }
  for (const [key, code] of [['hsi', 'HSI'], ['hstech', 'HSTECH'], ['hscei', 'HSCEI']]) {
    const match = text.match(new RegExp(`hq_str_rt_hk${code}="([^"]+)"`));
    if (!match) continue;
    const fields = match[1].split(',');
    if (fields[0] !== code) continue;
    try { rows.push(quote(key, fields[6], fields[3], `Sina ${code} · 现货指数 · 源时间 UTC+8`, chinaTimestamp(fields[17]?.replace(/\//g, '-'), fields[18]))); }
    catch { /* Never replace a missing market timestamp with the fetch time. */ }
  }
  return rows;
}

// Source identities and field mappings migrated from CPG indexMonitor.ts/app.py.
// Development adapter only. Production provider selection must follow the commercial data agreement.
async function tencent(): Promise<IndexQuote[]> {
  const response = await fetch('https://qt.gtimg.cn/q=hf_GC,hf_CL', { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return parseTencentQuotes(await response.text());
}
async function sina(): Promise<IndexQuote[]> {
  const response = await fetch('https://hq.sinajs.cn/list=hf_NQ,DINIW,fx_shkdcnh,rt_hkHSI,rt_hkHSCEI,rt_hkHSTECH', {
    headers: { Referer: 'https://finance.sina.com.cn' }, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return parseSinaQuotes(await response.text());
}
async function crypto(): Promise<IndexQuote[]> {
  const data = await getJson('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,tether,usd-coin&vs_currencies=usd,cny&include_24hr_change=true&include_last_updated_at=true&precision=full');
  const rows: IndexQuote[] = [];
  for (const [key, coin, currency] of [['btc', 'bitcoin', 'usd'], ['usdtrmb', 'tether', 'cny'], ['usdcrmb', 'usd-coin', 'cny']]) {
    const item = data[coin], last = number(item?.[currency]), pct = number(item?.[`${currency}_24h_change`]), stamp = number(item?.last_updated_at);
    if (last === null || !stamp) continue;
    const change = pct === null || pct === -100 ? null : last - last / (1 + pct / 100);
    rows.push({ key, last, change, changePct: pct, ts: stamp * 1000, source: `CoinGecko ${currency.toUpperCase()}` });
  }
  return rows;
}
async function cnn(): Promise<IndexQuote[]> {
  const start = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
  const data = await getJson(`https://production.dataviz.cnn.io/index/fearandgreed/graphdata/${start}`, {
    Origin: 'https://www.cnn.com', Referer: 'https://www.cnn.com/markets/fear-and-greed' });
  const row = data.fear_and_greed;
  const ts = Date.parse(row?.timestamp);
  if (!Number.isFinite(ts)) throw new Error('missing source timestamp');
  return [quote('cnnfg', row?.score, row?.previous_close, 'CNN', ts, true)];
}
async function alternative(): Promise<IndexQuote[]> {
  const data = await getJson('https://api.alternative.me/fng/?limit=2&format=json');
  return [quote('btcfg', data.data?.[0]?.value, data.data?.[1]?.value, 'Alternative.me · 日度分数', Number(data.data?.[0]?.timestamp) * 1000, true)];
}
let yahooDisabledUntil = 0;
async function yahoo(key: string, symbol: string): Promise<IndexQuote> {
  if (Date.now() < yahooDisabledUntil) throw new Error('Yahoo rate-limit cooldown');
  let data: Json;
  try {
    data = await getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`);
  } catch (error) {
    if (String(error).includes('429')) yahooDisabledUntil = Date.now() + 1800000;
    throw error;
  }
  const meta = data.chart?.result?.[0]?.meta;
  if (meta?.symbol !== symbol) throw new Error('market identity mismatch');
  const stamp = number(meta?.regularMarketTime);
  if (!stamp) throw new Error('missing market timestamp');
  return quote(key, meta?.regularMarketPrice, meta?.chartPreviousClose, `Yahoo ${symbol}`, stamp * 1000);
}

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
  const quotes: IndexQuote[] = [], errors: string[] = [];
  const providers = { tencent, sina, crypto, cnn, alternative };
  await Promise.all(Object.entries(providers).map(async ([name, fetcher]) => {
    try {
      const valid = parseSnapshot({ ok: true, quotes: await fetcher() }).quotes;
      quotes.push(...valid);
      if (!valid.length) errors.push(name);
    } catch { errors.push(name); }
  }));
  // Yahoo is a serial fallback; avoid the source-wide 429 caused by parallel requests.
  const fallback: Record<string, string> = { vix: '^VIX', ust30: '^TYX', ndx: 'NQ=F', gold: 'GC=F', oil: 'CL=F', dxy: 'DX-Y.NYB', hkdcny: 'HKDCNY=X', hsi: '^HSI', hscei: '^HSCE', sp500: '^GSPC', dji: '^DJI', ixic: '^IXIC' };
  for (const [key, symbol] of Object.entries(fallback)) {
    if (quotes.some(q => q.key === key)) continue;
    try { quotes.push(await yahoo(key, symbol)); } catch { errors.push(`yahoo:${key}`); }
  }
  // Reuse the client validation contract before exposing any source data.
  return { quotes: parseSnapshot({ ok: true, quotes }).quotes, everySec: 60, demo: false, errors };
}
