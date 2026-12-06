export const PROJECT_URL = 'https://github.com/suboy1219/market-monitor';
export const RELEASES_URL = `${PROJECT_URL}/releases`;
export const RELEASES_API = 'https://api.github.com/repos/suboy1219/market-monitor/releases';
export type ReleasePlatform = 'android' | 'vscode' | 'browser';
export interface AppInfo { platform: ReleasePlatform; version: string }
export interface AppRelease { version: string; url: string }

function versionParts(version: string): number[] {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('无法识别当前版本');
  const parts = version.split('.').map(Number);
  if (!parts.every(Number.isSafeInteger)) throw new Error('无法识别当前版本');
  return parts;
}
export function compareVersions(left: string, right: string): number {
  const a = versionParts(left), b = versionParts(right);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
  return 0;
}
export function selectRelease(releases: unknown[], platform: ReleasePlatform): AppRelease | null {
  let latest: AppRelease | null = null;
  for (const release of releases) {
    if (!release || typeof release !== 'object') continue;
    const item = release as Record<string, unknown>;
    if (item.draft !== false || item.prerelease !== false || typeof item.tag_name !== 'string') continue;
    const match = new RegExp(`^${platform}-v(\\d+\\.\\d+\\.\\d+)$`).exec(item.tag_name);
    if (!match) continue;
    try {
      if (!latest || compareVersions(match[1], latest.version) > 0) {
        versionParts(match[1]);
        latest = { version: match[1], url: `${RELEASES_URL}/tag/${item.tag_name}` };
      }
    } catch { /* Ignore malformed published tags. */ }
  }
  return latest;
}

// The repository publishes platforms independently; /releases/latest may be for another app.
export async function checkForUpdate(info: AppInfo, signal?: AbortSignal): Promise<AppRelease | null> {
  versionParts(info.version);
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) throw new Error('检查更新已取消');
  signal?.addEventListener('abort', abort);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { abort(); reject(new Error('检查更新超时，请检查网络后重试')); }, 12000);
  });
  try {
    return await Promise.race([(async () => {
      let latest: AppRelease | null = null;
      for (let page = 1; page <= 10; page++) {
        if (controller.signal.aborted) throw new Error('检查更新已取消');
        const response = await fetch(`${RELEASES_API}?per_page=100&page=${page}`, {
          signal: controller.signal, credentials: 'omit', headers: { Accept: 'application/vnd.github+json' },
        });
        if (!response.ok) throw new Error(response.status === 403 || response.status === 429
          ? 'GitHub 请求受限，请稍后重试或查看发布记录' : `检查更新失败（HTTP ${response.status}），请稍后重试`);
        const data: unknown = await response.json();
        if (controller.signal.aborted) throw new Error('检查更新已取消');
        if (!Array.isArray(data)) throw new Error('版本信息格式异常，请稍后重试');
        const found = selectRelease(data, info.platform);
        if (found && (!latest || compareVersions(found.version, latest.version) > 0)) latest = found;
        if (data.length < 100) return latest;
      }
      throw new Error('发布记录过多，请前往 GitHub 查看');
    })(), timeout]);
  } catch (error) {
    if (controller.signal.aborted) throw new Error('检查更新超时或已取消，请重试');
    if (error instanceof TypeError) throw new Error('无法连接 GitHub，请检查网络后重试');
    throw error instanceof Error ? error : new Error('无法连接 GitHub，请检查网络后重试');
  } finally { if (timer !== undefined) clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}

export function isProjectLink(url: unknown): url is string {
  return typeof url === 'string' && (url === PROJECT_URL || url === RELEASES_URL ||
    /^https:\/\/github\.com\/suboy1219\/market-monitor\/releases\/tag\/(android|vscode|browser)-v\d+\.\d+\.\d+$/.test(url));
}
