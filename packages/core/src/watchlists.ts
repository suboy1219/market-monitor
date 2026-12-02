import { buildRows, DEFAULT_INDEX_KEYS, INDEX_CATALOG, QuoteMap } from './index';
import { addStock, normalizeStockSymbol, normalizeStockWatchlist } from './stocks';

export interface IndexWatchItem { key: string; alias: string }
export type StockAliases = Record<string, string>;

// Move by identity so a late drag event cannot move a different instrument.
export function moveWatchItem<T>(items: readonly T[], source: string, target: string, keyOf: (item: T) => string): T[] {
  const next = [...items], from = next.findIndex(item => keyOf(item) === source), to = next.findIndex(item => keyOf(item) === target);
  if (from < 0 || to < 0 || from === to) return next;
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

export function validateDisplayName(value: unknown): string {
  if (typeof value !== 'string') throw new Error('显示名称格式不正确');
  const name = value.trim();
  if (name.length > 40 || /[\u0000-\u001f\u007f]/.test(name)) throw new Error('显示名称最多 40 个字符，不能包含换行或控制字符');
  return name;
}
function savedAlias(value: unknown): string {
  try { return validateDisplayName(value); } catch { return ''; }
}
export function normalizeIndexWatchlist(value: unknown): IndexWatchItem[] {
  if (!Array.isArray(value)) return DEFAULT_INDEX_KEYS.map(key => ({ key, alias: '' }));
  const result: IndexWatchItem[] = [];
  for (const item of value) {
    const key = typeof item === 'string' ? item : item?.key;
    if (INDEX_CATALOG.some(def => def.key === key) && !result.some(row => row.key === key)) {
      result.push({ key, alias: savedAlias(item?.alias ?? '') });
    }
  }
  return result;
}
export function saveIndexTarget(value: unknown, originalKey: string | null, key: string, alias = ''): IndexWatchItem[] {
  const list = normalizeIndexWatchlist(value), name = validateDisplayName(alias);
  if (!INDEX_CATALOG.some(def => def.key === key)) throw new Error('请从支持的行情目录选择标的');
  if (originalKey !== null && !list.some(item => item.key === originalKey)) throw new Error('原标的已不存在，请重新选择');
  if (list.some(item => item.key === key && item.key !== originalKey)) throw new Error('该标的已在监控列表中');
  if (originalKey === null) return [...list, { key, alias: name }];
  return list.map(item => item.key === originalKey ? { key, alias: name } : item);
}
export function buildManagedIndexRows(quotes: QuoteMap, enabled: unknown, list: unknown, everySec = 60, now = Date.now()) {
  const rows = buildRows(quotes, enabled, everySec, now);
  return normalizeIndexWatchlist(list).map(item => {
    const row = rows.find(value => value.key === item.key)!;
    return { ...row, canonicalName: row.name, alias: item.alias, name: item.alias || row.name, shortName: item.alias || row.shortName };
  });
}
export function normalizeStockAliases(value: unknown, symbols: readonly string[]): StockAliases {
  const source = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const aliases: StockAliases = {};
  for (const symbol of normalizeStockWatchlist(symbols)) { const alias = savedAlias(source[symbol]); if (alias) aliases[symbol] = alias; }
  return aliases;
}
export function saveStockTarget(value: unknown, aliases: unknown, originalSymbol: string | null, input: unknown, alias = '') {
  const symbols = normalizeStockWatchlist(value), symbol = normalizeStockSymbol(input), name = validateDisplayName(alias);
  let next: string[];
  if (originalSymbol === null) next = addStock(symbols, symbol);
  else {
    if (!symbols.includes(originalSymbol)) throw new Error('原标的已不存在，请重新选择');
    if (symbol !== originalSymbol && symbols.includes(symbol)) throw new Error(`${symbol} 已在自选中`);
    next = symbols.map(value => value === originalSymbol ? symbol : value);
  }
  const names = normalizeStockAliases(aliases, symbols);
  if (originalSymbol) delete names[originalSymbol];
  if (name) names[symbol] = name; else delete names[symbol];
  return { symbols: next, aliases: normalizeStockAliases(names, next) };
}
