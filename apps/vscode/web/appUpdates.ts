import { version } from '../package.json';
import { AppInfo, AppRelease } from '../../android/src/releases';
import { rpc } from './bridge';

export const appInfo: AppInfo = { platform: 'vscode', version };
export const loadLatestRelease = (signal?: AbortSignal) => rpc<AppRelease | null>('updates.check', {}, signal);
export const openProjectLink = async (url: string) => { await rpc('project.open', { url }); };
