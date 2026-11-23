import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { INDEX_CATALOG, IndexWatchItem } from '@market-monitor/core';

export default function IndexEditor({ list, originalKey, onSave, onCancel }: {
  list: IndexWatchItem[]; originalKey: string | null;
  onSave: (key: string, alias: string) => void; onCancel: () => void;
}) {
  const original = list.find(item => item.key === originalKey);
  const choices = INDEX_CATALOG.filter(def => def.key === originalKey || !list.some(item => item.key === def.key));
  const [selected, setSelected] = useState(originalKey || choices[0]?.key || '');
  const [alias, setAlias] = useState(original?.alias || '');
  const def = INDEX_CATALOG.find(item => item.key === selected);
  return <View style={s.panel}>
    <Text style={s.title}>{originalKey === null ? '添加指数标的' : '编辑指数标的'}</Text>
    <Text style={s.hint}>选择行情标的</Text>
    <View style={s.choices}>{choices.map(item => <Pressable key={item.key} accessibilityRole="radio" accessibilityState={{ checked: selected === item.key }} onPress={() => setSelected(item.key)} style={[s.choice, selected === item.key && s.selected]}><Text style={s.text}>{item.name}</Text></Pressable>)}</View>
    {!choices.length && <Text style={s.hint}>支持的行情标的已全部添加。</Text>}
    {def && <Text style={s.hint}>{def.description}{def.valueUnit ? ` · 单位 ${def.valueUnit}` : ''}</Text>}
    <Text style={s.hint}>显示名称（可选，留空使用原名称）</Text>
    <TextInput accessibilityLabel="指数显示名称" value={alias} onChangeText={setAlias} maxLength={40} placeholder={def?.name || '显示名称'} placeholderTextColor="#91a4b7" style={s.input} />
    <View style={s.actions}><Pressable accessibilityRole="button" onPress={onCancel} style={s.button}><Text style={s.text}>取消</Text></Pressable><Pressable accessibilityRole="button" disabled={!selected} onPress={() => onSave(selected, alias)} style={s.button}><Text style={s.text}>保存标的</Text></Pressable></View>
  </View>;
}
const s = StyleSheet.create({
  panel: { padding: 16, marginVertical: 16, backgroundColor: '#121d28', borderWidth: 1, borderColor: '#233446', borderRadius: 12, gap: 12 },
  title: { color: '#ecf3f9', fontSize: 17, fontWeight: '600' }, hint: { color: '#91a4b7', fontSize: 13, lineHeight: 20 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, choice: { padding: 10, borderWidth: 1, borderColor: '#233446', borderRadius: 8 }, selected: { borderColor: '#76e0ca', backgroundColor: '#233446' },
  text: { color: '#76e0ca', fontSize: 14 }, input: { color: '#ecf3f9', fontSize: 14, padding: 12, borderWidth: 1, borderColor: '#233446', borderRadius: 8 }, actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12 }, button: { padding: 10, borderRadius: 8, backgroundColor: '#233446' },
});
