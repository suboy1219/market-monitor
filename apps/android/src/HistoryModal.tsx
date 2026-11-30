import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { formatChange, formatPrice, HISTORY_RANGES, HistoryRange, HistoryRequest, HistorySnapshot, historyInstrument, historyRangeLabel, historySummary } from '@market-monitor/core';
import { loadHistorySnapshot } from './marketClient';
import { ThemeColors, useThemeColors } from './theme';
import HistoryChart from './HistoryChart';
import { PriceAlertButton } from './HomeControls';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { readHistoryCache, writeHistoryCache } from './historyCache';

export interface HistoryTarget { kind: HistoryRequest['kind']; id: string; name: string; subtitle: string }
const PAGE_SIZE = 10;
export default function HistoryModal({ target, url, onClose, onEdit }: { target: HistoryTarget; url: string; onClose: () => void; onEdit: () => void }) {
  const c = useThemeColors(), s = useMemo(() => createStyles(c), [c]), screen = useWindowDimensions();
  const [range, setRange] = useState<HistoryRange>('6mo'), [tab, setTab] = useState<'chart' | 'list'>('chart');
  const [snapshot, setSnapshot] = useState<HistorySnapshot | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [page, setPage] = useState(0), sequence = useRef(0), request = useRef<AbortController | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const cache = useRef(new Map<string, HistorySnapshot>()), list = useRef<ScrollView>(null);
  const def = historyInstrument(target), key = `${url}:${target.kind}:${target.id}:${range}`;
  const load = useCallback(async (force = false) => {
    const seq = ++sequence.current;
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    setLoading(true); setError(''); setSnapshot(cache.current.get(key) || null);
    const timer = setTimeout(() => controller.abort(), 45000);
    try {
      const request = { kind: target.kind, id: target.id, range };
      let previous = cache.current.get(key);
      if (!previous) {
        previous = await readHistoryCache(AsyncStorage, url, request) || undefined;
        if (seq !== sequence.current) return;
        if (previous) { cache.current.set(key, previous); setSnapshot(previous); }
      }
      const result = await loadHistorySnapshot(url, request, controller.signal, force, previous);
      if (seq !== sequence.current) return;
      if (!result.points.length) throw new Error('暂未取得历史记录，请稍后重试。');
      cache.current.set(key, result); setSnapshot(result); setError(result.errors.join('；'));
      try { await writeHistoryCache(AsyncStorage, url, request, result); }
      catch { if (seq === sequence.current) setError([...result.errors, '历史记录未能保存到本地，请重试。'].join('；')); }
    } catch (e) {
      if (seq === sequence.current) setError((e instanceof Error && e.name !== 'AbortError' ? e.message : '历史数据请求超时，请重试。') + (cache.current.has(key) ? ' 已保留上次记录和原始日期。' : ''));
    } finally {
      clearTimeout(timer);
      if (seq === sequence.current) { setLoading(false); request.current = null; }
    }
  }, [url, target.kind, target.id, range, key]);
  useEffect(() => {
    setPage(0); setSelectedDate(null); list.current?.scrollTo({ y: 0 }); void load();
    return () => { sequence.current++; request.current?.abort(); };
  }, [load]);
  const points = snapshot?.points || [], summary = snapshot && historySummary(snapshot);
  const pages = Math.max(1, Math.ceil(points.length / PAGE_SIZE)), currentPage = Math.min(page, pages - 1);
  const rows = [...points].reverse().slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const tone = (change: number | null | undefined) => change == null || change === 0 ? c.muted : change > 0 ? c.up : c.down;
  const goPage = (next: number) => { setPage(next); list.current?.scrollTo({ y: 0 }); };
  const dailyLabel = target.kind === 'index' && ['btc', 'usdtrmb', 'usdcrmb'].includes(target.id) ? '日度价格' : def.valueLabel;
  return <Modal visible transparent animationType="fade" onRequestClose={onClose}>
    <View style={s.overlay}>
      <View accessibilityViewIsModal role="dialog" accessibilityLabel={`${target.name} 走势`} testID="history-modal" style={[s.panel, { width: Math.min(screen.width - 24, 520), height: Math.min(screen.height - 72, 850) }]}>
        <View style={s.header}><Text style={s.title} numberOfLines={2}>{target.name} 走势</Text><Pressable accessibilityRole="button" accessibilityLabel="刷新历史数据" disabled={loading} onPress={() => void load(true)} style={s.icon}>{loading ? <ActivityIndicator size="small" color={c.brand} /> : <Text style={s.refresh}>↻</Text>}</Pressable><Pressable accessibilityRole="button" accessibilityLabel="关闭走势" onPress={onClose} style={s.icon}><Text style={s.close}>×</Text></Pressable></View>
        <Text style={s.subtitle} numberOfLines={2}>{target.subtitle} · {def.valueUnit || (def.changeUnit === 'points' ? '分数' : '指数点位')}</Text>
        <View style={s.tabs}>{(['chart', 'list'] as const).map(value => <Pressable key={value} accessibilityRole="tab" accessibilityLabel={value === 'chart' ? '线型图' : '列表'} aria-selected={tab === value} onPress={() => setTab(value)} style={[s.tab, tab === value && s.selected]}><Text style={[s.tabText, tab === value && s.selectedText]}>{value === 'chart' ? '线型图' : '列表'}</Text></Pressable>)}</View>
        {snapshot?.demo && <Text style={s.warning}>演示模式 · 虚拟历史，非真实行情</Text>}
        {!!error && <View style={s.error}><Text accessibilityRole="alert" style={s.warning}>{error}</Text><Pressable accessibilityRole="button" accessibilityLabel="重试历史数据" disabled={loading} onPress={() => void load(true)} style={s.retry}><Text style={s.link}>重试</Text></Pressable></View>}
        {!!points.length && summary && <View testID="history-day-counts" style={s.dayCounts}>
          <Text testID="history-up-days" style={[s.dayCount, { color: c.up }]}>上涨 {summary.upDays} 天</Text>
          <Text testID="history-down-days" style={[s.dayCount, { color: c.down }]}>下跌 {summary.downDays} 天</Text>
          <Text testID="history-flat-days" style={[s.dayCount, { color: c.muted }]}>平盘 {summary.flatDays} 天</Text>
          {summary.unknownDays > 0 && <Text style={s.meta}>缺少涨跌 {summary.unknownDays} 天</Text>}
        </View>}
        {!points.length ? <View style={s.empty}>{loading ? <><ActivityIndicator color={c.brand} /><Text style={s.meta}>正在加载历史数据…</Text></> : <Text style={s.meta}>暂无可用历史记录</Text>}</View> : <>
          {tab === 'chart' ? <View style={s.content}>
            <View style={s.values}><Text testID="history-last" style={s.price}>{formatPrice(summary?.last?.close, def)}</Text><Text style={[s.change, { color: tone(summary?.change) }]}>{formatChange(summary?.change, def)} · {historyRangeLabel(range)}</Text></View>
            <Text style={s.meta}>{dailyLabel} · 最高 {formatPrice(summary?.high, def)} · 最低 {formatPrice(summary?.low, def)}</Text>
            <Text style={s.meta}>截至 {summary?.last?.date} · {points.length} 条记录</Text>
            <HistoryChart points={points} decimals={def.decimals} valueUnit={def.valueUnit} changeUnit={def.changeUnit} selectedDate={selectedDate} onSelect={setSelectedDate} />
          </View> : <View style={s.content}>
            <View style={s.tableHeader}><Text style={[s.cell, s.date, s.meta]}>日期</Text><Text style={[s.cell, s.number, s.meta]}>{dailyLabel}</Text><Text style={[s.cell, s.number, s.meta]}>当日{def.changeUnit === 'points' ? '变化' : '涨跌'}</Text></View>
            <ScrollView ref={list} style={s.table} contentContainerStyle={s.tableBody} testID="history-list">{rows.map(row => <View key={row.date} testID={`history-row-${row.date}`} style={s.tableRow}><Text style={[s.cell, s.date]}>{row.date}</Text><Text style={[s.cell, s.number]}>{formatPrice(row.close, def)}</Text><Text style={[s.cell, s.number, { color: tone(row.change) }]}>{formatChange(row.change, def)}</Text></View>)}</ScrollView>
            <View style={s.pagination}><Pressable accessibilityRole="button" accessibilityLabel="历史上一页" disabled={currentPage === 0} onPress={() => goPage(currentPage - 1)} style={[s.pageButton, currentPage === 0 && s.disabled]}><Text style={s.link}>‹ 上一页</Text></Pressable><Text style={s.pageCount}>第 {currentPage + 1}/{pages} 页 · 共 {points.length} 天</Text><Pressable accessibilityRole="button" accessibilityLabel="历史下一页" disabled={currentPage === pages - 1} onPress={() => goPage(currentPage + 1)} style={[s.pageButton, currentPage === pages - 1 && s.disabled]}><Text style={s.link}>下一页 ›</Text></Pressable></View>
          </View>}
        </>}
        {!!snapshot && <Text style={s.source} numberOfLines={2}>{snapshot.source}</Text>}
        <View style={s.ranges}>{HISTORY_RANGES.map(value => <Pressable key={value} accessibilityRole="radio" accessibilityLabel={historyRangeLabel(value)} aria-checked={range === value} onPress={() => setRange(value)} style={[s.range, range === value && s.activeRange]}><Text style={[s.tabText, range === value && s.selectedText]}>{historyRangeLabel(value)}</Text></Pressable>)}</View>
        <PriceAlertButton id={`${target.kind}:${target.id}`} name={target.name} />
        <Pressable accessibilityRole="button" accessibilityLabel={`编辑 ${target.name}`} onPress={onEdit} style={s.edit}><Text style={s.editText}>编辑标的 / 名称</Text></Pressable>
      </View>
    </View>
  </Modal>;
}
const createStyles = (c: ThemeColors) => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.65)', alignItems: 'center', justifyContent: 'center' },
  panel: { backgroundColor: c.bg, borderColor: c.line, borderWidth: 1, borderRadius: 20, padding: 16, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 4 }, title: { flex: 1, color: c.text, fontSize: 21, fontWeight: '700' },
  icon: { width: 36, height: 40, alignItems: 'center', justifyContent: 'center' }, refresh: { color: c.brand, fontSize: 28 }, close: { color: c.muted, fontSize: 32 },
  subtitle: { color: c.muted, fontSize: 11, lineHeight: 17, marginBottom: 12 },
  tabs: { flexDirection: 'row', backgroundColor: c.backdrop, borderWidth: 1, borderColor: c.line, borderRadius: 10, padding: 2, marginBottom: 12 },
  tab: { flex: 1, minHeight: 38, justifyContent: 'center', alignItems: 'center', borderRadius: 8 }, selected: { backgroundColor: c.line },
  tabText: { fontSize: 14, color: c.muted, fontWeight: '600' }, selectedText: { color: c.brand },
  dayCounts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 4, marginBottom: 10 }, dayCount: { fontSize: 12, lineHeight: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
  content: { flex: 1, minHeight: 0 }, values: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 10, marginBottom: 6 },
  price: { color: c.text, fontSize: 30, fontWeight: '700', fontVariant: ['tabular-nums'] }, change: { fontSize: 15, fontWeight: '600' }, meta: { color: c.muted, fontSize: 11, lineHeight: 18 },
  tableHeader: { flexDirection: 'row', paddingHorizontal: 8, paddingVertical: 10, backgroundColor: c.line, borderTopLeftRadius: 8, borderTopRightRadius: 8 },
  table: { flex: 1, borderColor: c.line, borderWidth: 1, borderBottomLeftRadius: 8, borderBottomRightRadius: 8 },
  tableBody: { flexGrow: 1 }, tableRow: { flexDirection: 'row', flexGrow: 1, paddingHorizontal: 8, minHeight: 38, alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line },
  cell: { color: c.text, fontSize: 12, fontVariant: ['tabular-nums'] }, date: { flex: 1.25 }, number: { flex: 1, textAlign: 'right' },
  pagination: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4, marginTop: 8 },
  pageButton: { minHeight: 36, paddingHorizontal: 4, justifyContent: 'center' }, pageCount: { color: c.muted, fontSize: 10 }, link: { color: c.brand, fontSize: 12 },
  source: { color: c.muted, fontSize: 10, lineHeight: 15, marginTop: 8 },
  ranges: { flexDirection: 'row', gap: 8, marginTop: 12 }, range: { flex: 1, minHeight: 42, justifyContent: 'center', alignItems: 'center', borderRadius: 9, borderWidth: 1, borderColor: c.line, backgroundColor: c.panel },
  activeRange: { borderColor: c.brand, backgroundColor: c.line }, edit: { alignSelf: 'center', minHeight: 32, justifyContent: 'center', marginTop: 4 }, editText: { color: c.muted, fontSize: 11 },
  warning: { color: c.warning, fontSize: 11, lineHeight: 17, flexShrink: 1, marginBottom: 4 }, error: { flexDirection: 'row', alignItems: 'center', gap: 6 }, retry: { padding: 8 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }, disabled: { opacity: 0.35 },
});
