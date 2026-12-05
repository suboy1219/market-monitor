import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useThemeColors } from '../../android/src/theme';
import { rpc } from './bridge';
export function HomeSettings() {
  const c = useThemeColors();
  return <View style={{ gap: 8 }}><Pressable accessibilityRole="button" onPress={() => void rpc('settings.open')}><Text style={{ color: c.brand }}>行情来源与状态栏设置</Text></Pressable><Text style={{ color: c.muted, fontSize: 11 }}>价格提醒通过 VS Code 通知显示。关闭监控面板后继续每 60 秒检查；退出 VS Code 后停止。</Text></View>;
}
export function PriceAlertButton() { return null; }
