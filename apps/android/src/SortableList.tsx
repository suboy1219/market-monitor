import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { PanResponder, Platform, ScrollView, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useThemeColors } from './theme';

export interface SortScroll {
  scroll: React.RefObject<ScrollView | null>;
  offset: React.RefObject<number>;
  onDragging: (dragging: boolean) => void;
}
export const SortScrollContext = createContext<SortScroll | null>(null);
interface Props<T> {
  items: readonly T[];
  keyOf: (item: T) => string;
  nameOf: (item: T) => string;
  disabled?: boolean;
  onMove: (source: string, target: string) => void;
  renderItem: (item: T, handle: React.ReactNode) => React.ReactNode;
}
interface Drag {
  key: string; target: string; startY: number; fingerY: number;
  startOffset: number; top: number; bottom: number; dy: number;
}

// Leave the quote cards mounted while dragging. Only presentation moves; the
// preference list is committed once, on release, and cancellation never saves.
export default function SortableList<T>(props: Props<T>) {
  const colors = useThemeColors(), scroll = useContext(SortScrollContext);
  const latest = useRef(props); latest.current = props;
  const heights = useRef(new Map<string, number>());
  const responders = useRef(new Map<string, ReturnType<typeof PanResponder.create>>());
  const drag = useRef<Drag | null>(null);
  const [preview, setPreview] = useState<Drag | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const update = () => {
    const current = drag.current;
    if (!current) return;
    current.dy = current.fingerY - current.startY + (scroll?.offset.current ?? 0) - current.startOffset;
    // Web onLayout observes size, not position. Derive offsets from current
    // order so restoration, additions and earlier moves cannot leave stale y's.
    let y = 0;
    const layouts = new Map<string, { y: number; height: number }>();
    for (const item of latest.current.items) {
      const key = latest.current.keyOf(item), height = heights.current.get(key) ?? 0;
      layouts.set(key, { y, height }); y += height;
    }
    const own = layouts.get(current.key);
    if (own) {
      // A transformed card can extend web scroll overflow. Bound it to the
      // list so edge scrolling cannot keep growing the scrollable content.
      current.dy = Math.max(-own.y, Math.min(current.dy, y - own.y - own.height));
      const center = own.y + own.height / 2 + current.dy;
      let nearest = Infinity;
      for (const item of latest.current.items) {
        const key = latest.current.keyOf(item), layout = layouts.get(key);
        if (!layout) continue;
        const distance = Math.abs(center - layout.y - layout.height / 2);
        if (distance < nearest) { nearest = distance; current.target = key; }
      }
    }
    setPreview({ ...current });
  };
  const stop = (commit: boolean) => {
    const current = drag.current;
    drag.current = null;
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setPreview(null); scroll?.onDragging(false);
    if (commit && current && current.target !== current.key && !latest.current.disabled) latest.current.onMove(current.key, current.target);
  };
  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
    if (drag.current) scroll?.onDragging(false);
    drag.current = null;
  }, [scroll]);
  useEffect(() => {
    if (drag.current && (props.disabled || !props.items.some(item => props.keyOf(item) === drag.current!.key))) stop(false);
  }, [props.items, props.disabled]);

  const begin = (key: string, pageY: number) => {
    if (latest.current.disabled || latest.current.items.length < 2) return;
    drag.current = { key, target: key, startY: pageY, fingerY: pageY, startOffset: scroll?.offset.current ?? 0, top: 0, bottom: Infinity, dy: 0 };
    scroll?.onDragging(true); update();
    scroll?.scroll.current?.getNativeScrollRef()?.measureInWindow((_x, y, _width, height) => {
      if (drag.current) { drag.current.top = y; drag.current.bottom = y + height; }
    });
    timer.current = setInterval(() => {
      const current = drag.current;
      if (!current || !scroll) return;
      const edge = 64;
      const speed = current.fingerY < current.top + edge ? -12 : current.fingerY > current.bottom - edge ? 12 : 0;
      if (speed) scroll.scroll.current?.scrollTo({ y: Math.max(0, scroll.offset.current + speed), animated: false });
      update();
    }, 32);
  };

  return <View>{props.items.map(item => {
    const key = props.keyOf(item), name = props.nameOf(item), active = preview?.key === key;
    const from = preview ? props.items.findIndex(value => props.keyOf(value) === preview.key) : -1;
    const to = preview ? props.items.findIndex(value => props.keyOf(value) === preview.target) : -1;
    const index = props.items.indexOf(item), height = preview ? heights.current.get(preview.key) ?? 0 : 0;
    const shift = active ? preview!.dy : from < to && index > from && index <= to ? -height : from > to && index >= to && index < from ? height : 0;
    const disabled = props.disabled || props.items.length < 2;
    const gesture = responders.current.get(key) ?? PanResponder.create({
      onStartShouldSetPanResponder: () => !latest.current.disabled && latest.current.items.length > 1,
      onMoveShouldSetPanResponder: () => !latest.current.disabled && latest.current.items.length > 1,
      onPanResponderGrant: event => begin(key, event.nativeEvent.pageY),
      onPanResponderMove: (_event, state) => { if (drag.current) { drag.current.fingerY = drag.current.startY + state.dy; update(); } },
      onPanResponderRelease: (_event, state) => { if (drag.current) { drag.current.fingerY = drag.current.startY + state.dy; update(); } stop(true); },
      onPanResponderTerminate: () => stop(false),
      onPanResponderTerminationRequest: () => false,
    });
    responders.current.set(key, gesture);
    const handle = <View {...gesture.panHandlers} testID={`sort-handle-${key}`} accessible accessibilityRole="adjustable" accessibilityLabel={`拖动排序 ${name}`} accessibilityHint="按住手柄上下拖动，松手保存顺序；也可使用上下调整操作" accessibilityState={{ disabled }} accessibilityActions={[{ name: 'increment', label: '下移' }, { name: 'decrement', label: '上移' }]} onAccessibilityAction={event => {
      const direction = event.nativeEvent.actionName === 'increment' ? 1 : event.nativeEvent.actionName === 'decrement' ? -1 : 0;
      const target = props.items[index + direction];
      if (!disabled && direction && target) props.onMove(key, props.keyOf(target));
    }} style={[styles.handle, Platform.OS === 'web' && webHandleStyle, disabled && { opacity: 0.35 }]}><Text selectable={false} style={{ color: active ? colors.brand : colors.muted, fontSize: 22 }}>≡</Text></View>;
    return <View key={key} onLayout={event => { heights.current.set(key, event.nativeEvent.layout.height); }} style={{ zIndex: active ? 10 : 0 }}>
      <View style={{ transform: [{ translateY: shift }], opacity: active ? 0.9 : 1 }}>{props.renderItem(item, handle)}</View>
    </View>;
  })}</View>;
}
const webHandleStyle: ViewStyle & { touchAction: 'none' } = { touchAction: 'none' };
const styles = StyleSheet.create({ handle: { width: 40, minHeight: 44, alignItems: 'center', justifyContent: 'center', cursor: 'pointer' } });
