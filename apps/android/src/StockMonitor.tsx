import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { buildStockRows, MAX_STOCKS, mergeStockQuotes, moveWatchItem, normalizeStockAliases, parseStockSnapshot, saveStockTarget, STOCK_RECOMMENDATIONS, STOCK_EXAMPLES, StockAliases, StockQuoteMap } from '@market-monitor/core';
import { loadStockSnapshot } from './marketClient';
import { ThemeColors, useThemeColors } from './theme';
import HistoryModal, { HistoryTarget } from './HistoryModal';
import TrendIcon from './TrendIcon';
import { syncHomeWidget } from './homeWidget';
import { stockWidgetRows } from './widgetRows';
import { readStockPreferences, StockPreferences, writeStockPreferences } from './stockPreferences';
import SortableList from './SortableList';
import { useAutoRefresh } from './useAutoRefresh';
import PriceMonitor from './PriceMonitor';

const CACHE = 'market-monitor:stocks:snapshot:v1';

export interface StockMonitorHandle { refresh: () => Promise<void>; startAdd: () => void }
interface StockMonitorProps {
  url: string; settingsOpen: boolean; settingsContent: React.ReactNode;
  onEditStart: () => void; onRefreshingChange: (refreshing: boolean) => void;
}
export default forwardRef<StockMonitorHandle, StockMonitorProps>(function StockMonitor({ url, settingsOpen, settingsContent, onEditStart, onRefreshingChange }, ref) {
  const c = useThemeColors(), s = useMemo(() => createStyles(c), [c]);
  const [symbols, setSymbols] = useState<string[]>([]), [input, setInput] = useState('');
  const [aliases, setAliases] = useState<StockAliases>({}), [alias, setAlias] = useState(''), [editing, setEditing] = useState<string | null>(null);
  const [quotes, setQuotes] = useState<StockQuoteMap>({}), [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false), [everySec, setEverySec] = useState(60);
  const [saving, setSaving] = useState(false);
  const [demo, setDemo] = useState(false), [error, setError] = useState(''), [inputError, setInputError] = useState('');
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [history, setHistory] = useState<HistoryTarget | null>(null);
  const quotesRef = useRef<StockQuoteMap>({}), mode = useRef(false), generation = useRef(0);
  const request = useRef<AbortController | null>(null), activeUrl = useRef(url);
  const mounted = useRef(true), savingRef = useRef(false);
  const symbolsRef = useRef(symbols); symbolsRef.current = symbols;
  const symbolSet = [...symbols].sort().join(',');
  useEffect(() => { onRefreshingChange(loading); }, [loading, onRefreshingChange]);
  useEffect(() => () => onRefreshingChange(false), [onRefreshingChange]);
  useEffect(() => {
    let alive = true; mounted.current = true;
    (async () => {
      try {
        const saved = await readStockPreferences(AsyncStorage);
        if (!alive) return;
        setSymbols(saved.symbols); setAliases(saved.aliases);
        try {
          const raw = await AsyncStorage.getItem(CACHE);
          const cached = raw ? JSON.parse(raw) : null;
          if (!alive) return;
          if (cached?.url === url) {
            const snapshot = parseStockSnapshot(cached.snapshot, saved.symbols);
            quotesRef.current = mergeStockQuotes({}, snapshot.quotes, saved.symbols);
            setQuotes(quotesRef.current); mode.current = snapshot.demo; setDemo(snapshot.demo); setEverySec(snapshot.everySec);
          }
        } catch { if (alive) setError('本地报价未能恢复，自选已保留，将重新请求行情。'); }
        if (alive) setReady(true);
      } catch { if (alive) setError('本地自选未能读取，请重新打开应用。已保存的自选不会被覆盖。'); }
    })();
    return () => { alive = false; mounted.current = false; };
  }, []);
  const loadQuotes = useCallback(async () => {
    const symbols = symbolsRef.current;
    if (!ready || !symbols.length || request.current) return;
    const seq = generation.current, controller = new AbortController();
    request.current = controller; setLoading(true);
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const snapshot = await loadStockSnapshot(url, symbols, controller.signal);
      if (seq !== generation.current) return;
      quotesRef.current = mergeStockQuotes(snapshot.demo !== mode.current ? {} : quotesRef.current, snapshot.quotes, symbols);
      mode.current = snapshot.demo; setQuotes(quotesRef.current); setDemo(snapshot.demo); setEverySec(snapshot.everySec);
      setError(snapshot.errors.join('；'));
      await AsyncStorage.setItem(CACHE, JSON.stringify({ url, snapshot: { ok: true, ...snapshot, quotes: Object.values(quotesRef.current) } }));
    } catch (e) {
      if (seq === generation.current) setError(e instanceof Error ? e.message : '个股行情更新失败');
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) { request.current = null; setLoading(false); }
    }
  }, [ready, url, symbolSet]);
  useEffect(() => {
    setLoading(false);
    if (activeUrl.current !== url) {
      activeUrl.current = url; quotesRef.current = {}; setDemo(false); mode.current = false; setError('');
    }
    quotesRef.current = mergeStockQuotes(quotesRef.current, [], symbols); setQuotes(quotesRef.current);
    return () => { generation.current++; request.current?.abort(); request.current = null; };
  }, [loadQuotes, everySec]);
  const { refresh, now, countdown } = useAutoRefresh(loadQuotes, everySec, ready && symbols.length > 0);
  const commitTargets = async (next: StockPreferences) => {
    if (!ready || savingRef.current) return false;
    savingRef.current = true; setSaving(true);
    try {
      await writeStockPreferences(AsyncStorage, next);
      if (!mounted.current) return false;
      const changed = [...next.symbols].sort().join(',') !== symbolSet;
      if (changed) {
        generation.current++; request.current?.abort(); request.current = null;
        quotesRef.current = mergeStockQuotes(quotesRef.current, [], next.symbols); setQuotes(quotesRef.current); setError('');
      }
      setSymbols(next.symbols); setAliases(next.aliases);
      return true;
    } catch {
      if (mounted.current) setInputError('自选保存失败，本次更改未生效，请重试。');
      return false;
    } finally {
      savingRef.current = false;
      if (mounted.current) setSaving(false);
    }
  };
  const add = async (value = input) => {
    if (!ready || savingRef.current) return;
    try {
      const next = saveStockTarget(symbols, aliases, editing, value, alias);
      if (await commitTargets(next)) { setInput(''); setAlias(''); setEditing(null); setInputError(''); }
    }
    catch (e) { setInputError(e instanceof Error ? e.message : '添加失败'); }
  };
  const cancel = () => { setEditing(null); setInput(''); setAlias(''); setInputError(''); };
  const remove = async (symbol: string) => {
    if (!ready || savingRef.current) return;
    const next = symbols.filter(value => value !== symbol);
    if (await commitTargets({ symbols: next, aliases: normalizeStockAliases(aliases, next) })) {
      setInputError(''); if (editing === symbol) cancel();
    }
  };
  useImperativeHandle(ref, () => ({ refresh, startAdd: () => { if (!savingRef.current) { cancel(); setPresetsOpen(false); } } }), [refresh]);
  const rows = buildStockRows(quotes, symbols, everySec, now, aliases);
  useEffect(() => {
    if (ready && !demo) void syncHomeWidget('stock', stockWidgetRows(quotes, symbols, aliases, everySec)).catch(() => {});
  }, [ready, demo, quotes, symbols, aliases, everySec]);
  return <View>
    {settingsOpen && <View testID="market-settings" style={s.settings}>
    {settingsContent}
    <View style={s.addPanel}>
      <Text style={s.label}>{editing ? `编辑 ${editing}` : '添加个股'}</Text>
      <View style={s.inputRow}><TextInput accessibilityLabel="股票代码" placeholder="如 AAPL、0700.HK" placeholderTextColor={c.muted} style={s.input} value={input} editable={!saving} onChangeText={value => { setInput(value); setInputError(''); }} autoCapitalize="characters" autoCorrect={false} maxLength={12} onSubmitEditing={() => void add()} returnKeyType="done" /><Pressable accessibilityRole="button" accessibilityLabel={editing ? '保存股票' : '添加股票'} disabled={!ready || saving} onPress={() => void add()} style={s.button}><Text style={s.buttonText}>{saving ? '保存中…' : editing ? '保存' : '添加'}</Text></Pressable>{!!editing && <Pressable accessibilityRole="button" disabled={saving} onPress={cancel} style={s.button}><Text style={s.buttonText}>取消</Text></Pressable>}</View>
      <TextInput accessibilityLabel="个股显示名称" placeholder="显示名称（可选，留空使用原名称）" placeholderTextColor={c.muted} style={s.input} value={alias} editable={!saving} onChangeText={setAlias} maxLength={40} />
      {!!inputError && <Text accessibilityRole="alert" style={s.warning}>{inputError}</Text>}
      {!symbols.length && <View style={s.examples}><Text style={s.meta}>试用代码</Text>{STOCK_EXAMPLES.map(symbol => <Pressable key={symbol} accessibilityRole="button" disabled={!ready || saving} onPress={() => void add(symbol)} style={s.example}><Text style={s.buttonText}>{symbol}</Text></Pressable>)}</View>}
      {!editing && <View style={s.presetPanel}>
        <Pressable accessibilityRole="button" accessibilityLabel={presetsOpen ? '收起推荐标的' : '推荐标的 · 美股七姐妹'} aria-expanded={presetsOpen} onPress={() => setPresetsOpen(!presetsOpen)} style={s.presetToggle}><Text style={s.buttonText}>{presetsOpen ? '收起推荐标的' : '推荐标的 · 美股七姐妹'}</Text><Text style={s.meta}>{presetsOpen ? '−' : '+'}</Text></Pressable>
        {presetsOpen && <>
          <View style={s.presetGrid}>{STOCK_RECOMMENDATIONS.map(item => {
            const added = symbols.includes(item.symbol), disabled = !ready || saving || added || symbols.length >= MAX_STOCKS;
            return <Pressable key={item.symbol} accessibilityRole="button" accessibilityLabel={`添加推荐 ${item.name} ${item.symbol}`} disabled={disabled} onPress={() => add(item.symbol)} style={[s.preset, disabled && s.disabled]}><Text style={s.presetName}>{item.name}</Text><Text style={s.meta}>{item.symbol}{added ? ' · 已添加' : '  +'}</Text></Pressable>;
          })}</View>
        </>}
      </View>}
    </View>
    </View>}
    <View style={s.summary}><Text style={s.summaryTitle}>个股自选 · {symbols.length} / {MAX_STOCKS}</Text><Text style={s.meta}>美股 USD · 港股 HKD · 每 {everySec} 秒刷新</Text></View>
    {demo && !!symbols.length && <Text style={s.warning}>演示模式 · 当前数值不是实际行情</Text>}
    {!!error && <Text accessibilityRole="alert" style={s.warning}>{error}。已有报价保留原时间。</Text>}
    {!settingsOpen && !!inputError && <Text accessibilityRole="alert" style={s.warning}>{inputError}</Text>}
    <View style={s.toolbar}><Text style={[s.meta, s.flex]}>按住 ≡ 拖动排序</Text><Text testID="stock-refresh-countdown" style={s.countdown}>{!symbols.length ? '添加自选后自动刷新' : countdown}</Text><Pressable accessibilityRole="button" disabled={loading || !symbols.length} onPress={() => void refresh()}><Text style={[s.buttonText, (!symbols.length || loading) && s.disabled]}>{loading ? '更新中…' : '刷新行情'}</Text></Pressable></View>
    {ready && !rows.length && <View style={s.empty}><Text style={s.label}>还没有关注的股票</Text><Text style={s.emptyText}>打开右上角“设置”添加个股，报价、涨跌和数据时间会显示在这里。</Text></View>}
    <SortableList items={rows} keyOf={row => row.symbol} nameOf={row => row.symbol} disabled={!ready || saving} onMove={(source, target) => {
      void commitTargets({ symbols: moveWatchItem(symbols, source, target, symbol => symbol), aliases }).then(saved => { if (saved) setInputError(''); });
    }} renderItem={(row, handle) => <View testID={`stock-card-${row.symbol}`} style={[s.card, row.stale && s.stale]}>
      <View style={s.cardHeader}>{handle}<View style={s.flex}><Text style={s.symbol}>{row.symbol}<Text style={s.market}>  {row.market} · {row.currency}</Text></Text><Text style={s.company}>{row.name}</Text>{row.name !== row.canonicalName && <Text style={s.meta}>{row.canonicalName}</Text>}</View><TrendIcon name={row.symbol} onPress={() => setHistory({ kind: 'stock', id: row.symbol, name: row.symbol, subtitle: row.canonicalName === row.symbol ? row.name : `${row.name}${row.name === row.canonicalName ? '' : ` · ${row.canonicalName}`}` })} /><Pressable accessibilityRole="button" accessibilityLabel={`删除 ${row.symbol}`} disabled={saving} onPress={() => void remove(row.symbol)} style={s.remove}><Text style={s.meta}>删除</Text></Pressable></View>
      <View style={s.values}><View style={s.quotePrice}><Text testID={`stock-price-${row.symbol}`} style={[s.price, row.stale && s.disabled]}>{row.priceText}</Text><Text style={s.quoteMeta}>{row.quoteSessionText} · {row.ageText}{row.stale && row.source ? ' · 数据偏旧' : ''}</Text></View><View style={s.changes}><View style={[s.changes, row.stale && s.disabled]}><Text style={[s.change, row.tone === 'up' && s.up, row.tone === 'down' && s.down]}>{row.changeText}</Text><Text style={s.quoteMeta}>{row.absoluteChangeText} {row.currency}</Text></View><PriceMonitor id={`stock:${row.symbol}`} name={row.name} unit={row.currency} price={demo ? undefined : quotes[row.key]?.last} decimals={row.market === 'HK' ? 3 : 2} disabled={!ready || demo || saving} /></View></View>
    </View>} />
    <Text style={s.footer}>涨红跌绿 · 自选保存在本机 · 报价标明实际交易时段</Text>
    {history && <HistoryModal key={history.id} target={history} url={url} onClose={() => setHistory(null)} onEdit={() => { setEditing(history.id); setInput(history.id); setAlias(aliases[history.id] || ''); setInputError(''); setHistory(null); onEditStart?.(); }} />}
  </View>;
});
const createStyles = (c: ThemeColors) => StyleSheet.create({
  presetPanel: { borderWidth: 1, borderColor: c.line, borderRadius: 10, overflow: 'hidden' }, presetToggle: { padding: 12, flexDirection: 'row', justifyContent: 'space-between' },
  presetGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 10, paddingTop: 0, gap: 8 }, preset: { flexGrow: 1, flexBasis: '45%', padding: 10, borderRadius: 8, backgroundColor: c.panel }, presetName: { color: c.text, fontSize: 14, marginBottom: 3 },
  settings: { backgroundColor: c.panel, padding: 16, borderRadius: 12, gap: 12, marginTop: 14, marginBottom: 16 },
  summary: { paddingVertical: 8, gap: 4 }, summaryTitle: { color: c.brand, fontSize: 13, fontWeight: '600' },
  meta: { color: c.muted, fontSize: 12, lineHeight: 19 }, addPanel: { marginTop: 18, gap: 10 }, label: { color: c.text, fontSize: 16, fontWeight: '600' },
  inputRow: { flexDirection: 'row', gap: 8 }, input: { flex: 1, minWidth: 0, color: c.text, borderWidth: 1, borderColor: c.line, borderRadius: 8, padding: 12, fontSize: 14 },
  button: { borderRadius: 8, padding: 12, backgroundColor: c.line, justifyContent: 'center' }, buttonText: { color: c.brand, fontSize: 14 },
  examples: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 }, example: { paddingVertical: 6 }, warning: { color: c.warning, fontSize: 13, lineHeight: 20, marginTop: 12 },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 8 }, countdown: { color: c.muted, fontSize: 11, marginRight: 12, fontVariant: ['tabular-nums'] }, empty: { padding: 24, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: c.line, gap: 10 },
  emptyText: { color: c.muted, fontSize: 14, lineHeight: 23 }, card: { padding: 10, borderRadius: 10, backgroundColor: c.panel, borderColor: c.line, borderWidth: 1, marginBottom: 8 }, stale: { borderStyle: 'dashed' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, flex: { flex: 1 }, symbol: { color: c.text, fontSize: 15, fontWeight: '700' },
  market: { color: c.muted, fontSize: 12, fontWeight: '400' }, company: { color: c.muted, fontSize: 12, marginTop: 2 }, remove: { padding: 8 },
  values: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginVertical: 4 }, quotePrice: { flexGrow: 1, flexShrink: 1, gap: 3 }, price: { color: c.text, fontSize: 20, fontWeight: '600', fontVariant: ['tabular-nums'] },
  changes: { alignItems: 'flex-end', marginLeft: 'auto', gap: 4, maxWidth: '100%' }, change: { color: c.muted, fontSize: 14 }, up: { color: c.up }, down: { color: c.down }, disabled: { opacity: 0.5 },
  quoteMeta: { color: c.muted, fontSize: 11, lineHeight: 16 },
  footer: { color: c.muted, fontSize: 12, lineHeight: 20, textAlign: 'center', marginTop: 16 },
});
