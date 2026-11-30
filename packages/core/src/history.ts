import { INDEX_CATALOG, JsonTransport, validateApiUrl } from './index';
import { stockIdentity } from './stocks';

export const HISTORY_RANGES = ['1mo', '3mo', '6mo', '1y'] as const;
export type HistoryRange = typeof HISTORY_RANGES[number];
export interface HistoryRequest { kind: 'index' | 'stock'; id: string; range: HistoryRange }
export interface HistoryPoint { date: string; ts: number; close: number; change: number | null }
export interface HistorySnapshot extends HistoryRequest {
  schemaVersion: 1; points: HistoryPoint[]; source: string; demo: boolean; errors: string[];
}
export const historyRangeLabel = (range: HistoryRange) => ({ '1mo': '1月', '3mo': '3月', '6mo': '6月', '1y': '1年' })[range];

export function normalizeHistoryRequest(kind: unknown, id: unknown, range: unknown): HistoryRequest {
  if (!HISTORY_RANGES.includes(range as HistoryRange)) throw new Error('请选择有效的历史区间');
  if (kind === 'stock') return { kind, id: stockIdentity(id).symbol, range: range as HistoryRange };
  if (kind === 'index' && INDEX_CATALOG.some(item => item.key === id)) return { kind, id: id as string, range: range as HistoryRange };
  throw new Error('不支持的历史行情标的');
}

export function historyInstrument(request: Pick<HistoryRequest, 'kind' | 'id'>) {
  if (request.kind === 'index') {
    const def = INDEX_CATALOG.find(item => item.key === request.id);
    if (!def) throw new Error('未知指数');
    return { ...def, valueLabel: def.kind === 'yield' ? '收益率' : def.kind === 'score' ? '分数' : def.kind === 'fx' ? '汇率' : '收盘价' };
  }
  const identity = stockIdentity(request.id);
  return { ...identity, name: identity.symbol, kind: 'stock' as const, decimals: identity.market === 'HK' ? 3 : 2,
    valueUnit: identity.currency, changeUnit: 'percent' as const, valueLabel: '收盘价', description: `${identity.market === 'HK' ? '港股' : '美股'} · ${identity.currency} · 日线未复权收盘` };
}

// Calendar-month boundaries, clamped at month end instead of rolling into the next month.
export function historyStart(range: HistoryRange, now = Date.now()): number {
  const date = new Date(now), day = date.getUTCDate();
  date.setUTCDate(1); date.setUTCHours(0, 0, 0, 0);
  date.setUTCMonth(date.getUTCMonth() - ({ '1mo': 1, '3mo': 3, '6mo': 6, '1y': 12 })[range]);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, last));
  return date.getTime();
}

export function parseHistorySnapshot(raw: unknown, expected: HistoryRequest, now = Date.now()): HistorySnapshot {
  const data = raw as Partial<HistorySnapshot> & { ok?: boolean } | null;
  if (!data || data.ok !== true || data.schemaVersion !== 1 || data.kind !== expected.kind || data.id !== expected.id || data.range !== expected.range || !Array.isArray(data.points)) throw new Error('历史行情响应与标的不匹配');
  const def = historyInstrument(expected), byDate = new Map<string, HistoryPoint>();
  for (const row of data.points.slice(0, 800)) {
    if (!row || typeof row.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) continue;
    const day = Date.parse(`${row.date}T00:00:00Z`);
    if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== row.date) continue;
    if (typeof row.ts !== 'number' || !Number.isFinite(row.ts) || row.ts <= 0 || row.ts > now + 60000) continue;
    // A source date may differ from UTC by its market timezone, but never by days.
    if (Math.abs(day - row.ts) > 36 * 3600000) continue;
    if (typeof row.close !== 'number' || !Number.isFinite(row.close) || row.close < 0 || (def.kind === 'stock' && row.close === 0) || (def.kind === 'score' && row.close > 100)) continue;
    const previous = byDate.get(row.date);
    if (!previous || row.ts > previous.ts) byDate.set(row.date, { date: row.date, ts: row.ts, close: row.close,
      change: typeof row.change === 'number' && Number.isFinite(row.change) ? row.change : null });
  }
  return { ...expected, schemaVersion: 1, points: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)),
    source: typeof data.source === 'string' ? data.source.slice(0, 160) : '', demo: data.demo === true,
    errors: Array.isArray(data.errors) ? data.errors.filter((e): e is string => typeof e === 'string').slice(0, 4).map(e => e.slice(0, 160)) : [] };
}

export function historySummary(snapshot: HistorySnapshot) {
  const { points } = snapshot, def = historyInstrument(snapshot);
  const first = points[0], last = points[points.length - 1];
  const change = !first || !last || points.length < 2 ? null : def.changeUnit === 'points' ? last.close - first.close : first.close === 0 ? null : (last.close / first.close - 1) * 100;
  let upDays = 0, downDays = 0, flatDays = 0, unknownDays = 0;
  for (const point of points) {
    // Use the day's original change, including a comparison with a close before
    // the selected range. Missing changes are not flat days; don't round tiny moves.
    if (point.change === null || !Number.isFinite(point.change)) unknownDays++;
    else if (point.change > 0) upDays++;
    else if (point.change < 0) downDays++;
    else flatDays++;
  }
  return { first, last, change, upDays, downDays, flatDays, unknownDays,
    high: points.length ? Math.max(...points.map(p => p.close)) : undefined, low: points.length ? Math.min(...points.map(p => p.close)) : undefined };
}

export async function fetchHistorySnapshot(baseUrl: string, request: HistoryRequest, transport: JsonTransport): Promise<HistorySnapshot> {
  const normalized = normalizeHistoryRequest(request.kind, request.id, request.range);
  const raw = await transport(`${validateApiUrl(baseUrl)}/v1/history?kind=${normalized.kind}&id=${encodeURIComponent(normalized.id)}&range=${normalized.range}`);
  return parseHistorySnapshot(raw, normalized);
}
