import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

export type AlertSide = 'upper' | 'lower';
export interface AlertSettings { upper?: { threshold: number }; lower?: { threshold: number } }
const bridge = NativeModules.MarketHome;

export function parseAlertPrice(text: string): number | null {
  const value = text.trim();
  if (!value) return null;
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) || !Number.isFinite(Number(value))) throw new Error('请输入有效价格');
  return Number(value);
}
export async function readPriceAlert(id: string): Promise<{ rule: AlertSettings; allowed: boolean }> {
  const result = JSON.parse(await bridge.getPriceAlerts());
  return { rule: result.rules[id] || {}, allowed: result.allowed };
}
export async function savePriceAlert(id: string, name: string, side: AlertSide, text: string) {
  const threshold = parseAlertPrice(text);
  // Persist first so denying permission never discards the user's rule.
  await bridge.setPriceAlert(id, name, side, threshold);
  if (threshold !== null && Platform.OS === 'android' && Number(Platform.Version) >= 33) {
    const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
    if (!await PermissionsAndroid.check(permission)) await PermissionsAndroid.request(permission);
  }
  if (threshold !== null) await bridge.evaluatePriceAlerts();
  return readPriceAlert(id);
}
export function openPriceAlertNotifications() { return bridge.openPriceAlertNotifications(); }
