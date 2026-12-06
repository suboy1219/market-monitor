import { Linking, NativeModules } from 'react-native';
import { AppInfo, checkForUpdate } from './releases';

// Use the installed APK's version, which is independent of the workspace's npm version.
export const appInfo: AppInfo = { platform: 'android', version: NativeModules.MarketHome.appVersion || '' };
export const loadLatestRelease = (signal?: AbortSignal) => checkForUpdate(appInfo, signal);
export const openProjectLink = async (url: string) => { await Linking.openURL(url); };
