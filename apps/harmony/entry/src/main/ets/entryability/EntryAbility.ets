import { UIAbility } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';

export default class EntryAbility extends UIAbility {
  onForeground(): void { AppStorage.setOrCreate('marketForeground', true); }
  onBackground(): void { AppStorage.setOrCreate('marketForeground', false); }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    try {
      windowStage.loadContent('pages/Index').catch(() => {
        hilog.error(0x0000, 'MarketMonitor', 'Unable to load home page');
      });
    } catch {
      hilog.error(0x0000, 'MarketMonitor', 'Unable to initialize home page');
    }
  }
}
