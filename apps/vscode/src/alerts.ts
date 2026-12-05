import { INDEX_CATALOG, normalizeStockSymbol } from '@market-monitor/core';

export type AlertSide = 'upper' | 'lower';
export interface AlertCondition { threshold: number; triggered?: boolean; lastTs?: number }
export interface AlertRule { name: string; upper?: AlertCondition; lower?: AlertCondition }
export type AlertRules = Record<string, AlertRule>;
export function validateAlertId(id: unknown): asserts id is string {
  if (typeof id !== 'string') throw new Error('提醒标的不正确');
  if (id.startsWith('index:') && INDEX_CATALOG.some(item => item.key === id.slice(6))) return;
  if (id.startsWith('stock:') && normalizeStockSymbol(id.slice(6)) === id.slice(6)) return;
  throw new Error('提醒标的不正确');
}
export function parseAlertPrice(text: string): number | null {
  const value = text.trim();
  if (!value) return null;
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) || !Number.isFinite(Number(value))) throw new Error('请输入有效价格');
  return Number(value);
}
export function evaluateAlert(id: string, rule: AlertRule, quote: { last: number; ts: number; source: string }, now = Date.now()) {
  const definition = INDEX_CATALOG.find(item => id === `index:${item.key}`);
  const freshForMs = definition?.kind === 'score' || quote.source.includes('日度参考') ? 36 * 3600000 : 15 * 60000;
  if (!Number.isFinite(quote.last) || !Number.isFinite(quote.ts) || quote.ts <= 0 || quote.ts > now + 60000 || now - quote.ts > freshForMs) return [];
  const notifications: string[] = [];
  for (const side of ['upper', 'lower'] as const) {
    const condition = rule[side];
    if (!condition || !Number.isFinite(condition.threshold) || quote.ts <= (condition.lastTs || 0)) continue;
    condition.lastTs = quote.ts;
    const matches = side === 'upper' ? quote.last > condition.threshold : quote.last < condition.threshold;
    const unit = definition ? definition.valueUnit : id.endsWith('.HK') ? 'HKD' : 'USD';
    if (matches && !condition.triggered) notifications.push(`${rule.name} ${quote.last}${unit ? ` ${unit}` : ''} ${side === 'upper' ? '>' : '<'} ${condition.threshold}`);
    condition.triggered = matches;
  }
  return notifications;
}
