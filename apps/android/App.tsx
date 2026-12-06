import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StatusBar, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { buildManagedIndexRows, IndexWatchItem, mergeQuotes, moveWatchItem, normalizeIndexWatchlist, parseSnapshot, QuoteMap, saveIndexTarget } from '@market-monitor/core';
import StockMonitor, { StockMonitorHandle } from './src/StockMonitor';
import IndexEditor from './src/IndexEditor';
import { MARKET_DATA_SOURCE } from './src/config';
import { loadIndexSnapshot } from './src/marketClient';
import { palettes, ThemeColors, ThemeContext, ThemeMode, ThemeScheme } from './src/theme';
import { syncTheme } from './src/themeEnvironment';
import HistoryModal, { HistoryTarget } from './src/HistoryModal';
import TrendIcon from './src/TrendIcon';
import { syncHomeWidget } from './src/homeWidget';
import { indexWidgetRows } from './src/widgetRows';
import { HomeSettings } from './src/HomeControls';
import SortableList, { SortScrollContext } from './src/SortableList';
import { useAutoRefresh } from './src/useAutoRefresh';
import PriceMonitor from './src/PriceMonitor';
import AboutSettings, { useAppUpdate } from './src/AboutSettings';

const PREFS = 'market-monitor:preferences:v1', CACHE = 'market-monitor:snapshot:v1';
function Monitor() {
  const scroll = useRef<ScrollView>(null);
  const scrollOffset = useRef(0);
  const [dragging, setDragging] = useState(false);
  const sortScroll = useMemo(() => ({ scroll, offset: scrollOffset, onDragging: setDragging }), []);
  const stocks = useRef<StockMonitorHandle>(null);
  const [stockLoading, setStockLoading] = useState(false);
  const [tab, setTab] = useState<'indices' | 'stocks'>('indices');
  const [watchlist, setWatchlist] = useState<IndexWatchItem[]>(() => normalizeIndexWatchlist(undefined));
  const [editor, setEditor] = useState<{ originalKey: string | null } | null>(null), [manageError, setManageError] = useState('');
  const [history, setHistory] = useState<HistoryTarget | null>(null);
  const [quotes, setQuotes] = useState<QuoteMap>({}), [everySec, setEverySec] = useState(60);
  const [demo, setDemo] = useState(false), [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false), [error, setError] = useState('');
  const [receivedKeys, setReceivedKeys] = useState<string[] | null>(null);
  const [settings, setSettings] = useState(false);
  const appUpdate = useAppUpdate(settings);
  const [themeMode, setThemeMode] = useState<ThemeMode>('system');
  const systemScheme = useColorScheme();
  const scheme: ThemeScheme = themeMode === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : themeMode;
  const c = palettes[scheme], s = useMemo(() => createStyles(c), [c]);
  useEffect(() => { syncTheme(themeMode, scheme, c); }, [themeMode, scheme, c]);
  const sequence = useRef(0), inflight = useRef(false);
  const request = useRef<AbortController | null>(null);
  const pendingRefresh = useRef(false), mounted = useRef(true);
  const latestRefresh = useRef<() => Promise<void>>(async () => {});
  const demoRef = useRef(false);
  const quotesRef = useRef<QuoteMap>({});
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; request.current?.abort(); };
  }, []);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const saved = await AsyncStorage.multiGet([PREFS, CACHE]);
        const prefs = JSON.parse(saved[0][1] || 'null');
        if (!alive) return;
        if (prefs) { const list = normalizeIndexWatchlist(prefs.watchlist); setWatchlist(list); setThemeMode(prefs.themeMode === 'dark' || prefs.themeMode === 'light' ? prefs.themeMode : 'system'); }
        const stored = saved[1][1] ? JSON.parse(saved[1][1]) : null;
        const cache = stored?.url === MARKET_DATA_SOURCE ? parseSnapshot(stored.snapshot) : null;
        if (cache && alive) { quotesRef.current = mergeQuotes({}, cache.quotes); setQuotes(quotesRef.current); setEverySec(cache.everySec); setDemo(cache.demo); demoRef.current = cache.demo; }
      } catch { if (alive) setError('本地记录未能恢复，请重新打开或刷新。'); }
      finally { if (alive) setReady(true); }
    })();
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (ready) AsyncStorage.setItem(PREFS, JSON.stringify({ watchlist, themeMode })).catch(() => setManageError('设置保存失败，请重试。'));
  }, [ready, watchlist, themeMode]);
  const loadQuotes = useCallback(async () => {
    if (!ready || !mounted.current) return;
    if (inflight.current) { pendingRefresh.current = true; return; }
    const seq = sequence.current;
    inflight.current = true; setLoading(true);
    try {
      const controller = new AbortController(); request.current = controller;
      const snapshot = await loadIndexSnapshot(MARKET_DATA_SOURCE, controller.signal);
      if (seq !== sequence.current || !mounted.current) return;
      const changedMode = snapshot.demo !== demoRef.current;
      setReceivedKeys(snapshot.quotes.map(quote => quote.key));
      demoRef.current = snapshot.demo;
      quotesRef.current = mergeQuotes(changedMode ? {} : quotesRef.current, snapshot.quotes);
      setQuotes(quotesRef.current);
      setEverySec(snapshot.everySec); setDemo(snapshot.demo); setError('');
      await AsyncStorage.setItem(CACHE, JSON.stringify({ url: MARKET_DATA_SOURCE, snapshot: { ok: true, ...snapshot, quotes: Object.values(quotesRef.current) } }));
    } catch (e) { if (seq === sequence.current) setError(e instanceof Error ? e.message : '网络请求失败'); }
    finally {
      inflight.current = false;
      if (mounted.current) {
        setLoading(false);
        if (pendingRefresh.current) { pendingRefresh.current = false; setTimeout(() => { void latestRefresh.current(); }, 0); }
      }
    }
  }, [ready]);
  useEffect(() => {
    return () => { sequence.current++; request.current?.abort(); };
  }, [loadQuotes, everySec]);
  const { refresh, now, countdown } = useAutoRefresh(loadQuotes, everySec, ready);
  latestRefresh.current = refresh;
  const rows = buildManagedIndexRows(quotes, watchlist.map(item => item.key), watchlist, everySec, now);
  useEffect(() => {
    if (ready && !demo) void syncHomeWidget('index', indexWidgetRows(quotes, watchlist, everySec)).catch(() => {});
  }, [ready, demo, quotes, watchlist, everySec]);
  const missing = receivedKeys === null ? [] : rows.filter(row => !receivedKeys.includes(row.key));
  const saveTarget = (key: string, alias: string) => {
    if (!editor) return;
    try {
      const original = editor.originalKey;
      setWatchlist(saveIndexTarget(watchlist, original, key, alias));
      setEditor(null); setManageError('');
    } catch (e) { setManageError(e instanceof Error ? e.message : '标的保存失败'); }
  };
  const deleteTarget = (key: string) => {
    setWatchlist(previous => previous.filter(item => item.key !== key));
    setEditor(null); setManageError('');
  };
  const settingsContent = <>
    <HomeSettings />
    <Text style={s.name}>外观主题</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel="外观主题" style={s.options}>{(['dark', 'light', 'system'] as const).map(mode => <Pressable key={mode} accessibilityRole="radio" aria-checked={themeMode === mode} disabled={!ready} onPress={() => setThemeMode(mode)} style={[s.option, themeMode === mode && s.optionSelected]}><Text style={s.buttonText}>{mode === 'dark' ? '暗色' : mode === 'light' ? '亮色' : '跟随系统'}</Text></Pressable>)}</View>
    <Text style={s.name}>添加标的</Text>
    <View style={s.options}>
      <Pressable accessibilityRole="button" disabled={!ready} onPress={() => { setTab('indices'); setEditor({ originalKey: null }); setManageError(''); }} style={s.option}><Text style={s.buttonText}>添加指数</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={() => { stocks.current?.startAdd(); setTab('stocks'); }} style={s.option}><Text style={s.buttonText}>添加个股</Text></Pressable>
    </View>
    <AboutSettings update={appUpdate} />
  </>;
  return <ThemeContext.Provider value={c}><SortScrollContext.Provider value={sortScroll}><SafeAreaView testID="market-app" style={s.safe}>
    <StatusBar barStyle={scheme === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={c.bg} />
    <ScrollView ref={scroll} testID="market-scroll" scrollEnabled={!dragging} onScroll={event => { scrollOffset.current = event.nativeEvent.contentOffset.y; }} scrollEventThrottle={16} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" alwaysBounceVertical refreshControl={<RefreshControl enabled={!settings && !dragging} refreshing={tab === 'indices' ? loading : stockLoading} onRefresh={() => { if (tab === 'indices') void refresh(); else void stocks.current?.refresh(); }} tintColor={c.brand} colors={[c.brand]} progressBackgroundColor={c.panel} />}>
      <View style={s.header}><Text style={s.title}>{tab === 'indices' ? '指数监控' : '个股监控'}</Text><Pressable accessibilityRole="button" aria-expanded={settings} onPress={() => setSettings(!settings)} style={s.button}><Text style={s.buttonText}>设置</Text></Pressable></View>
      <View style={s.tabs}>{(['indices', 'stocks'] as const).map(value => <Pressable key={value} accessibilityRole="tab" aria-selected={tab === value} onPress={() => setTab(value)} style={[s.tab, tab === value && s.activeTab]}><Text style={s.tabText}>{value === 'indices' ? '指数' : '个股'}</Text></Pressable>)}</View>
      {tab === 'stocks' ? <StockMonitor ref={stocks} url={MARKET_DATA_SOURCE} settingsOpen={settings} settingsContent={settingsContent} onRefreshingChange={setStockLoading} onEditStart={() => { setSettings(true); scroll.current?.scrollTo({ y: 0, animated: true }); }} /> : <>
      {settings && <View testID="market-settings" style={s.settings}>
        {settingsContent}
        {editor && <IndexEditor key={editor.originalKey || 'add'} list={watchlist} originalKey={editor.originalKey} onSave={saveTarget} onCancel={() => { setEditor(null); setManageError(''); }} />}
      </View>}
      {!!manageError && <Text accessibilityRole="alert" style={s.warning}>{manageError}</Text>}
      {demo && <Text style={s.warning}>演示模式 · 当前数值不是实际行情</Text>}
      {!!error && <Text accessibilityRole="alert" style={s.warning}>{error}。已有报价保留原时间。</Text>}
      {!error && missing.length > 0 && <Text accessibilityRole="alert" style={s.warning}>本次未取得报价：{missing.map(row => row.name).join('、')}。部分海外数据源可能受当前网络影响，已有报价保留原时间。</Text>}
      <View style={s.toolbar}><Text style={[s.muted, s.flex]}>按住 ≡ 拖动排序</Text><Text testID="index-refresh-countdown" style={s.countdown}>{countdown}</Text><Pressable onPress={refresh} disabled={loading}><Text style={s.buttonText}>{loading ? '更新中…' : '↻ 刷新'}</Text></Pressable></View>
      {!ready && <ActivityIndicator color={c.brand} />}
      <SortableList items={rows} keyOf={row => row.key} nameOf={row => row.name} disabled={!ready} onMove={(source, target) => setWatchlist(previous => moveWatchItem(previous, source, target, item => item.key))} renderItem={(row, handle) => <View testID={`index-card-${row.key}`} style={[s.card, row.stale && s.stale]}>
        <View style={s.row}>{handle}<View style={s.flex}><Text style={s.name}>{row.name}</Text>{!!row.alias && <Text style={s.detail}>{row.canonicalName}</Text>}</View><TrendIcon name={row.name} onPress={() => setHistory({ kind: 'index', id: row.key, name: row.name, subtitle: row.canonicalName })} /><Pressable accessibilityRole="button" accessibilityLabel={`删除 ${row.name}`} onPress={() => deleteTarget(row.key)}><Text style={s.buttonText}>删除</Text></Pressable></View>
        <View style={s.quoteArea}>
          <View style={s.quotePrice}><Text testID={`index-price-${row.key}`} style={[s.price, row.stale && { opacity: 0.5 }]}>{row.priceText}</Text><Text style={s.muted}>{row.ageText}{row.stale && row.source ? ' · 数据偏旧' : ''}</Text>{row.source.includes('日度参考价') && <Text style={s.muted}>{row.source}</Text>}</View>
          <View style={s.quoteRight}><Text style={[s.change, row.stale && { opacity: 0.5 }, row.tone === 'up' && { color: c.up }, row.tone === 'down' && { color: c.down }]}>{row.changeText}</Text><PriceMonitor id={`index:${row.key}`} name={row.name} unit={row.valueUnit} price={demo ? undefined : quotes[row.key]?.last} decimals={row.decimals} disabled={!ready || demo} /></View>
        </View>
      </View>} />
      {!watchlist.length && <Text style={s.muted}>监控列表为空，请打开“设置”添加指数。</Text>}
      <Text style={s.footer}>涨红跌绿 · 情绪变化以点计</Text>
      </>}
    </ScrollView>
    {history && <HistoryModal key={`${history.kind}:${history.id}`} target={history} url={MARKET_DATA_SOURCE} onClose={() => setHistory(null)} onEdit={() => { setEditor({ originalKey: history.id }); setHistory(null); setManageError(''); setSettings(true); scroll.current?.scrollTo({ y: 0, animated: true }); }} />}
  </SafeAreaView></SortScrollContext.Provider></ThemeContext.Provider>;
}
export default function App() { return <SafeAreaProvider><Monitor /></SafeAreaProvider>; }
const createStyles = (c: ThemeColors) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg }, body: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, marginBottom: 8 },
  title: { color: c.text, fontSize: 24, fontWeight: '700' },
  tabs: { flexDirection: 'row', backgroundColor: c.panel, borderRadius: 10, padding: 3, gap: 4, marginBottom: 4 }, tab: { flex: 1, minHeight: 38, paddingHorizontal: 12, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 8 }, activeTab: { backgroundColor: c.line }, tabText: { color: c.brand, fontSize: 15, fontWeight: '600' },
  muted: { color: c.muted, fontSize: 11, lineHeight: 18 }, toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', minHeight: 32, marginVertical: 6 },
  countdown: { color: c.muted, fontSize: 11, marginRight: 12, fontVariant: ['tabular-nums'] },
  button: { borderRadius: 8, minHeight: 40, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: c.line, justifyContent: 'center' }, buttonText: { color: c.brand, fontSize: 13 },
  card: { backgroundColor: c.panel, borderColor: c.line, borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 8 }, stale: { borderStyle: 'dashed' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 }, flex: { flex: 1 }, name: { color: c.text, fontSize: 13, fontWeight: '600' },
  detail: { color: c.muted, fontSize: 10, marginTop: 5, lineHeight: 16 },
  quoteArea: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 4 }, quotePrice: { flexGrow: 1, flexShrink: 1, gap: 3 }, quoteRight: { alignItems: 'flex-end', marginLeft: 'auto', gap: 4, maxWidth: '100%' },
  price: { color: c.text, fontSize: 20, fontVariant: ['tabular-nums'], fontWeight: '600' }, change: { color: c.muted, fontSize: 14, fontVariant: ['tabular-nums'] },
  settings: { backgroundColor: c.panel, padding: 16, borderRadius: 12, gap: 12, marginTop: 14, marginBottom: 16 },
  options: { flexDirection: 'row', gap: 10 }, option: { flex: 1, padding: 12, alignItems: 'center', borderWidth: 1, borderColor: c.line, borderRadius: 8 }, optionSelected: { borderColor: c.brand, backgroundColor: c.line },
  warning: { color: c.warning, marginTop: 14, fontSize: 12, lineHeight: 20 }, footer: { color: c.muted, fontSize: 11, textAlign: 'center', marginTop: 16 },
});
