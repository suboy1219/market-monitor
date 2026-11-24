import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { buildStockRows, fetchStockSnapshot, MAX_STOCKS, mergeStockQuotes, normalizeStockAliases, normalizeStockWatchlist, parseStockSnapshot, saveStockTarget, STOCK_CATALOG, STOCK_EXAMPLES, StockAliases, StockMarket, StockQuoteMap } from '@market-monitor/core';
import { ThemeColors, useThemeColors } from './theme';

const PREFS = 'market-monitor:stocks:watchlist:v1', CACHE = 'market-monitor:stocks:snapshot:v1';
const ALIASES = 'market-monitor:stocks:aliases:v1';

export default function StockMonitor({ url, compact = false, onEditStart }: { url: string; compact?: boolean; onEditStart?: () => void }) {
  const c = useThemeColors(), s = useMemo(() => createStyles(c), [c]);
  const [symbols, setSymbols] = useState<string[]>([]), [input, setInput] = useState('');
  const [aliases, setAliases] = useState<StockAliases>({}), [alias, setAlias] = useState(''), [editing, setEditing] = useState<string | null>(null);
  const [quotes, setQuotes] = useState<StockQuoteMap>({}), [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false), [everySec, setEverySec] = useState(60);
  const [demo, setDemo] = useState(false), [error, setError] = useState(''), [inputError, setInputError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [presetsOpen, setPresetsOpen] = useState(false), [presetMarket, setPresetMarket] = useState<StockMarket>('US');
  const quotesRef = useRef<StockQuoteMap>({}), mode = useRef(false), generation = useRef(0);
  const request = useRef<AbortController | null>(null), activeUrl = useRef(url);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const saved = await AsyncStorage.multiGet([PREFS, CACHE, ALIASES]);
        const watchlist = normalizeStockWatchlist(JSON.parse(saved[0][1] || '[]'));
        const cached = JSON.parse(saved[1][1] || 'null');
        if (!alive) return;
        setSymbols(watchlist);
        setAliases(normalizeStockAliases(JSON.parse(saved[2][1] || '{}'), watchlist));
        if (cached?.url === url) {
          const snapshot = parseStockSnapshot(cached.snapshot, watchlist);
          quotesRef.current = mergeStockQuotes({}, snapshot.quotes, watchlist);
          setQuotes(quotesRef.current); mode.current = snapshot.demo; setDemo(snapshot.demo); setEverySec(snapshot.everySec);
        }
      } catch { if (alive) setError('本地个股记录未能恢复，请重新添加或刷新。'); }
      finally { if (alive) setReady(true); }
    })();
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (ready) AsyncStorage.multiSet([[PREFS, JSON.stringify(symbols)], [ALIASES, JSON.stringify(aliases)]]).catch(() => setInputError('自选保存失败，请重试。'));
  }, [ready, symbols, aliases]);
  const refresh = useCallback(async () => {
    if (!ready || !symbols.length || request.current) return;
    const seq = generation.current, controller = new AbortController();
    request.current = controller; setLoading(true);
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const snapshot = await fetchStockSnapshot(url, symbols, async target => {
        const response = await fetch(target, { signal: controller.signal });
        if (!response.ok) throw new Error(`个股行情服务 HTTP ${response.status}`);
        return response.json();
      });
      if (seq !== generation.current) return;
      quotesRef.current = mergeStockQuotes(snapshot.demo !== mode.current ? {} : quotesRef.current, snapshot.quotes, symbols);
      mode.current = snapshot.demo; setQuotes(quotesRef.current); setDemo(snapshot.demo); setEverySec(snapshot.everySec);
      setError(snapshot.errors.join('；')); setNow(Date.now());
      await AsyncStorage.setItem(CACHE, JSON.stringify({ url, snapshot: { ok: true, ...snapshot, quotes: Object.values(quotesRef.current) } }));
    } catch (e) {
      if (seq === generation.current) setError(e instanceof Error ? e.message : '个股行情更新失败');
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) { request.current = null; setLoading(false); }
    }
  }, [ready, url, symbols]);
  useEffect(() => {
    setLoading(false);
    if (activeUrl.current !== url) {
      activeUrl.current = url; quotesRef.current = {}; setDemo(false); mode.current = false; setError('');
    }
    quotesRef.current = mergeStockQuotes(quotesRef.current, [], symbols); setQuotes(quotesRef.current);
    void refresh();
    const poll = setInterval(() => { if (AppState.currentState === 'active') void refresh(); }, everySec * 1000);
    const age = setInterval(() => setNow(Date.now()), 15000);
    const sub = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => { generation.current++; request.current?.abort(); request.current = null; clearInterval(poll); clearInterval(age); sub.remove(); };
  }, [refresh, everySec]);
  const add = (value = input) => {
    try {
      const next = saveStockTarget(symbols, aliases, editing, value, alias);
      generation.current++; request.current?.abort(); request.current = null;
      quotesRef.current = mergeStockQuotes(quotesRef.current, [], next.symbols); setQuotes(quotesRef.current);
      setSymbols(next.symbols); setAliases(next.aliases); setInput(''); setAlias(''); setEditing(null); setInputError(''); setError('');
    }
    catch (e) { setInputError(e instanceof Error ? e.message : '添加失败'); }
  };
  const cancel = () => { setEditing(null); setInput(''); setAlias(''); setInputError(''); };
  const remove = (symbol: string) => {
    const next = symbols.filter(value => value !== symbol);
    generation.current++; request.current?.abort(); request.current = null;
    quotesRef.current = mergeStockQuotes(quotesRef.current, [], next); setQuotes(quotesRef.current);
    setSymbols(next); setAliases(normalizeStockAliases(aliases, next)); setError(''); if (editing === symbol) cancel();
  };
  const rows = buildStockRows(quotes, symbols, everySec, now, aliases);
  return <View>
    <View style={s.summary}><Text style={s.summaryTitle}>个股自选 · {symbols.length} / {MAX_STOCKS}</Text><Text style={s.meta}>美股 USD · 港股 HKD · 每 {everySec} 秒刷新</Text></View>
    <View style={s.addPanel}>
      <Text style={s.label}>{editing ? `编辑 ${editing}` : '添加个股'}</Text>
      <View style={s.inputRow}><TextInput accessibilityLabel="股票代码" placeholder="如 AAPL、0700.HK" placeholderTextColor={c.muted} style={s.input} value={input} onChangeText={value => { setInput(value); setInputError(''); }} autoCapitalize="characters" autoCorrect={false} maxLength={12} onSubmitEditing={() => add()} returnKeyType="done" /><Pressable accessibilityRole="button" accessibilityLabel={editing ? '保存股票' : '添加股票'} disabled={!ready} onPress={() => add()} style={s.button}><Text style={s.buttonText}>{editing ? '保存' : '添加'}</Text></Pressable>{!!editing && <Pressable accessibilityRole="button" onPress={cancel} style={s.button}><Text style={s.buttonText}>取消</Text></Pressable>}</View>
      <TextInput accessibilityLabel="个股显示名称" placeholder="显示名称（可选，留空使用原名称）" placeholderTextColor={c.muted} style={s.input} value={alias} onChangeText={setAlias} maxLength={40} />
      {!!inputError && <Text accessibilityRole="alert" style={s.warning}>{inputError}</Text>}
      {!symbols.length && <View style={s.examples}><Text style={s.meta}>试用代码</Text>{STOCK_EXAMPLES.map(symbol => <Pressable key={symbol} accessibilityRole="button" disabled={!ready} onPress={() => add(symbol)} style={s.example}><Text style={s.buttonText}>{symbol}</Text></Pressable>)}</View>}
      {!editing && <View style={s.presetPanel}>
        <Pressable accessibilityRole="button" accessibilityLabel={presetsOpen ? '收起备选标的' : '备选标的 · 美股 / 港股'} aria-expanded={presetsOpen} onPress={() => setPresetsOpen(!presetsOpen)} style={s.presetToggle}><Text style={s.buttonText}>{presetsOpen ? '收起备选标的' : '备选标的 · 美股 / 港股'}</Text><Text style={s.meta}>{presetsOpen ? '−' : '+'}</Text></Pressable>
        {presetsOpen && <>
          <View style={s.marketTabs}>{(['US', 'HK'] as const).map(market => <Pressable key={market} accessibilityRole="radio" accessibilityLabel={market === 'US' ? '美股备选' : '港股备选'} aria-checked={presetMarket === market} onPress={() => setPresetMarket(market)} style={[s.marketTab, presetMarket === market && s.activeMarket]}><Text style={s.buttonText}>{market === 'US' ? '美股 · USD' : '港股 · HKD'}</Text></Pressable>)}</View>
          <View style={s.presetGrid}>{STOCK_CATALOG.filter(item => item.market === presetMarket).map(item => {
            const added = symbols.includes(item.symbol), disabled = !ready || added || symbols.length >= MAX_STOCKS;
            return <Pressable key={item.symbol} accessibilityRole="button" accessibilityLabel={`添加备选 ${item.name} ${item.symbol}`} disabled={disabled} onPress={() => add(item.symbol)} style={[s.preset, disabled && s.disabled]}><Text style={s.presetName}>{item.name}</Text><Text style={s.meta}>{item.symbol}{added ? ' · 已添加' : '  +'}</Text></Pressable>;
          })}</View>
        </>}
      </View>}
    </View>
    {demo && !!symbols.length && <Text style={s.warning}>演示模式 · 当前数值不是实际行情</Text>}
    {!!error && <Text accessibilityRole="alert" style={s.warning}>{error}。已有报价保留原时间。</Text>}
    <View style={s.toolbar}><Text style={s.meta}>自选股票</Text><Pressable accessibilityRole="button" disabled={loading || !symbols.length} onPress={() => void refresh()}><Text style={[s.buttonText, (!symbols.length || loading) && s.disabled]}>{loading ? '更新中…' : '刷新行情'}</Text></Pressable></View>
    {ready && !rows.length && <View style={s.empty}><Text style={s.label}>还没有关注的股票</Text><Text style={s.emptyText}>输入股票代码，或从备选标的中添加，报价、涨跌和数据时间会显示在这里。</Text></View>}
    {rows.map(row => <View key={row.key} testID={`stock-card-${row.symbol}`} style={[s.card, compact && s.compactCard, row.stale && s.stale]}>
      <View style={s.cardHeader}><View style={s.flex}><Text style={[s.symbol, compact && s.compactSymbol]}>{row.symbol}<Text style={s.market}>  {row.market} · {row.currency}</Text></Text><Text style={[s.company, compact && s.compactCompany]}>{row.name}</Text>{row.name !== row.canonicalName && <Text style={s.meta}>{row.canonicalName}</Text>}</View><Pressable accessibilityRole="button" accessibilityLabel={`编辑 ${row.symbol}`} onPress={() => { setEditing(row.symbol); setInput(row.symbol); setAlias(aliases[row.symbol] || ''); setInputError(''); onEditStart?.(); }} style={s.remove}><Text style={s.buttonText}>编辑</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`删除 ${row.symbol}`} onPress={() => remove(row.symbol)} style={s.remove}><Text style={s.meta}>删除</Text></Pressable></View>
      <View style={[s.values, compact && s.compactValues, row.stale && s.disabled]}><Text style={[s.price, compact && s.compactPrice]}>{row.priceText}</Text><View style={s.changes}><Text style={[s.change, compact && s.compactChange, row.tone === 'up' && s.up, row.tone === 'down' && s.down]}>{row.changeText}</Text><Text style={[s.meta, compact && s.compactMeta]}>{row.absoluteChangeText} {row.currency}</Text></View></View>
      <Text style={[s.meta, compact && s.compactMeta]}>{row.ageText}{row.stale && row.source ? ' · 数据偏旧' : ''}{row.source ? ` · ${row.source}` : ''}</Text>
    </View>)}
    <Text style={s.footer}>涨红跌绿 · 自选保存在本机 · 盘前盘后不混入常规报价</Text>
  </View>;
}
const createStyles = (c: ThemeColors) => StyleSheet.create({
  presetPanel: { borderWidth: 1, borderColor: c.line, borderRadius: 10, overflow: 'hidden' }, presetToggle: { padding: 12, flexDirection: 'row', justifyContent: 'space-between' },
  marketTabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 10, paddingBottom: 10 }, marketTab: { padding: 10, borderRadius: 8, borderWidth: 1, borderColor: c.line }, activeMarket: { backgroundColor: c.line, borderColor: c.brand },
  presetGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 10, paddingTop: 0, gap: 8 }, preset: { flexGrow: 1, flexBasis: '45%', padding: 10, borderRadius: 8, backgroundColor: c.panel }, presetName: { color: c.text, fontSize: 14, marginBottom: 3 },
  summary: { padding: 16, borderRadius: 12, backgroundColor: c.panel, gap: 8 }, summaryTitle: { color: c.brand, fontSize: 18, fontWeight: '600' },
  meta: { color: c.muted, fontSize: 12, lineHeight: 19 }, addPanel: { marginTop: 18, gap: 10 }, label: { color: c.text, fontSize: 16, fontWeight: '600' },
  inputRow: { flexDirection: 'row', gap: 8 }, input: { flex: 1, minWidth: 0, color: c.text, borderWidth: 1, borderColor: c.line, borderRadius: 8, padding: 12, fontSize: 14 },
  button: { borderRadius: 8, padding: 12, backgroundColor: c.line, justifyContent: 'center' }, buttonText: { color: c.brand, fontSize: 14 },
  examples: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 }, example: { paddingVertical: 6 }, warning: { color: c.warning, fontSize: 13, lineHeight: 20, marginTop: 12 },
  toolbar: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: 20 }, empty: { padding: 24, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: c.line, gap: 10 },
  emptyText: { color: c.muted, fontSize: 14, lineHeight: 23 }, card: { padding: 16, borderRadius: 16, backgroundColor: c.panel, borderColor: c.line, borderWidth: 1, marginBottom: 12 }, stale: { borderStyle: 'dashed' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, flex: { flex: 1 }, symbol: { color: c.text, fontSize: 20, fontWeight: '700' },
  market: { color: c.muted, fontSize: 12, fontWeight: '400' }, company: { color: c.muted, fontSize: 14, marginTop: 5 }, remove: { padding: 8 },
  values: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginVertical: 16 }, price: { color: c.text, fontSize: 28, fontWeight: '600', fontVariant: ['tabular-nums'] },
  changes: { alignItems: 'flex-end' }, change: { color: c.muted, fontSize: 18 }, up: { color: c.up }, down: { color: c.down }, disabled: { opacity: 0.5 },
  compactCard: { padding: 10, borderRadius: 10, marginBottom: 8 }, compactSymbol: { fontSize: 15 }, compactCompany: { fontSize: 12, marginTop: 2 },
  compactValues: { marginVertical: 4 }, compactPrice: { fontSize: 20 }, compactChange: { fontSize: 14 }, compactMeta: { fontSize: 11, lineHeight: 16 },
  footer: { color: c.muted, fontSize: 12, lineHeight: 20, textAlign: 'center', marginTop: 16 },
});
