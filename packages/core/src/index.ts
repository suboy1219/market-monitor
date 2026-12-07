/** Migrated from CPG src/services/indexMonitor.ts; no React Native, wx or VS Code dependencies. */
export interface IndexDef {
  key: string;
  name: string;
  shortName: string;
  kind: 'index' | 'future' | 'crypto' | 'fx' | 'score' | 'yield';
  decimals: number;
  changeUnit: 'percent' | 'points';
  valueUnit: string;
  description: string;
}

export const DEFAULT_INDEX_KEYS = ['vix', 'cnnfg', 'ndx', 'btc', 'btcfg', 'gold', 'dxy', 'oil', 'ust30', 'hkdcny', 'usdtrmb', 'usdcrmb'] as const;
export const INDEX_CATALOG: readonly IndexDef[] = [
  { key: 'vix', name: '恐慌指数 VIX', shortName: 'VIX', kind: 'index', decimals: 2, changeUnit: 'percent', valueUnit: '', description: 'Cboe VIX 现货指数，不使用波动率期货替代。' },
  { key: 'cnnfg', name: 'CNN 恐惧贪婪', shortName: 'CNN F&G', kind: 'score', decimals: 1, changeUnit: 'points', valueUnit: '', description: 'CNN 美股七项综合情绪分，0–100；变化按分数点。' },
  { key: 'ndx', name: '纳斯达克 100 期货', shortName: '纳指期货', kind: 'future', decimals: 2, changeUnit: 'percent', valueUnit: '', description: 'NQ 连续期货，与纳斯达克 100 现货指数的点位不同。' },
  { key: 'btc', name: '比特币', shortName: 'BTC', kind: 'crypto', decimals: 2, changeUnit: 'percent', valueUnit: 'USD', description: '美元或 USDT 计价的现货报价，来源会注明计价币种。' },
  { key: 'btcfg', name: '比特币恐惧贪婪', shortName: 'BTC F&G', kind: 'score', decimals: 0, changeUnit: 'points', valueUnit: '', description: 'Alternative.me 加密市场情绪分，0–100；变化按分数点。' },
  { key: 'gold', name: '黄金期货', shortName: '黄金', kind: 'future', decimals: 2, changeUnit: 'percent', valueUnit: 'USD', description: '纽约黄金连续期货。' },
  { key: 'dxy', name: '美元指数', shortName: 'DXY', kind: 'index', decimals: 2, changeUnit: 'percent', valueUnit: '', description: '美元指数。' },
  { key: 'oil', name: 'WTI 原油期货', shortName: '原油', kind: 'future', decimals: 2, changeUnit: 'percent', valueUnit: 'USD', description: 'WTI 原油连续期货。' },
  { key: 'ust30', name: '30 年美债收益率', shortName: 'UST30Y', kind: 'yield', decimals: 3, changeUnit: 'percent', valueUnit: '%', description: '收益率数值，如 4.75%；涨跌列为相对变化百分比。' },
  { key: 'hkdcny', name: 'HKD/CNY', shortName: 'HKDCNY', kind: 'fx', decimals: 4, changeUnit: 'percent', valueUnit: 'CNY', description: '1 港币兑换人民币的市场汇率；来源可能为离岸 CNH。' },
  { key: 'usdtrmb', name: 'USDT/RMB', shortName: 'USDTRMB', kind: 'fx', decimals: 4, changeUnit: 'percent', valueUnit: 'CNY', description: 'USDT 自身的人民币市场价，不使用 USD/CNY 冒充。' },
  { key: 'usdcrmb', name: 'USDC/RMB', shortName: 'USDCRMB', kind: 'fx', decimals: 4, changeUnit: 'percent', valueUnit: 'CNY', description: 'USDC 自身的人民币市场价，不使用 USD/CNY 冒充。' },
  { key: 'hsi', name: '恒生指数', shortName: '恒生', kind: 'index', decimals: 2, changeUnit: 'percent', valueUnit: '点', description: '香港恒生现货指数 HSI，点数计价，不是期货或 ETF。' },
  { key: 'hstech', name: '恒生科技指数', shortName: '恒生科技', kind: 'index', decimals: 2, changeUnit: 'percent', valueUnit: '点', description: '香港恒生科技现货指数 HSTECH，不是科技 ETF。' },
  { key: 'hscei', name: '恒生中国企业指数', shortName: '国企指数', kind: 'index', decimals: 2, changeUnit: 'percent', valueUnit: '点', description: '香港恒生中国企业现货指数 HSCEI。' },
  { key: 'sp500', name: '标普 500 指数', shortName: '标普500', kind: 'index', decimals: 2, changeUnit: 'percent', valueUnit: '点', description: 'S&P 500 现货指数，不是 ES 期货。' },
  { key: 'dji', name: '道琼斯工业指数', shortName: '道琼斯', kind: 'index', decimals: 2, changeUnit: 'percent', valueUnit: '点', description: 'Dow Jones Industrial Average 现货指数。' },
  { key: 'ixic', name: '纳斯达克综合指数', shortName: '纳指综合', kind: 'index', decimals: 2, changeUnit: 'percent', valueUnit: '点', description: 'NASDAQ Composite 现货指数，与纳斯达克 100 及 NQ 期货不同。' },
];

export interface IndexQuote {
  key: string;
  last: number;
  change: number | null;
  changePct: number | null;
  ts: number;
  source: string;
}
export interface IndexSnapshot {
  schemaVersion: 1;
  quotes: IndexQuote[];
  everySec: number;
  demo: boolean;
}
export type QuoteMap = Record<string, IndexQuote>;
export type JsonTransport = (url: string) => Promise<unknown>;

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
}
function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
export function parseSnapshot(raw: unknown, now = Date.now()): IndexSnapshot {
  const data = object(raw);
  if (data.ok !== true || !Array.isArray(data.quotes)) throw new Error('行情响应格式不正确');
  const quotes: IndexQuote[] = [];
  const seen = new Set<string>();
  for (const item of data.quotes) {
    const row = object(item);
    const def = INDEX_CATALOG.find(d => d.key === row.key);
    const last = finite(row.last), ts = finite(row.ts);
    // Timestamp must describe a real observation, never the time the client fetched a cache.
    if (!def || seen.has(def.key) || last === null || ts === null || ts <= 0 || ts > now + 60_000) continue;
    if (last < 0 || (def.kind === 'score' && last > 100)) continue;
    seen.add(def.key);
    quotes.push({ key: def.key, last, ts, change: finite(row.change),
      changePct: finite(row.changePct ?? row.pct),
      source: typeof row.source === 'string' ? row.source.slice(0, 120) : 'market-api' });
  }
  const every = finite(data.everySec);
  return { schemaVersion: 1, quotes, everySec: every === null ? 60 : Math.max(15, Math.min(3600, every)), demo: data.demo === true };
}
export function mergeQuotes(previous: QuoteMap, quotes: readonly IndexQuote[]): QuoteMap {
  const result = { ...previous };
  for (const quote of quotes) {
    if (!result[quote.key] || quote.ts >= result[quote.key].ts) result[quote.key] = { ...quote };
  }
  return result;
}
export function normalizeEnabled(value: unknown): string[] {
  if (!Array.isArray(value)) return [...DEFAULT_INDEX_KEYS];
  return INDEX_CATALOG.filter(d => value.includes(d.key)).map(d => d.key);
}
export function staleAfterMs(everySec = 60): number { return Math.max(180_000, everySec * 3000); }
export function isStale(quote: IndexQuote | undefined, now = Date.now(), everySec = 60): boolean {
  return !quote || now - quote.ts > staleAfterMs(everySec);
}
export function formatAge(ts: number | undefined, now = Date.now()): string {
  if (!ts) return '暂无数据';
  const minutes = Math.floor(Math.max(0, now - ts) / 60_000);
  return minutes < 1 ? '刚刚更新' : minutes < 60 ? `${minutes} 分钟前` : minutes < 1440 ? `${Math.floor(minutes / 60)} 小时前` : `${Math.floor(minutes / 1440)} 天前`;
}
export function formatPrice(value: number | undefined, def: Pick<IndexDef, 'decimals' | 'valueUnit'>): string {
  if (value === undefined || !Number.isFinite(value)) return '—';
  const [whole, fraction] = value.toFixed(def.decimals).split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (fraction ? `.${fraction}` : '') + (def.valueUnit === '%' ? '%' : '');
}
export function formatChange(value: number | null | undefined, def: Pick<IndexDef, 'changeUnit'>): string {
  return value == null || !Number.isFinite(value) ? '—' : `${value >= 0 ? '+' : ''}${value.toFixed(2)}${def.changeUnit === 'points' ? '点' : '%'}`;
}
export function buildRows(quotes: QuoteMap, enabled: unknown, everySec = 60, now = Date.now()) {
  const selected = new Set(normalizeEnabled(enabled));
  return INDEX_CATALOG.map(def => {
    const quote = quotes[def.key];
    return { ...def, enabled: selected.has(def.key), priceText: formatPrice(quote?.last, def),
      changeText: formatChange(quote?.changePct, def), ageText: formatAge(quote?.ts, now),
      stale: isStale(quote, now, everySec), source: quote?.source || '',
      tone: quote?.changePct == null || quote.changePct === 0 ? 'flat' : quote.changePct > 0 ? 'up' : 'down' };
  });
}
export function validateApiUrl(input: string): string {
  const value = input.trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s/?#@]+(?::\d+)?(?:\/[^\s?#]*)?$/i.test(value)) throw new Error('请输入有效的 HTTP(S) 服务地址，不能包含密钥或查询参数');
  if (!/^https:\/\//i.test(value) && !/^http:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?(\/|$)/i.test(value)) throw new Error('公网服务必须使用 HTTPS');
  return value;
}
export async function fetchIndexSnapshot(baseUrl: string, transport: JsonTransport): Promise<IndexSnapshot> {
  const raw = await transport(`${validateApiUrl(baseUrl)}/v1/indices`);
  const snapshot = parseSnapshot(raw);
  if (!snapshot.quotes.length) throw new Error('行情服务暂未返回有效报价');
  return snapshot;
}

export * from './stocks';
export * from './stockSessions';
export * from './watchlists';
export * from './history';
