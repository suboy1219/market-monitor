import { normalizeStockAliases, normalizeStockWatchlist, StockAliases } from '@market-monitor/core';

export const STOCK_PREFERENCES_KEY = 'market-monitor:stocks:preferences:v2';
const LEGACY_LIST = 'market-monitor:stocks:watchlist:v1', LEGACY_ALIASES = 'market-monitor:stocks:aliases:v1';
export interface StockPreferences { symbols: string[]; aliases: StockAliases }
interface Storage {
  multiGet(keys: string[]): Promise<readonly (readonly [string, string | null])[]>;
  setItem(key: string, value: string): Promise<unknown>;
}

export async function readStockPreferences(storage: Storage): Promise<StockPreferences> {
  const values = new Map(await storage.multiGet([STOCK_PREFERENCES_KEY, LEGACY_LIST, LEGACY_ALIASES]));
  const current = values.get(STOCK_PREFERENCES_KEY);
  if (current !== null && current !== undefined) {
    const saved = JSON.parse(current);
    if (saved?.schemaVersion !== 2 || !Array.isArray(saved.symbols)) throw new Error('Invalid saved stock preferences');
    const symbols = normalizeStockWatchlist(saved.symbols);
    return { symbols, aliases: normalizeStockAliases(saved.aliases, symbols) };
  }
  const legacy = JSON.parse(values.get(LEGACY_LIST) || '[]');
  if (!Array.isArray(legacy)) throw new Error('Invalid saved stock watchlist');
  const symbols = normalizeStockWatchlist(legacy);
  let aliases: unknown = {};
  try { aliases = JSON.parse(values.get(LEGACY_ALIASES) || '{}'); }
  catch { /* A corrupt display name must not discard a valid symbol list. */ }
  return { symbols, aliases: normalizeStockAliases(aliases, symbols) };
}

export async function writeStockPreferences(storage: Storage, preferences: StockPreferences): Promise<void> {
  const symbols = normalizeStockWatchlist(preferences.symbols);
  // One document commits symbols and aliases together. Keep the old keys for
  // migration; reading and quote-cache failures never write empty defaults.
  await storage.setItem(STOCK_PREFERENCES_KEY, JSON.stringify({ schemaVersion: 2, symbols,
    aliases: normalizeStockAliases(preferences.aliases, symbols) }));
}
