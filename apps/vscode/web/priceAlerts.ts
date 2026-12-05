import { rpc } from './bridge';
export type { AlertSide } from '../src/alerts';
import type { AlertSide, AlertRule } from '../src/alerts';
export type AlertSettings = Pick<AlertRule, 'upper' | 'lower'>;
export const readPriceAlert = (id: string): Promise<{ rule: AlertSettings; allowed: boolean }> => rpc('alerts.get', { id });
export const savePriceAlert = (id: string, name: string, side: AlertSide, text: string): Promise<{ rule: AlertSettings; allowed: boolean }> => rpc('alerts.save', { id, name, side, text });
export const openPriceAlertNotifications = () => rpc('alerts.settings');
