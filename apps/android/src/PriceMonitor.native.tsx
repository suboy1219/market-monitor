import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { AlertSettings, AlertSide, openPriceAlertNotifications, readPriceAlert, savePriceAlert } from './priceAlerts.native';
import type { PriceMonitorProps } from './PriceMonitor';
import { ThemeColors, useThemeColors } from './theme';
import { priceAlertDistance } from './priceAlertDistance';

export default function PriceMonitor({ id, name, unit, price, decimals, disabled }: PriceMonitorProps) {
  const c = useThemeColors(), s = useMemo(() => styles(c), [c]);
  const [rule, setRule] = useState<AlertSettings>({}), [side, setSide] = useState<AlertSide>('upper');
  const [text, setText] = useState(''), [ready, setReady] = useState(false), [busy, setBusy] = useState(false);
  const [allowed, setAllowed] = useState(true), [error, setError] = useState(''), [open, setOpen] = useState(false);
  const editing = useRef(false), saving = useRef(false), alive = useRef(true), loaded = useRef(false);
  const readVersion = useRef(0), retry = useRef<() => Promise<void>>(async () => {});
  const selected = useRef(side); selected.current = side;
  useEffect(() => {
    alive.current = true;
    const read = async () => {
      const version = ++readVersion.current;
      try {
        const result = await readPriceAlert(id);
        if (!alive.current || saving.current || version !== readVersion.current) return;
        setRule(result.rule); setAllowed(result.allowed); setReady(true); setError('');
        if (!editing.current || !loaded.current) {
          const next = result.rule[selected.current] ? selected.current : result.rule.upper ? 'upper' : result.rule.lower ? 'lower' : selected.current;
          selected.current = next; setSide(next); setText(result.rule[next]?.threshold.toString() || '');
        }
        loaded.current = true;
      } catch { if (alive.current && version === readVersion.current) setError('提醒读取失败，请重试'); }
    };
    void read();
    const sub = AppState.addEventListener('change', state => { if (state === 'active') void read(); });
    retry.current = read;
    return () => { alive.current = false; readVersion.current++; sub.remove(); };
  }, [id]);
  const close = () => { if (!saving.current) { editing.current = false; setOpen(false); setError(''); } };
  const show = (next: AlertSide = rule.upper ? 'upper' : rule.lower ? 'lower' : 'upper') => {
    if (disabled) return;
    selected.current = next; setSide(next); setText(rule[next]?.threshold.toString() || '');
    editing.current = true; setOpen(true);
    if (ready) setError(''); else void retry.current();
  };
  const save = async () => {
    if (!ready || saving.current || disabled) return;
    saving.current = true; readVersion.current++; setBusy(true); setError('');
    try {
      const result = await savePriceAlert(id, name, side, text);
      if (!alive.current) return;
      setRule(result.rule); setAllowed(result.allowed);
      setText(result.rule[side]?.threshold.toString() || '');
      if (result.allowed || !(result.rule.upper || result.rule.lower)) { editing.current = false; setOpen(false); }
    } catch (e) { if (alive.current) setError(e instanceof Error ? e.message : '保存失败，请重试'); }
    finally { saving.current = false; if (alive.current) setBusy(false); }
  };
  const locked = disabled || !ready || busy;
  const active = Boolean(rule.upper || rule.lower);
  return <View style={s.summary} testID={`price-monitor-${id}`}>
    {active ? (['upper', 'lower'] as const).map(key => rule[key] && <Pressable key={key} accessibilityRole="button" accessibilityLabel={`编辑${name}价格监控：${key === 'upper' ? '大于' : '小于'} ${rule[key]!.threshold}`} accessibilityHint="括号内为目标值减当前报价，点击打开编辑窗口" disabled={disabled} onPress={() => show(key)} style={s.trigger}><Text style={[s.condition, !allowed && { color: c.warning }]}>监控 {key === 'upper' ? '>' : '<'} {rule[key]!.threshold} ({priceAlertDistance(rule[key]!.threshold, price, decimals)})</Text></Pressable>) : <Pressable accessibilityRole="button" accessibilityLabel={`设置${name}价格监控`} disabled={disabled} onPress={() => show()} style={s.trigger}><Text style={s.empty}>＋提醒</Text></Pressable>}
    <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={s.overlay}>
        <Pressable accessibilityRole="button" accessibilityLabel="取消价格监控编辑" onPress={close} style={StyleSheet.absoluteFill} />
        <View accessibilityViewIsModal role="dialog" accessibilityLabel={`${name}价格监控`} testID="price-monitor-modal" style={s.panel}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
            <View style={s.header}><Text style={s.title}>价格监控</Text><Pressable accessibilityRole="button" accessibilityLabel="关闭价格监控" disabled={busy} onPress={close} style={s.close}><Text style={s.closeText}>×</Text></Pressable></View>
            <Text style={s.subtitle}>{name}{unit ? ` · ${unit}` : ''}</Text>
            <View accessibilityRole="radiogroup" accessibilityLabel="价格提醒条件" style={s.options}>{(['upper', 'lower'] as const).map(key => <Pressable key={key} accessibilityRole="radio" accessibilityLabel={key === 'upper' ? '大于' : '小于'} aria-checked={side === key} disabled={locked} style={[s.option, side === key && s.selected]} onPress={() => { setSide(key); setText(rule[key]?.threshold.toString() || text); setError(''); }}><Text style={[s.optionText, side === key && { color: c.brand }]}>{key === 'upper' ? '>  大于' : '<  小于'}</Text></Pressable>)}</View>
            <TextInput accessibilityLabel={`${name}监控目标价`} value={text} placeholder="输入目标价" placeholderTextColor={c.muted} editable={!locked} keyboardType="numeric" autoCorrect={false} maxLength={24} selectTextOnFocus selectionColor={c.brand} style={s.input} onChangeText={value => { setText(value); setError(''); }} onSubmitEditing={() => void save()} returnKeyType="done" />
            <Text style={s.hint}>满足条件时发送系统通知。留空保存可关闭当前方向，另一个方向保留。</Text>
            {!allowed && active && <Pressable accessibilityRole="button" onPress={() => { void openPriceAlertNotifications().catch(() => setError('无法打开通知设置')); }}><Text style={s.warning}>提醒已保存，点此开启系统通知</Text></Pressable>}
            {!!error && <Text accessibilityRole="alert" style={s.warning}>{error}</Text>}
            {!ready && <Pressable accessibilityRole="button" onPress={() => void retry.current()} style={s.cancel}><Text style={s.optionText}>重新读取提醒</Text></Pressable>}
            <View style={s.actions}><Pressable accessibilityRole="button" disabled={busy} onPress={close} style={s.cancel}><Text style={s.optionText}>取消</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`保存${name}价格监控`} disabled={locked} onPress={() => void save()} style={[s.save, locked && s.dim]}><Text style={s.saveText}>{busy ? '保存中…' : '保存'}</Text></Pressable></View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  </View>;
}
const styles = (c: ThemeColors) => StyleSheet.create({
  summary: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 10, maxWidth: '100%' },
  trigger: { minHeight: 30, justifyContent: 'center', paddingVertical: 4 }, condition: { color: c.brand, fontSize: 13, fontVariant: ['tabular-nums'] }, empty: { color: c.muted, fontSize: 11 },
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: '#00000088' },
  panel: { width: '100%', maxWidth: 360, maxHeight: '90%', borderRadius: 18, backgroundColor: c.panel, borderWidth: 1, borderColor: c.line, overflow: 'hidden' },
  content: { padding: 20, gap: 16 }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, title: { color: c.text, fontSize: 19, fontWeight: '600' },
  close: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', marginRight: -8, marginTop: -8 }, closeText: { color: c.muted, fontSize: 26 }, subtitle: { color: c.muted, fontSize: 13, marginTop: -12 },
  options: { flexDirection: 'row', backgroundColor: c.bg, padding: 4, borderRadius: 10, gap: 4 }, option: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 7 }, selected: { backgroundColor: c.line }, optionText: { color: c.muted, fontSize: 14 },
  input: { minHeight: 54, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: c.line, borderRadius: 10, color: c.text, fontSize: 24, fontVariant: ['tabular-nums'] },
  hint: { color: c.muted, fontSize: 12, lineHeight: 19 }, warning: { color: c.warning, fontSize: 12, lineHeight: 19 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }, cancel: { minHeight: 44, paddingHorizontal: 20, justifyContent: 'center' }, save: { minHeight: 44, paddingHorizontal: 26, borderRadius: 9, justifyContent: 'center', backgroundColor: c.brand }, saveText: { color: c.bg, fontSize: 14, fontWeight: '600' }, dim: { opacity: 0.5 },
});
