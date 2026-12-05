import React, { useEffect, useState } from 'react';
import { AppState, NativeModules, Pressable, Text, View } from 'react-native';
import { useThemeColors } from './theme';
import { refreshHomeWidget } from './homeWidget.native';

export function HomeSettings() {
  const c = useThemeColors(), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const [live, setLive] = useState(true);
  useEffect(() => {
    const read = () => { void NativeModules.MarketHome.widgetLiveEnabled().then(setLive).catch(() => {}); };
    read();
    const sub = AppState.addEventListener('change', state => { if (state === 'active') read(); });
    return () => sub.remove();
  }, []);
  const toggleLive = async () => {
    setBusy(true); setMessage('');
    try { await NativeModules.MarketHome.setWidgetLiveEnabled(!live); setLive(!live); }
    catch { setMessage('请先添加桌面小组件，再开启持续刷新。'); }
    finally { setBusy(false); }
  };
  const add = async (alerts = false) => {
    setBusy(true); setMessage('');
    try {
      await refreshHomeWidget();
      if (alerts) { NativeModules.MarketHome.openAlerts('', ''); return; }
      const supported = await NativeModules.MarketHome.pinWidget();
      if (!supported) setMessage('请长按手机桌面，在“小组件”中选择 Market Monitor。');
    } catch { setMessage('暂时无法添加，请稍后重试。'); }
    finally { setBusy(false); }
  };
  return <View style={{ gap: 12 }}>
    <Text style={{ color: c.text, fontWeight: '600' }}>桌面与提醒</Text>
    <Pressable accessibilityRole="button" disabled={busy} onPress={() => void add()}><Text style={{ color: c.brand }}>{busy ? '准备中…' : '添加桌面小组件'}</Text></Pressable>
    <Pressable accessibilityRole="button" disabled={busy} onPress={() => void add(true)}><Text style={{ color: c.brand }}>管理价格提醒</Text></Pressable>
    <Pressable accessibilityRole="button" disabled={busy} onPress={() => void toggleLive()}><Text style={{ color: c.brand }}>{live ? '停止桌面 60 秒持续刷新' : '开启桌面 60 秒持续刷新'}</Text></Pressable>
    {!!message && <Text style={{ color: c.muted }}>{message}</Text>}
    <Text style={{ color: c.muted, fontSize: 11 }}>桌面最多 6 个标的。持续刷新显示逐秒倒计时，每轮结束后等待 60 秒，并显示常驻通知；耗电增加，锁屏省电可能延迟。停止后回到约 15 分钟的省电检查。</Text>
  </View>;
}
export function PriceAlertButton({ id, name }: { id: string; name: string }) {
  const c = useThemeColors();
  return <Pressable accessibilityRole="button" accessibilityLabel={`价格提醒 ${name}`} onPress={() => NativeModules.MarketHome.openAlerts(id, name)} style={{ paddingVertical: 12 }}><Text style={{ color: c.brand }}>价格提醒</Text></Pressable>;
}
