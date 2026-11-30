import { IndexQuote, mergeQuotes, parseSnapshot, QuoteMap } from '@market-monitor/core';
import { createPublicTransport, PublicTransport, PublicJson as Json } from './network';
import { fetchPublicCrypto } from './crypto';
export interface PublicIndexResult { quotes: IndexQuote[]; errors: string[]; everySec: number; demo: boolean }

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
  for (const [key, code] of [['hsi', 'HSI'], ['hstech', 'HSTECH'], ['hscei', 'HSCEI']]) {
    const match = text.match(new RegExp(`v_hk${code}="([^"]+)"`));
    if (!match) continue;
    const fields = match[1].split('~');
    if (fields[2] !== code) continue;
    const [date, time] = (fields[30] || '').split(' ');
    try { rows.push(quote(key, fields[3], fields[4], `Tencent ${code} · 现货指数 · 源时间 UTC+8`, chinaTimestamp(date?.replace(/\//g, '-'), time))); }
    catch { /* A failed backup must not invent a price or observation time. */ }
  }
  return rows;
}

export function parseSinaQuotes(text: string): IndexQuote[] {
  const rows: IndexQuote[] = [];
  for (const [key, code, price, ref, date, time] of [
    ['ndx', 'hf_NQ', 0, 7, 12, 6], ['gold', 'hf_GC', 0, 7, 12, 6], ['oil', 'hf_CL', 0, 7, 12, 6],
    ['dxy', 'DINIW', 1, 3, 10, 0], ['hkdcny', 'fx_shkdcnh', 1, 3, 17, 0],
    ['vix', 'b_VIX', 1, 9, 6, 7],
  ] as const) {
    const match = text.match(new RegExp(`hq_str_${code}="([^"]+)"`));
    if (!match) continue;
    const fields = match[1].split(',');
    try { rows.push(quote(key, fields[price], fields[ref], `Sina ${code}${key === 'vix' ? ' · 现货指数' : ''} · 源时间 UTC+8`, chinaTimestamp(fields[date], fields[time]))); }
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
  for (const [key, code] of [['sp500', '$inx'], ['dji', '$dji'], ['ixic', 'ixic']]) {
    // Match the literal code: "$" in the S&P/Dow symbols is not a regex anchor.
    const prefix = `var hq_str_gb_${code}="`, start = text.indexOf(prefix);
    if (start < 0) continue;
    const end = text.indexOf('"', start + prefix.length);
    if (end < 0) continue;
    const fields = text.slice(start + prefix.length, end).split(',');
    const [date, time] = (fields[3] || '').split(' ');
    try { rows.push(quote(key, fields[1], fields[26], `Sina ${code} · 现货指数 · 源时间 UTC+8`, chinaTimestamp(date, time))); }
    catch { /* The US equity feed's field 3 is Beijing source time. */ }
  }
  const bond = text.match(/hq_str_globalbd_us30yt="([^"]+)"/);
  if (bond) {
    const fields = bond[1].split(','), stamp = number(fields[11]);
    // The bond feed includes an absolute Unix timestamp. Its display date/time
    // uses a different timezone from the other Sina feeds; do not reinterpret it.
    if (stamp !== null && stamp > 0) {
      try { rows.push(quote('ust30', fields[3], fields[2], 'Sina US30YT · 30年美债收益率 %', stamp * 1000)); }
      catch { /* Yield fields, never the bond price at field 17. */ }
    }
  }
  return rows;
}

// Source identities and field mappings migrated from CPG indexMonitor.ts/app.py.
// Development adapter only. Production provider selection must follow the commercial data agreement.
async function tencent(transport: PublicTransport): Promise<IndexQuote[]> {
  return parseTencentQuotes(await transport.getText('https://qt.gtimg.cn/q=hf_GC,hf_CL,hkHSI,hkHSCEI,hkHSTECH'));
}
async function sina(transport: PublicTransport): Promise<IndexQuote[]> {
  return parseSinaQuotes(await transport.getText('https://hq.sinajs.cn/list=hf_NQ,hf_GC,hf_CL,DINIW,fx_shkdcnh,b_VIX,globalbd_us30yt,gb_$inx,gb_$dji,gb_ixic,rt_hkHSI,rt_hkHSCEI,rt_hkHSTECH', { Referer: 'https://finance.sina.com.cn' }));
}
async function cnn(getJson: PublicTransport['getJson']): Promise<IndexQuote[]> {
  const start = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
  const data = await getJson(`https://production.dataviz.cnn.io/index/fearandgreed/graphdata/${start}`, {
    Origin: 'https://www.cnn.com', Referer: 'https://www.cnn.com/markets/fear-and-greed' });
  const row = data.fear_and_greed;
  const ts = Date.parse(row?.timestamp);
  if (!Number.isFinite(ts)) throw new Error('missing source timestamp');
  return [quote('cnnfg', row?.score, row?.previous_close, 'CNN', ts, true)];
}
async function alternative(getJson: PublicTransport['getJson']): Promise<IndexQuote[]> {
  const data = await getJson('https://api.alternative.me/fng/?limit=2&format=json');
  return [quote('btcfg', data.data?.[0]?.value, data.data?.[1]?.value, 'Alternative.me · 日度分数', Number(data.data?.[0]?.timestamp) * 1000, true)];
}
let yahooDisabledUntil = 0;
async function yahoo(key: string, symbol: string, getJson: PublicTransport['getJson']): Promise<IndexQuote> {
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

export async function fetchPublicIndices(transport: PublicTransport = createPublicTransport(), options: { signal?: AbortSignal; yahooConcurrency?: number } = {}): Promise<PublicIndexResult> {
  let quotes: QuoteMap = {};
  const errors: string[] = [];
  async function collect(name: string, fetcher: () => Promise<IndexQuote[]>) {
    try {
      const valid = parseSnapshot({ ok: true, quotes: await fetcher() }).quotes;
      quotes = mergeQuotes(quotes, valid);
      if (!valid.length) errors.push(name);
    } catch { errors.push(name); }
  }
  // Overseas sentiment/crypto must not hold up the start of index fallbacks.
  const overseas = Promise.all([
    collect('crypto', () => fetchPublicCrypto(transport)), collect('cnn', () => cnn(transport.getJson)),
    collect('alternative', () => alternative(transport.getJson)),
  ]);
  await Promise.all([collect('tencent', () => tencent(transport)), collect('sina', () => sina(transport))]);
  // Yahoo is a serial fallback; avoid the source-wide 429 caused by parallel requests.
  const fallback: Record<string, string> = { vix: '^VIX', ust30: '^TYX', ndx: 'NQ=F', gold: 'GC=F', oil: 'CL=F', dxy: 'DX-Y.NYB', hkdcny: 'HKDCNY=X', hsi: '^HSI', hscei: '^HSCE', sp500: '^GSPC', dji: '^DJI', ixic: '^IXIC' };
  const pending = Object.entries(fallback).filter(([key]) => !quotes[key]);
  let yahooUnavailable = false;
  await Promise.all(Array.from({ length: Math.min(options.yahooConcurrency || 1, pending.length) }, async () => {
    while (pending.length && !options.signal?.aborted && !yahooUnavailable) {
      const [key, symbol] = pending.shift()!;
      try {
        const valid = parseSnapshot({ ok: true, quotes: [await yahoo(key, symbol, transport.getJson)] }).quotes;
        if (!valid.length) throw new Error('invalid quote');
        quotes = mergeQuotes(quotes, valid);
      } catch (error) {
        errors.push(`yahoo:${key}`);
        // One unreachable host should cost one timeout per worker, rather than
        // twelve sequential timeouts. A missing instrument still permits others.
        if (/fetch|network|timed?\s*out|abort|cooldown|HTTP (?:429|5\d\d)/i.test(String(error))) yahooUnavailable = true;
      }
    }
  }));
  errors.push(...pending.map(([key]) => `yahoo:${key}`));
  await overseas;
  // Reuse the client validation contract before exposing any source data.
  return { quotes: parseSnapshot({ ok: true, quotes: Object.values(quotes) }).quotes, everySec: 60, demo: false, errors };
}
