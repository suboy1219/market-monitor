import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { appInfo, loadLatestRelease, openProjectLink } from './appUpdates';
import { AppRelease, compareVersions, PROJECT_URL, RELEASES_URL } from './releases';
import { useThemeColors } from './theme';

export function useAppUpdate(enabled: boolean) {
  const [latest, setLatest] = useState<AppRelease | null>(null);
  const [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null), started = useRef(false);
  const check = useCallback(async () => {
    if (request.current) return;
    const controller = new AbortController(); request.current = controller;
    setBusy(true); setMessage('');
    try {
      const release = await loadLatestRelease(controller.signal);
      if (controller.signal.aborted) return;
      setLatest(release);
      setMessage(!release ? '暂无当前平台的正式发布版本' : compareVersions(release.version, appInfo.version) > 0
        ? `发现新版本 ${release.version}` : '当前已是最新版本');
    } catch (error) {
      if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : '无法连接 GitHub，请检查网络后重试');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      if (request.current === controller) request.current = null;
    }
  }, []);
  useEffect(() => {
    if (enabled && !started.current) { started.current = true; void check(); }
  }, [enabled, check]);
  useEffect(() => () => { request.current?.abort(); }, []);
  return { latest, message, busy, check };
}

export default function AboutSettings({ update }: { update: ReturnType<typeof useAppUpdate> }) {
  const c = useThemeColors(), [linkError, setLinkError] = useState('');
  const open = async (url: string) => {
    setLinkError('');
    try { await openProjectLink(url); } catch { setLinkError('无法打开浏览器，请稍后重试'); }
  };
  const newer = update.latest && compareVersions(update.latest.version, appInfo.version) > 0;
  const buttonStyle = { paddingVertical: 10, minHeight: 40 };
  return <View testID="about-settings" style={{ gap: 4 }}>
    <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>版本与帮助</Text>
    <Text style={{ color: c.muted, fontSize: 12 }}>当前版本 {appInfo.version || '未知'} · {appInfo.platform === 'android' ? 'Android' : appInfo.platform === 'vscode' ? 'VS Code' : '浏览器预览'}</Text>
    <Pressable accessibilityRole="button" disabled={update.busy} onPress={() => void update.check()} style={buttonStyle}><Text style={{ color: c.brand }}>{update.busy ? '检查中…' : '检查更新'}</Text></Pressable>
    {!!update.message && <Text accessibilityLiveRegion="polite" style={{ color: c.muted, fontSize: 12 }}>{update.message}</Text>}
    {newer && <Pressable accessibilityRole="button" onPress={() => void open(update.latest!.url)} style={buttonStyle}><Text style={{ color: c.brand }}>前往 GitHub 更新 {update.latest!.version}</Text></Pressable>}
    <Pressable accessibilityRole="button" onPress={() => void open(RELEASES_URL)} style={buttonStyle}><Text style={{ color: c.brand }}>发布记录</Text></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="帮助（GitHub 项目主页）" onPress={() => void open(PROJECT_URL)} style={buttonStyle}><Text style={{ color: c.brand }}>帮助 · GitHub 项目主页</Text><Text style={{ color: c.muted, fontSize: 11, marginTop: 4 }}>{PROJECT_URL}</Text></Pressable>
    {!!linkError && <Text accessibilityRole="alert" style={{ color: c.warning, fontSize: 12 }}>{linkError}</Text>}
  </View>;
}
