import { HistoryRequest, HistorySnapshot, parseHistorySnapshot } from '@market-monitor/core';

const PREFIX = 'market-monitor:history:v1:', INDEX = 'market-monitor:history:keys:v1', LIMIT = 48;
interface Storage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<unknown>;
  multiRemove(keys: string[]): Promise<unknown>;
}
let writes: Promise<unknown> = Promise.resolve();
function key(source: string, request: HistoryRequest): string {
  return PREFIX + encodeURIComponent(JSON.stringify([source, request.kind, request.id, request.range]));
}
export async function readHistoryCache(storage: Storage, source: string, request: HistoryRequest): Promise<HistorySnapshot | null> {
  try {
    const raw = await storage.getItem(key(source, request));
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (saved.source !== source) return null;
    const snapshot = parseHistorySnapshot(saved.snapshot, request);
    return snapshot.points.length ? snapshot : null;
  } catch { return null; }
}
export async function writeHistoryCache(storage: Storage, source: string, request: HistoryRequest, snapshot: HistorySnapshot): Promise<void> {
  const validated = parseHistorySnapshot({ ok: true, ...snapshot }, request);
  if (!validated.points.length) return;
  const entryKey = key(source, request);
  const work = async () => {
    await storage.setItem(entryKey, JSON.stringify({ source, snapshot: { ok: true, ...validated } }));
    let previous: unknown = [];
    try { previous = JSON.parse(await storage.getItem(INDEX) || '[]'); } catch { /* Rebuild damaged cache metadata. */ }
    const keys = [entryKey, ...new Set(Array.isArray(previous) ? previous.filter((item): item is string => typeof item === 'string' && item.startsWith(PREFIX) && item !== entryKey) : [])];
    await storage.setItem(INDEX, JSON.stringify(keys.slice(0, LIMIT)));
    if (keys.length > LIMIT) await storage.multiRemove(keys.slice(LIMIT));
  };
  // Serialize writes from a closed modal and its successor. Eviction touches
  // only this cache's keys, never preferences or latest-quote snapshots.
  const task = writes.catch(() => {}).then(work);
  writes = task;
  await task;
}
