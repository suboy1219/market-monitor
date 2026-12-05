import { HistoryRequest, HistorySnapshot, IndexSnapshot, StockSnapshot } from '@market-monitor/core';
import { rpc } from './bridge';
export const loadIndexSnapshot = (_source: string, signal?: AbortSignal) => rpc<IndexSnapshot>('market.indices', {}, signal);
export const loadStockSnapshot = (_source: string, symbols: readonly string[], signal?: AbortSignal) => rpc<StockSnapshot>('market.stocks', { symbols }, signal);
export const loadHistorySnapshot = (_source: string, request: HistoryRequest, signal?: AbortSignal, force = false, cached?: HistorySnapshot) => rpc<HistorySnapshot>('market.history', { request, force, cached }, signal);
