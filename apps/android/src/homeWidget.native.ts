import { NativeModules } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { mergeQuotes, mergeStockQuotes, normalizeIndexWatchlist, parseSnapshot, parseStockSnapshot } from '@market-monitor/core';
import { loadIndexSnapshot, loadStockSnapshot } from './marketClient.native';
import { MARKET_DATA_SOURCE } from './config';
import { readStockPreferences } from './stockPreferences';
import { indexWidgetRows, stockWidgetRows } from './widgetRows';

const bridge = NativeModules.MarketHome;
export async function syncHomeWidget(kind: 'index' | 'stock', rows: unknown[]) {
  if (bridge) await bridge.publish(kind, JSON.stringify(rows));
}
let running: Promise<void> | undefined;
export function refreshHomeWidget(): Promise<void> {
  if (running) return running;
  running = refresh().finally(() => { running = undefined; });
  return running;
}
async function refresh() {
  console.info('MarketHome refresh started');
  const native = JSON.parse(await bridge.getRows()) as { index: any[]; stock: any[] };
  const deadline = (ms: number): Promise<never> => bridge.deadline(ms);
  const results = await Promise.allSettled([
    (async () => {
      const prefs = JSON.parse(await AsyncStorage.getItem('market-monitor:preferences:v1') || 'null');
      const list = normalizeIndexWatchlist(prefs?.watchlist);
      let quotes = mergeQuotes({}, native.index.flatMap(row => row.quote ? [row.quote] : []));
      let everySec = 60;
      try {
        const cached = JSON.parse(await AsyncStorage.getItem('market-monitor:snapshot:v1') || 'null');
        if (cached?.url === MARKET_DATA_SOURCE) {
          const snapshot = parseSnapshot(cached.snapshot);
          if (!snapshot.demo) quotes = mergeQuotes(quotes, snapshot.quotes);
        }
      } catch { /* Native widget cache remains available. */ }
      try { const snapshot = await loadIndexSnapshot(MARKET_DATA_SOURCE, undefined, deadline); quotes = mergeQuotes(quotes, snapshot.quotes); everySec = snapshot.everySec; }
      catch { /* Never relabel retained data as a fresh quote. */ }
      const latest = JSON.parse(await AsyncStorage.getItem('market-monitor:preferences:v1') || 'null');
      await syncHomeWidget('index', indexWidgetRows(quotes, normalizeIndexWatchlist(latest?.watchlist), everySec));
    })(),
    (async () => {
      const prefs = await readStockPreferences(AsyncStorage);
      let quotes = mergeStockQuotes({}, native.stock.flatMap(row => row.quote ? [row.quote] : []), prefs.symbols);
      let everySec = 60;
      try {
        const cached = JSON.parse(await AsyncStorage.getItem('market-monitor:stocks:snapshot:v1') || 'null');
        if (cached?.url === MARKET_DATA_SOURCE) {
          const snapshot = parseStockSnapshot(cached.snapshot, prefs.symbols);
          if (!snapshot.demo) quotes = mergeStockQuotes(quotes, snapshot.quotes, prefs.symbols);
        }
      } catch { /* Keep native cache. */ }
      if (prefs.symbols.length) {
        try { const snapshot = await loadStockSnapshot(MARKET_DATA_SOURCE, prefs.symbols, undefined, deadline); quotes = mergeStockQuotes(quotes, snapshot.quotes, prefs.symbols); everySec = snapshot.everySec; }
        catch { /* Keep original quote times on failure. */ }
      }
      const latest = await readStockPreferences(AsyncStorage);
      await syncHomeWidget('stock', stockWidgetRows(quotes, latest.symbols, latest.aliases, everySec));
    })(),
  ]);
  if (results.some(result => result.status === 'rejected')) throw new Error('部分本地配置未能读取，已保留原有小组件和提醒。');
  console.info('MarketHome refresh finished');
}
