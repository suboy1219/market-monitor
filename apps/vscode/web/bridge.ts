interface HostMessage { id: number; result?: unknown; error?: string }
interface HostApi { postMessage(message: unknown): void }
declare function acquireVsCodeApi(): HostApi;
const api = acquireVsCodeApi();
let sequence = 0;
const pending = new Map<number, { resolve(value: any): void; reject(error: Error): void }>();
window.addEventListener('message', (event: MessageEvent<HostMessage>) => {
  const message = event.data;
  const request = pending.get(message?.id);
  if (!request) return;
  pending.delete(message.id);
  if (message.error) request.reject(new Error(message.error)); else request.resolve(message.result);
});
export function rpc<T = any>(method: string, params: unknown = {}, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) return Promise.reject(new Error('请求已取消'));
  const id = ++sequence;
  return new Promise<T>((resolve, reject) => {
    const abort = () => {
      pending.delete(id); clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      api.postMessage({ id, method: 'cancel' });
      reject(new Error('请求已取消'));
    };
    const timer = setTimeout(abort, 50000);
    const cleanup = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); };
    pending.set(id, { resolve(value) { cleanup(); resolve(value); }, reject(error) { cleanup(); reject(error); } });
    signal?.addEventListener('abort', abort, { once: true });
    api.postMessage({ id, method, params });
  });
}
