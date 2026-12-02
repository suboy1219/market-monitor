import { UIAbility } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { applyTheme, readTheme } from '../market/Theme';

export default class EntryAbility extends UIAbility {
  onForeground(): void { AppStorage.setOrCreate('marketForeground', true); }
  onBackground(): void { AppStorage.setOrCreate('marketForeground', false); }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    this.loadPage(windowStage);
  }

  private async loadPage(windowStage: window.WindowStage): Promise<void> {
    let mode = 'light';
    try { mode = await readTheme(this.context); }
    catch { AppStorage.setOrCreate('marketThemeError', '主题读取失败，可重新选择亮色或暗色。'); }
    try {
      await windowStage.loadContent('pages/Index');
      applyTheme(this.context, mode);
      AppStorage.setOrCreate('marketThemeReady', true);
    } catch {
      hilog.error(0x0000, 'MarketMonitor', 'Unable to initialize home page');
    }
  }
}
