import { Linking } from 'react-native';
import { version } from '../../../package.json';
import { AppInfo, checkForUpdate } from './releases';

export const appInfo: AppInfo = { platform: 'browser', version };
export const loadLatestRelease = (signal?: AbortSignal) => checkForUpdate(appInfo, signal);
export const openProjectLink = async (url: string) => { await Linking.openURL(url); };
