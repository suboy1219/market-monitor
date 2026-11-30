import React, { useState } from 'react';
import { NativeModules, Pressable, Text, View } from 'react-native';
import { useThemeColors } from './theme';
import { refreshHomeWidget } from './homeWidget.native';

export function HomeSettings() {
  const c = useThemeColors(), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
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
    {!!message && <Text style={{ color: c.muted }}>{message}</Text>}
    <Text style={{ color: c.muted, fontSize: 11 }}>桌面可选择最多 6 个标的。后台约每 15 分钟检查行情，省电模式可能延迟。</Text>
  </View>;
}
export function PriceAlertButton({ id, name }: { id: string; name: string }) {
  const c = useThemeColors();
  return <Pressable accessibilityRole="button" accessibilityLabel={`价格提醒 ${name}`} onPress={() => NativeModules.MarketHome.openAlerts(id, name)} style={{ paddingVertical: 12 }}><Text style={{ color: c.brand }}>价格提醒</Text></Pressable>;
}
