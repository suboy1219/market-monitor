import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, RefreshControl, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { buildManagedIndexRows, fetchIndexSnapshot, IndexWatchItem, mergeQuotes, normalizeEnabled, normalizeIndexWatchlist, parseSnapshot, QuoteMap, saveIndexTarget, validateApiUrl } from '@market-monitor/core';
import StockMonitor from './src/StockMonitor';
import IndexEditor from './src/IndexEditor';

const PREFS = 'market-monitor:preferences:v1', CACHE = 'market-monitor:snapshot:v1';
const DEFAULT_URL = Platform.OS === 'web'
  ? (globalThis as { location?: { origin: string } }).location?.origin || 'http://127.0.0.1:4173'
  : 'http://10.0.2.2:8787';
const c = { bg: '#0b1118', panel: '#121d28', line: '#233446', text: '#ecf3f9', muted: '#91a4b7', brand: '#76e0ca', up: '#f47979', down: '#6ed5af' };
async function transport(url: string, controller: AbortController): Promise<unknown> {
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`行情服务 HTTP ${response.status}`);
    return await response.json();
  } finally { clearTimeout(timer); }
}
function Monitor() {
  const scroll = useRef<ScrollView>(null);
  const [tab, setTab] = useState<'indices' | 'stocks'>('indices');
  const [url, setUrl] = useState(DEFAULT_URL), [draft, setDraft] = useState(DEFAULT_URL);
  const [enabled, setEnabled] = useState<string[]>(normalizeEnabled(null));
  const [watchlist, setWatchlist] = useState<IndexWatchItem[]>(() => normalizeIndexWatchlist(undefined));
  const [editor, setEditor] = useState<{ originalKey: string | null } | null>(null), [manageError, setManageError] = useState('');
  const [quotes, setQuotes] = useState<QuoteMap>({}), [everySec, setEverySec] = useState(60);
  const [demo, setDemo] = useState(false), [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false), [error, setError] = useState('');
  const [settings, setSettings] = useState(false), [onlySelected, setOnlySelected] = useState(false);
  const [cardSize, setCardSize] = useState<'large' | 'small'>('large');
  const compact = cardSize === 'small';
  const [now, setNow] = useState(Date.now());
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
        if (prefs) { const base = validateApiUrl(prefs.url); const list = normalizeIndexWatchlist(prefs.watchlist); setWatchlist(list); setUrl(base); setDraft(base); setEnabled(normalizeEnabled(prefs.enabled).filter(key => list.some(item => item.key === key))); setCardSize(prefs.cardSize === 'small' ? 'small' : 'large'); }
        const stored = saved[1][1] ? JSON.parse(saved[1][1]) : null;
        const cache = stored?.url === (prefs?.url || DEFAULT_URL) ? parseSnapshot(stored.snapshot) : null;
        if (cache && alive) { quotesRef.current = mergeQuotes({}, cache.quotes); setQuotes(quotesRef.current); setEverySec(cache.everySec); setDemo(cache.demo); demoRef.current = cache.demo; }
      } catch { if (alive) setError('本地记录未能恢复，请检查服务地址。'); }
      finally { if (alive) setReady(true); }
    })();
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (ready) AsyncStorage.setItem(PREFS, JSON.stringify({ url, enabled, watchlist, cardSize })).catch(() => setManageError('设置保存失败，请重试。'));
  }, [ready, url, enabled, watchlist, cardSize]);
  const refresh = useCallback(async () => {
    if (!ready || !mounted.current) return;
    if (inflight.current) { pendingRefresh.current = true; return; }
    const seq = sequence.current;
    inflight.current = true; setLoading(true);
    try {
      const controller = new AbortController(); request.current = controller;
      const snapshot = await fetchIndexSnapshot(url, target => transport(target, controller));
      if (seq !== sequence.current || !mounted.current) return;
      const changedMode = snapshot.demo !== demoRef.current;
      demoRef.current = snapshot.demo;
      quotesRef.current = mergeQuotes(changedMode ? {} : quotesRef.current, snapshot.quotes);
      setQuotes(quotesRef.current);
      setEverySec(snapshot.everySec); setDemo(snapshot.demo); setError(''); setNow(Date.now());
      await AsyncStorage.setItem(CACHE, JSON.stringify({ url, snapshot: { ok: true, ...snapshot, quotes: Object.values(quotesRef.current) } }));
    } catch (e) { if (seq === sequence.current) setError(e instanceof Error ? e.message : '网络请求失败'); }
    finally {
      inflight.current = false;
      if (mounted.current) {
        setLoading(false);
        if (pendingRefresh.current) { pendingRefresh.current = false; setTimeout(() => { void latestRefresh.current(); }, 0); }
      }
    }
  }, [ready, url]);
  latestRefresh.current = refresh;
  useEffect(() => {
    void refresh();
    const poll = setInterval(() => { if (AppState.currentState === 'active') void refresh(); }, everySec * 1000);
    const age = setInterval(() => setNow(Date.now()), 15000);
    const sub = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => { clearInterval(poll); clearInterval(age); sub.remove(); sequence.current++; request.current?.abort(); };
  }, [refresh, everySec]);
  const rows = buildManagedIndexRows(quotes, enabled, watchlist, everySec, now).filter(row => !onlySelected || row.enabled);
  const saveTarget = (key: string, alias: string) => {
    if (!editor) return;
    try {
      const original = editor.originalKey;
      setWatchlist(saveIndexTarget(watchlist, original, key, alias));
      setEnabled(previous => original === null ? [...previous, key] : previous.map(value => value === original ? key : value));
      setEditor(null); setManageError('');
    } catch (e) { setManageError(e instanceof Error ? e.message : '标的保存失败'); }
  };
  const deleteTarget = (key: string) => {
    setWatchlist(previous => previous.filter(item => item.key !== key)); setEnabled(previous => previous.filter(value => value !== key));
    setEditor(null); setManageError('');
  };
  const toggle = (key: string) => setEnabled(previous => previous.includes(key) ? previous.filter(x => x !== key) : [...previous, key]);
  const saveUrl = () => {
    try {
      const base = validateApiUrl(draft);
      if (base === url) { setSettings(false); void refresh(); return; }
      sequence.current++; request.current?.abort(); quotesRef.current = {}; setQuotes({}); setDemo(false); demoRef.current = false; setUrl(base); setDraft(base); setSettings(false);
      AsyncStorage.removeItem(CACHE).catch(() => {});
    } catch (e) { setError(e instanceof Error ? e.message : '服务地址无效'); }
  };
  return <SafeAreaView style={s.safe}>
    <StatusBar barStyle="light-content" backgroundColor={c.bg} />
    <ScrollView ref={scroll} contentContainerStyle={s.body} refreshControl={tab === 'indices' ? <RefreshControl refreshing={loading} onRefresh={refresh} tintColor={c.brand} /> : undefined}>
      <View style={s.header}><View><Text style={s.eyebrow}>MARKET MONITOR</Text><Text style={s.title}>{tab === 'indices' ? '指数监控' : '个股监控'}</Text></View><Pressable accessibilityRole="button" onPress={() => setSettings(!settings)} style={s.button}><Text style={s.buttonText}>设置</Text></Pressable></View>
      <Text style={s.subtitle}>全球市场，一屏关注</Text>
      <View style={s.tabs}>{(['indices', 'stocks'] as const).map(value => <Pressable key={value} accessibilityRole="tab" aria-selected={tab === value} onPress={() => setTab(value)} style={[s.tab, tab === value && s.activeTab]}><Text style={s.tabText}>{value === 'indices' ? '指数' : '个股'}</Text></Pressable>)}</View>
      {settings && <View style={s.settings}>
        <Text style={s.name}>标的显示大小</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="标的显示大小" style={s.sizeOptions}>{(['large', 'small'] as const).map(size => <Pressable key={size} accessibilityRole="radio" aria-checked={cardSize === size} disabled={!ready} onPress={() => setCardSize(size)} style={[s.sizeOption, cardSize === size && s.sizeOptionSelected]}><Text style={s.buttonText}>{size === 'large' ? '大号' : '小号'}</Text></Pressable>)}</View>
        <Text style={s.muted}>小号一屏显示更多标的，大号更易阅读。选择后立即生效并自动保存，适用于指数和个股。</Text>
        <Text style={s.name}>行情服务地址</Text><TextInput accessibilityLabel="行情服务地址" style={s.input} value={draft} onChangeText={setDraft} autoCapitalize="none" autoCorrect={false} keyboardType="url" /><Text style={s.muted}>{Platform.OS === 'web' ? '浏览器默认连接当前预览服务；其他地址需要允许浏览器跨域访问。' : '模拟器使用 10.0.2.2；真机填写电脑局域网地址。'}</Text><Pressable onPress={saveUrl} style={s.button}><Text style={s.buttonText}>保存并连接</Text></Pressable>
      </View>}
      {tab === 'stocks' ? <StockMonitor url={url} compact={compact} onEditStart={() => scroll.current?.scrollTo({ y: 0, animated: true })} /> : <>
      <View style={s.summary}><Text style={s.summaryText}>已关注 {enabled.length} / {watchlist.length}</Text><Text style={s.muted}>前台每 {everySec} 秒更新</Text></View>
      <View style={s.toolbar}><Text style={s.name}>监控标的</Text><Pressable accessibilityRole="button" disabled={!ready} onPress={() => { setEditor({ originalKey: null }); setManageError(''); }}><Text style={s.buttonText}>添加标的</Text></Pressable></View>
      {editor && <IndexEditor key={editor.originalKey || 'add'} list={watchlist} originalKey={editor.originalKey} onSave={saveTarget} onCancel={() => { setEditor(null); setManageError(''); }} />}
      {!!manageError && <Text accessibilityRole="alert" style={s.warning}>{manageError}</Text>}
      {demo && <Text style={s.warning}>演示模式 · 当前数值不是实际行情</Text>}
      {!!error && <Text accessibilityRole="alert" style={s.warning}>{error}。已有报价保留原时间。</Text>}
      <View style={s.toolbar}><Pressable onPress={() => setOnlySelected(!onlySelected)}><Text style={s.buttonText}>{onlySelected ? '显示全部' : '只看关注'}</Text></Pressable><Pressable onPress={refresh} disabled={loading}><Text style={s.buttonText}>{loading ? '更新中…' : '↻ 刷新'}</Text></Pressable></View>
      {!ready && <ActivityIndicator color={c.brand} />}
      {rows.map(row => <View key={row.key} testID={`index-card-${row.key}`} style={[s.card, compact && s.compactCard, row.stale && s.stale]}>
        <View style={s.row}><Pressable accessibilityRole="checkbox" aria-checked={row.enabled} accessibilityLabel={`${row.name} ${row.priceText} ${row.changeText}`} onPress={() => toggle(row.key)} style={[s.row, s.flex]}><Text style={[s.check, compact && s.compactCheck]}>{row.enabled ? '☑' : '☐'}</Text><View style={s.flex}><Text style={[s.name, compact && s.compactName]}>{row.name}</Text>{!!row.alias && <Text style={s.detail}>{row.canonicalName}</Text>}</View></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`编辑 ${row.name}`} onPress={() => { setEditor({ originalKey: row.key }); setManageError(''); scroll.current?.scrollTo({ y: 0, animated: true }); }}><Text style={s.buttonText}>编辑</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`删除 ${row.name}`} onPress={() => deleteTarget(row.key)}><Text style={s.buttonText}>删除</Text></Pressable></View>
        {!compact && <Text style={s.detail}>{row.description}</Text>}
        <View style={[s.values, compact && s.compactValues, row.stale && { opacity: 0.5 }]}><Text style={[s.price, compact && s.compactPrice]}>{row.priceText}</Text><Text style={[s.change, compact && s.compactChange, row.tone === 'up' && { color: c.up }, row.tone === 'down' && { color: c.down }]}>{row.changeText}</Text></View>
        <Text style={s.muted}>{row.ageText}{row.stale && row.source ? ' · 数据偏旧' : ''}{row.source ? ` · ${row.source}` : ''}</Text>
      </View>)}
      {!watchlist.length && <Text style={s.muted}>监控列表为空，点击“添加标的”从行情目录重新添加。</Text>}
      {onlySelected && !rows.length && !!watchlist.length && <Text style={s.muted}>尚未关注指数，切换“显示全部”后点击名称关注。</Text>}
      <Text style={s.footer}>涨红跌绿 · 情绪变化以点计 · 点击名称切换关注</Text>
      </>}
    </ScrollView>
  </SafeAreaView>;
}
export default function App() { return <SafeAreaProvider><Monitor /></SafeAreaProvider>; }
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg }, body: { padding: 20, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, eyebrow: { color: c.brand, fontSize: 11, letterSpacing: 2 },
  title: { color: c.text, fontSize: 32, fontWeight: '700', marginTop: 7 }, subtitle: { color: c.muted, marginTop: 10, marginBottom: 24 },
  tabs: { flexDirection: 'row', backgroundColor: c.panel, borderRadius: 10, padding: 4, gap: 4, marginBottom: 20 }, tab: { flex: 1, padding: 12, alignItems: 'center', borderRadius: 8 }, activeTab: { backgroundColor: c.line }, tabText: { color: c.brand, fontSize: 15, fontWeight: '600' },
  summary: { padding: 16, borderRadius: 12, backgroundColor: c.panel, gap: 7 }, summaryText: { color: c.brand, fontSize: 18, fontWeight: '600' },
  muted: { color: c.muted, fontSize: 11, lineHeight: 18 }, toolbar: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: 18 },
  button: { borderRadius: 8, padding: 10, backgroundColor: c.line, alignSelf: 'flex-start' }, buttonText: { color: c.brand, fontSize: 13 },
  card: { backgroundColor: c.panel, borderColor: c.line, borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 12 }, stale: { borderStyle: 'dashed' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 }, flex: { flex: 1 }, check: { color: c.brand, fontSize: 22 }, name: { color: c.text, fontSize: 15, fontWeight: '600' },
  detail: { color: c.muted, fontSize: 10, marginTop: 5, lineHeight: 16 }, values: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginVertical: 14 },
  price: { color: c.text, fontSize: 28, fontVariant: ['tabular-nums'], fontWeight: '600' }, change: { color: c.muted, fontSize: 18, fontVariant: ['tabular-nums'] },
  settings: { backgroundColor: c.panel, padding: 16, borderRadius: 12, gap: 12, marginTop: 14 }, input: { color: c.text, borderWidth: 1, borderColor: c.line, borderRadius: 8, padding: 10 },
  sizeOptions: { flexDirection: 'row', gap: 10 }, sizeOption: { flex: 1, padding: 12, alignItems: 'center', borderWidth: 1, borderColor: c.line, borderRadius: 8 }, sizeOptionSelected: { borderColor: c.brand, backgroundColor: c.line },
  compactCard: { padding: 10, borderRadius: 10, marginBottom: 8 }, compactName: { fontSize: 13 }, compactCheck: { fontSize: 18 },
  compactValues: { marginVertical: 4 }, compactPrice: { fontSize: 20 }, compactChange: { fontSize: 14 },
  warning: { color: '#f5c276', marginTop: 14, fontSize: 12, lineHeight: 20 }, footer: { color: c.muted, fontSize: 11, textAlign: 'center', marginTop: 16 },
});
