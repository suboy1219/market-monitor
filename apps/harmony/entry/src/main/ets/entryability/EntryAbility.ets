import { UIAbility } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { applyTheme, readTheme } from '../market/Theme';

export default class EntryAbility extends UIAbility {
  private mainWindow: window.Window | undefined = undefined;

  onForeground(): void {
    AppStorage.setOrCreate('marketForeground', true);
    this.keepScreenOn(true);
  }
  onBackground(): void {
    AppStorage.setOrCreate('marketForeground', false);
    this.keepScreenOn(false);
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    try { this.mainWindow = windowStage.getMainWindowSync(); }
    catch { hilog.error(0x0000, 'MarketMonitor', 'Unable to obtain main window'); }
    this.keepScreenOn(true);
    this.loadPage(windowStage);
  }

  onWindowStageDestroy(): void { this.mainWindow = undefined; }

  private async keepScreenOn(enabled: boolean): Promise<void> {
    const mainWindow = this.mainWindow;
    if (!mainWindow) return;
    try {
      await mainWindow.setWindowKeepScreenOn(enabled);
      hilog.info(0x0000, 'MarketMonitor', 'Window keep-screen-on: %{public}s', `${enabled}`);
    } catch {
      hilog.error(0x0000, 'MarketMonitor', 'Unable to keep the screen on');
    }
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
