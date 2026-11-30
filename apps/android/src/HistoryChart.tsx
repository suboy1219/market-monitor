import React, { useMemo, useRef, useState } from 'react';
import { GestureResponderEvent, PanResponder, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatChange, formatPrice, HistoryPoint } from '@market-monitor/core';
import { useThemeColors } from './theme';

// Views keep the chart native on Android and on the browser without a new native
// module. Positions use source timestamps so weekends and gaps retain their width.
export default function HistoryChart({ points, decimals, valueUnit, changeUnit, selectedDate, onSelect }: {
  points: readonly HistoryPoint[]; decimals: number; valueUnit: string; changeUnit: 'percent' | 'points';
  selectedDate: string | null; onSelect: (date: string) => void;
}) {
  const c = useThemeColors(), [size, setSize] = useState({ width: 0, height: 0 });
  const dragStart = useRef(0);
  const low = Math.min(...points.map(p => p.close)), high = Math.max(...points.map(p => p.close));
  const pad = high === low ? Math.max(Math.abs(high) * 0.05, 1 / 10 ** decimals) : (high - low) * 0.08;
  const min = Math.max(0, low - pad), max = high + pad;
  const left = valueUnit === '%' ? 60 : Math.max(42, Math.min(88, formatPrice(max, { decimals, valueUnit }).length * 7));
  const width = Math.max(0, size.width - left - 10), height = Math.max(0, size.height - 32);
  const first = points[0], last = points[points.length - 1], span = Math.max(1, last.ts - first.ts);
  const xy = points.map(point => ({ x: left + (points.length === 1 ? 0.5 : (point.ts - first.ts) / span) * width, y: 8 + (max - point.close) / (max - min) * (height - 16) }));
  const ticks = [max, max - (max - min) / 3, min + (max - min) / 3, min];
  const found = points.findIndex(point => point.date === selectedDate), selectedIndex = found < 0 ? points.length - 1 : found;
  const selected = points[selectedIndex], cursor = xy[selectedIndex];
  const gesture = useMemo(() => {
    const selectAt = (x: number) => {
      if (width <= 0 || !Number.isFinite(x)) return;
      const ts = first.ts + Math.max(0, Math.min(1, x / width)) * span;
      let nearest = 0;
      for (let i = 1; i < points.length; i++) if (Math.abs(points[i].ts - ts) < Math.abs(points[nearest].ts - ts)) nearest = i;
      onSelect(points[nearest].date);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: event => { dragStart.current = event.nativeEvent.locationX; selectAt(dragStart.current); },
      onPanResponderMove: (_event, state) => selectAt(dragStart.current + state.dx),
      onPanResponderRelease: (_event, state) => selectAt(dragStart.current + state.dx),
      onPanResponderTerminationRequest: () => false,
    });
  }, [points, width, first.ts, span, onSelect]);
  const dailyChange = formatChange(selected.change, { changeUnit });
  const valueText = `${formatPrice(selected.close, { decimals, valueUnit })}${valueUnit && valueUnit !== '%' ? ` ${valueUnit}` : ''}`;
  const tooltipWidth = Math.max(0, Math.min(174, width - 12));
  const move = (direction: number) => onSelect(points[Math.max(0, Math.min(points.length - 1, selectedIndex + direction))].date);
  // Handle touch taps directly on the web: a completed chart pan can suppress
  // the next compatibility click. Prevent that click from advancing twice.
  const touchStep = (direction: number) => Platform.OS === 'web' ? (event: GestureResponderEvent) => { event.preventDefault(); move(direction); } : undefined;
  return <View style={s.container}>
    <View testID="history-chart" accessibilityLabel={`${first.date} 至 ${last.date}，共 ${points.length} 条历史数据，最低 ${formatPrice(low, { decimals, valueUnit })}，最高 ${formatPrice(high, { decimals, valueUnit })}`} style={s.chart} onLayout={event => setSize(event.nativeEvent.layout)}>
    {width > 0 && height > 16 && <>
      {ticks.map((value, i) => {
        const y = 8 + i / 3 * (height - 16);
        return <React.Fragment key={i}><Text style={[s.tick, { color: c.muted, top: y - 8, width: left - 8 }]} numberOfLines={1}>{formatPrice(value, { decimals, valueUnit })}</Text><View style={[s.grid, { backgroundColor: c.line, left, top: y, width }]} /></React.Fragment>;
      })}
      {xy.slice(1).map((point, i) => {
        const previous = xy[i], dx = point.x - previous.x, dy = point.y - previous.y, length = Math.sqrt(dx * dx + dy * dy);
        return <View key={points[i + 1].date} style={[s.segment, { left: (point.x + previous.x - length) / 2, top: (point.y + previous.y) / 2 - 1.25, width: length, transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }] }]} />;
      })}
      <View pointerEvents="none" testID="history-chart-cursor" style={[s.vertical, { left: cursor.x, top: 8, height: height - 16, backgroundColor: c.brand }]} />
      <View pointerEvents="none" style={[s.horizontal, { left, top: cursor.y, width, backgroundColor: c.brand }]} />
      <View pointerEvents="none" style={[s.dot, { left: cursor.x - 4, top: cursor.y - 4, borderColor: c.panel }]} />
      <View style={[s.dates, { left, top: height + 5, width }]}><Text style={[s.date, { color: c.muted }]}>{first.date.slice(2)}</Text>{width > 180 && <Text style={[s.date, { color: c.muted }]}>{points[Math.floor(points.length / 2)].date.slice(2)}</Text>}<Text style={[s.date, { color: c.muted }]}>{last.date.slice(2)}</Text></View>
      <View pointerEvents="none" testID="history-chart-readout" style={[s.tooltip, { width: tooltipWidth, left: cursor.x > left + width / 2 ? left + 6 : left + width - tooltipWidth - 6, backgroundColor: c.panel, borderColor: c.line }]}>
        <Text style={[s.tooltipDate, { color: c.muted }]}>{selected.date}</Text>
        <Text testID="history-selected-price" style={[s.tooltipPrice, { color: c.text }]}>{valueText}</Text>
        <Text testID="history-selected-change" style={[s.tooltipDate, { color: selected.change == null || selected.change === 0 ? c.muted : selected.change > 0 ? c.up : c.down }]}>当日 {dailyChange}</Text>
      </View>
      <View {...gesture.panHandlers} testID="history-chart-interaction" style={[s.interaction, { left, width, height }]} />
    </>}
    </View>
    <View style={s.navigation}>
      <Pressable accessibilityRole="button" accessibilityLabel="前一天" disabled={selectedIndex === 0} onPress={() => move(-1)} onTouchEnd={selectedIndex === 0 ? undefined : touchStep(-1)} style={[s.arrow, { backgroundColor: c.panel, borderColor: c.line }, selectedIndex === 0 && s.disabled]}><Text style={[s.arrowText, { color: c.brand }]}>‹</Text></Pressable>
      <View style={s.selection} accessibilityLiveRegion="polite"><Text testID="history-selected-date" style={[s.selectedDate, { color: c.text }]}>{selected.date}</Text><Text style={[s.hint, { color: c.muted }]}>拖动查看 · 第 {selectedIndex + 1}/{points.length} 天</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel="后一天" disabled={selectedIndex === points.length - 1} onPress={() => move(1)} onTouchEnd={selectedIndex === points.length - 1 ? undefined : touchStep(1)} style={[s.arrow, { backgroundColor: c.panel, borderColor: c.line }, selectedIndex === points.length - 1 && s.disabled]}><Text style={[s.arrowText, { color: c.brand }]}>›</Text></Pressable>
    </View>
  </View>;
}
const s = StyleSheet.create({
  container: { flex: 1, minHeight: 180, marginTop: 8 }, chart: { flex: 1, minHeight: 120, overflow: 'hidden' },
  tick: { position: 'absolute', fontSize: 10, textAlign: 'right', fontVariant: ['tabular-nums'] },
  grid: { position: 'absolute', height: StyleSheet.hairlineWidth },
  segment: { position: 'absolute', height: 2.5, backgroundColor: '#449eee', borderRadius: 2 },
  dot: { position: 'absolute', width: 8, height: 8, borderWidth: 1, borderRadius: 4, backgroundColor: '#449eee' },
  dates: { position: 'absolute', flexDirection: 'row', justifyContent: 'space-between' }, date: { fontSize: 10 },
  vertical: { position: 'absolute', width: 1, opacity: 0.5 }, horizontal: { position: 'absolute', height: 1, opacity: 0.25 },
  tooltip: { position: 'absolute', top: 8, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
  tooltipDate: { fontSize: 11, lineHeight: 16, fontVariant: ['tabular-nums'] }, tooltipPrice: { fontSize: 15, lineHeight: 21, fontWeight: '600', fontVariant: ['tabular-nums'] },
  interaction: { position: 'absolute', top: 0, ...(Platform.OS === 'web' ? { touchAction: 'none' as const } : {}) },
  navigation: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1 }, arrowText: { fontSize: 30, lineHeight: 34 },
  selection: { flex: 1, alignItems: 'center' }, selectedDate: { fontSize: 13, lineHeight: 19, fontWeight: '600', fontVariant: ['tabular-nums'] }, hint: { fontSize: 10, lineHeight: 16 }, disabled: { opacity: 0.35 },
});
