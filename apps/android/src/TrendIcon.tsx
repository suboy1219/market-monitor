import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useThemeColors } from './theme';

export default function TrendIcon({ name, onPress }: { name: string; onPress: () => void }) {
  const c = useThemeColors();
  return <Pressable accessibilityRole="button" accessibilityLabel={`查看 ${name} 走势`} onPress={onPress} style={s.button}>
    <View accessible={false} style={[s.axis, { borderColor: c.brand }]}>
      <View style={[s.line, { backgroundColor: c.brand, left: 1, top: 9, width: 8, transform: [{ rotate: '-45deg' }] }]} />
      <View style={[s.line, { backgroundColor: c.brand, left: 6, top: 8, width: 7, transform: [{ rotate: '35deg' }] }]} />
      <View style={[s.line, { backgroundColor: c.brand, left: 10, top: 5, width: 10, transform: [{ rotate: '-55deg' }] }]} />
    </View>
  </Pressable>;
}
const s = StyleSheet.create({
  button: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  axis: { width: 23, height: 21, borderLeftWidth: 1.5, borderBottomWidth: 1.5 },
  line: { position: 'absolute', height: 2, borderRadius: 1 },
});
