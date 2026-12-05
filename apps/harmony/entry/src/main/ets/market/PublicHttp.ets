import { http } from '@kit.NetworkKit';
import { util } from '@kit.ArkTS';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { assertPublicMarketUrl, sourceHealthJson } from '../generated/market';

// Each refresh owns its native handles. Page hiding or the total deadline stops
// active requests, and prevents a queued provider fallback from starting.
export class PublicHttp {
  private stopped: boolean = false;
  private startedAt: number = Date.now();
  private pending: Map<http.HttpRequest, () => void> = new Map();
  private deadline: number = setTimeout(() => this.cancel(), 18000);

  async getText(url: string, headersJson: string): Promise<string> {
    assertPublicMarketUrl(url);
    if (this.stopped) throw new Error('Request aborted');
    const host = url.split('/')[2];
    const startedAt = Date.now();
    const task = http.createHttp();
    let timeout: number = -1;
    try {
      return await new Promise<string>((resolve, reject) => {
        this.pending.set(task, () => reject(new Error('Request aborted')));
        timeout = setTimeout(() => {
          reject(new Error('Request timeout'));
        }, 8000);
        task.request(url, {
          method: http.RequestMethod.GET,
          header: JSON.parse(headersJson) as Record<string, string>,
          expectDataType: http.HttpDataType.ARRAY_BUFFER,
          connectTimeout: 8000, readTimeout: 8000, usingCache: false
        }).then(response => {
          hilog.info(0x0000, 'MarketHttp', '%{public}s HTTP %{public}d in %{public}d ms', host, response.responseCode, Date.now() - startedAt);
          if (response.responseCode !== 200) {
            reject(new Error(`HTTP ${response.responseCode}`));
            return;
          }
          // Tencent/Sina text quotes use GBK; JSON sources use UTF-8.
          const encoding = url.startsWith('https://qt.gtimg.cn/') || url.startsWith('https://hq.sinajs.cn/') ? 'gb18030' : 'utf-8';
          const decoder = util.TextDecoder.create(encoding);
          resolve(decoder.decodeToString(new Uint8Array(response.result as ArrayBuffer)));
        }).catch((error: Error) => reject(error));
      });
    } catch (error) {
      // Public hostname only: no request parameters, headers or response bodies.
      const failure = error as BusinessError;
      const message = failure.message || `${error}`;
      hilog.warn(0x0000, 'MarketHttp', '%{public}s failed (%{public}d): %{public}s', host, failure.code || 0, message);
      throw new Error(message);
    } finally {
      clearTimeout(timeout);
      this.pending.delete(task);
      task.destroy();
    }
  }

  cancel(): void {
    if (!this.stopped) hilog.info(0x0000, 'MarketSources', 'Round %{public}d ms; %{public}s', Date.now() - this.startedAt, sourceHealthJson());
    this.stopped = true;
    clearTimeout(this.deadline);
    this.pending.forEach((reject: () => void) => {
      reject();
    });
    this.pending.clear();
  }
}
