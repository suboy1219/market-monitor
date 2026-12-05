import { preferences } from '@kit.ArkData';
import {
  IndexChoice, IndexRow, SavedMarketState, indexChoicesJson, indexRowsJson, loadIndices,
  mergeIndexState, missingIndices, moveIndexInState, restoreIndexState, toggleIndex, useDualPane
} from '../generated/market';
import { PublicHttp } from '../market/PublicHttp';
import { StockPanel } from './StockPanel';
import { applyTheme, saveTheme } from '../market/Theme';

@Entry
@Component
struct Index {
  @State private rows: IndexRow[] = [];
  @State private choices: IndexChoice[] = [];
  @State private busy: boolean = false;
  @State private refreshing: boolean = false;
  @State private refreshRemaining: number = 60;
  private nextRefreshAt: number = 0;
  @State private ready: boolean = false;
  @State private settings: boolean = false;
  @State private stockSettings: boolean = false;
  @State private message: string = '正在读取本地行情…';
  @State private dualPane: boolean = false;
  @State private selectedPane: string = 'index';
  @State private pageVisible: boolean = false;
  @StorageLink('marketTheme') private themeMode: string = 'light';
  @StorageLink('marketThemeReady') private themeReady: boolean = false;
  @StorageLink('marketThemeError') private themeError: string = '';
  @State private themeSaving: boolean = false;
  @StorageLink('marketForeground') @Watch('foregroundChanged') private foreground: boolean = true;
  private saved: string = '';
  private store: preferences.Preferences | undefined = undefined;
  private request: PublicHttp | undefined = undefined;
  private timer: number = -1;
  private visible: boolean = false;
  private generation: number = 0;
  private touching: boolean = false;
  private moving: number = 0;
  private releaseTimer: number = -1;
  private writer: SavedMarketState = new SavedMarketState('');
  @State private pressedKey: string = '';

  aboutToAppear(): void { this.initialize(); }
  onPageShow(): void { this.visible = true; this.pageVisible = true; this.start(); }
  onPageHide(): void { this.visible = false; this.pageVisible = false; this.stop(); }
  aboutToDisappear(): void { this.visible = false; this.stop(); }

  private async changeTheme(mode: string): Promise<void> {
    if (this.themeSaving || !this.themeReady) return;
    this.themeSaving = true;
    try {
      const context = this.getUIContext().getHostContext();
      if (!context) throw new Error('应用上下文尚未就绪');
      await saveTheme(context, mode);
      applyTheme(context, mode);
      this.themeError = '';
    } catch { this.themeError = '主题切换失败，请重试。'; }
    finally { this.themeSaving = false; }
  }

  private async initialize(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const context = this.getUIContext().getHostContext();
      if (!context) throw new Error('应用上下文尚未就绪');
      this.store = await preferences.getPreferences(context, { name: 'market_monitor' });
      const cached = await this.store.get('indices_v1', '');
      if (typeof cached !== 'string') throw new Error('本地行情记录格式不正确');
      this.saved = restoreIndexState(cached);
      this.writer = new SavedMarketState(this.saved);
      this.renderRows();
      this.ready = true;
      this.message = '';
    } catch {
      this.message = '本地数据读取失败，原有记录已保留。请重试。';
    } finally { this.busy = false; }
    this.start();
  }

  private renderRows(): void {
    if (this.touching || this.moving > 0) return;
    this.rows = JSON.parse(indexRowsJson(this.saved)) as IndexRow[];
    this.choices = JSON.parse(indexChoicesJson(this.saved)) as IndexChoice[];
  }

  private foregroundChanged(): void {
    if (this.foreground) this.start();
    else this.stop();
  }

  private start(): void {
    if (!this.visible || !this.foreground || !this.ready || this.timer !== -1) return;
    this.renderRows();
    this.refresh();
    this.timer = setInterval(() => {
      if (this.nextRefreshAt === 0) return;
      this.refreshRemaining = Math.max(0, Math.ceil((this.nextRefreshAt - Date.now()) / 1000));
      if (this.refreshRemaining === 0 && !this.touching) { this.renderRows(); this.refresh(); }
    }, 1000);
  }

  private stop(): void {
    this.touching = false;
    this.pressedKey = '';
    clearTimeout(this.releaseTimer);
    clearInterval(this.timer);
    this.timer = -1;
    this.nextRefreshAt = 0;
    this.generation++;
    this.request?.cancel();
    this.request = undefined;
    // Keep busy until the cancelled async operation has finished unwinding.
  }

  private async save(change: (saved: string) => string): Promise<void> {
    await this.writer.update(change, async (next: string, previous: string) => {
      if (!this.store) throw new Error('本地存储未就绪');
      try {
        await this.store.put('indices_v1', next);
        await this.store.flush();
      } catch {
        try { await this.store.put('indices_v1', previous); }
        catch {
          this.store = undefined;
          throw new Error('本地存储无法恢复，请重新打开应用后重试');
        }
        throw new Error('本地保存失败，请重试');
      }
    });
    this.saved = this.writer.read();
    this.renderRows();
  }

  private touchList(event: TouchEvent): void {
    clearTimeout(this.releaseTimer);
    if (event.type === TouchType.Down) this.touching = true;
    else if (event.type === TouchType.Up || event.type === TouchType.Cancel) {
      // Let ArkUI deliver onMove before applying a refresh that arrived while
      // the finger was down. Keep business IDs and rendered rows fixed until then.
      this.releaseTimer = setTimeout(() => {
        this.touching = false; this.pressedKey = ''; this.renderRows();
      }, 120);
    }
  }

  private async refresh(): Promise<void> {
    if (this.busy || this.touching || !this.ready || !this.visible || !this.foreground || this.rows.length === 0) return;
    this.busy = true;
    this.refreshing = true;
    this.nextRefreshAt = 0;
    const generation = this.generation;
    const request = new PublicHttp();
    this.request = request;
    try {
      const snapshot = await loadIndices((url: string, headers: string) => request.getText(url, headers));
      if (generation !== this.generation) return;
      const status = missingIndices(this.saved, snapshot);
      await this.save((saved: string) => mergeIndexState(saved, snapshot));
      this.message = status;
    } catch (error) {
      if (generation === this.generation) this.message = `${error}`;
    } finally {
      request.cancel();
      if (this.request === request) this.request = undefined;
      this.busy = false;
      this.refreshing = false;
      if (generation === this.generation) {
        this.nextRefreshAt = Date.now() + 60000;
        this.refreshRemaining = 60;
      }
      if (generation !== this.generation && this.visible && this.foreground) this.refresh();
    }
  }

  private refreshLabel(): string {
    if (!this.ready) return '等待刷新';
    if (this.rows.length === 0) return '添加标的后自动刷新';
    if (this.refreshing) return '更新中…';
    if (this.refreshRemaining === 0) return this.touching ? '松手后刷新' : '等待刷新';
    return `${this.refreshRemaining} 秒后刷新`;
  }

  private async toggle(key: string): Promise<void> {
    if (this.busy || !this.ready) return;
    this.busy = true;
    try {
      await this.save((saved: string) => toggleIndex(saved, key));
      this.message = '';
    } catch (error) { this.message = `${error}`; }
    finally { this.busy = false; }
  }

  private async move(from: number, to: number): Promise<void> {
    if (!this.ready || from === to || !this.rows[from] || !this.rows[to]) return;
    const source = this.rows[from].key, target = this.rows[to].key;
    this.moving++;
    // Reorder the existing objects synchronously for ArkUI's placement
    // animation. Commit only after persistence, restoring on any failure.
    const rows = this.rows.slice();
    rows.splice(to, 0, rows.splice(from, 1)[0]);
    this.rows = rows;
    try { await this.save((saved: string) => moveIndexInState(saved, source, target)); }
    catch (error) { this.renderRows(); this.message = `${error}，排序未保存。`; }
    finally { this.moving--; this.renderRows(); }
  }

  @Builder
  private indexPanel() {
    Column({ space: 8 }) {
      Row({ space: 6 }) {
        Text('指数监控').fontColor($r('app.color.market_text')).fontSize(18).fontWeight(FontWeight.Bold).maxLines(1).layoutWeight(1)
        Button(this.settings ? '完成' : '添加 / 管理').height(32).padding({ left: 12, right: 12 }).backgroundColor($r('app.color.market_brand')).fontColor($r('app.color.market_on_brand')).fontSize(13).onClick(() => {
          this.settings = !this.settings;
          if (!this.settings) this.refresh();
        }).enabled(this.ready && !this.busy)
        Button(this.busy ? '处理中…' : '刷新').height(32).padding({ left: 12, right: 12 }).fontSize(13).backgroundColor($r('app.color.market_brand')).fontColor($r('app.color.market_on_brand')).onClick(() => this.refresh()).enabled(this.ready && !this.busy)
      }.width('100%').height(36)
      Row({ space: 8 }) {
        Text(this.refreshLabel()).id('index-refresh-countdown').fontSize(11).fontColor($r('app.color.market_muted')).maxLines(1)
        Text(this.settings ? '选择监控标的' : '长按拖动 · 自动保存').fontSize(11).fontColor($r('app.color.market_muted'))
          .layoutWeight(1).textAlign(TextAlign.End).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
      }.width('100%').height(20)
      if (this.message.length > 0) {
        Text(this.message).fontSize(12).fontColor($r('app.color.market_warning')).width('100%')
      }
      if (!this.ready) {
        Button('重新读取').backgroundColor($r('app.color.market_brand')).fontColor($r('app.color.market_on_brand')).onClick(() => this.initialize()).enabled(!this.busy)
      } else if (this.settings) {
        List({ space: 8 }) {
          ForEach(this.choices, (choice: IndexChoice) => {
            ListItem() {
              Column({ space: 6 }) {
                Button(`${choice.enabled ? '移除' : '添加'} · ${choice.name}`).backgroundColor($r('app.color.market_brand')).fontColor($r('app.color.market_on_brand'))
                  .onClick(() => this.toggle(choice.key)).enabled(!this.busy)
                Text(choice.description).fontSize(12).fontColor($r('app.color.market_muted'))
              }.alignItems(HorizontalAlign.Start).width('100%').padding(12)
            }
          }, (choice: IndexChoice) => `${choice.key}:${choice.enabled}`)
        }.layoutWeight(1).width('100%').id('index-list')
      } else {
        if (this.rows.length === 0) {
          Text('暂无监控标的，请点击“添加 / 管理”添加。').fontColor($r('app.color.market_text')).fontSize(14)
        }
        List({ space: 8 }) {
          ForEach(this.rows, (row: IndexRow) => {
            ListItem() {
              Column({ space: 6 }) {
                Row({ space: 8 }) {
                  Text('≡').fontColor($r('app.color.market_muted')).fontSize(22)
                  Text(row.name).fontColor($r('app.color.market_text')).fontSize(14).fontWeight(FontWeight.Medium)
                }
                Row({ space: 10 }) {
                  Text(`${row.price} ${row.unit}`).fontColor($r('app.color.market_text')).fontSize(24).fontWeight(FontWeight.Bold)
                  Text(row.change).fontSize(14)
                    .fontColor(row.tone === 'up' ? $r('app.color.market_up') : row.tone === 'down' ? $r('app.color.market_down') : $r('app.color.market_muted'))
                }
                Text(`${row.stale ? '报价偏旧 · ' : ''}${row.sourceTime}`).fontSize(11).fontColor($r('app.color.market_muted'))
                if (row.source.length > 0) {
                  Text(row.source).fontSize(11).fontColor($r('app.color.market_muted'))
                }
              }.width('100%').alignItems(HorizontalAlign.Start).padding(12)
                .backgroundColor($r('app.color.market_panel')).borderRadius(12)
            }.id(`index-card-${row.key}`).accessibilityDescription(`长按拖动排序 ${row.name}`)
              .border({ width: 2, color: this.pressedKey === row.key ? $r('app.color.market_brand') : Color.Transparent }).borderRadius(12)
              .onTouch((event: TouchEvent) => { if (event.type === TouchType.Down) this.pressedKey = row.key; })
          // Rows cross the JS boundary as plain objects. Include their visible
          // values so ForEach rebuilds a reused card after a quote update.
          }, (row: IndexRow) => JSON.stringify(row))
            .onMove((from: number, to: number) => { this.move(from, to); })
        }.layoutWeight(1).width('100%').id('index-quotes')
          .onTouch((event: TouchEvent) => this.touchList(event))
      }
    }.width('100%').height('100%')
  }

  build() {
    Column({ space: 8 }) {
      // Appearance is a shared management control, not a permanent toolbar.
      if (this.settings || this.stockSettings) {
        Row({ space: 8 }) {
          Text('外观').fontSize(14).fontColor($r('app.color.market_muted')).layoutWeight(1)
          Button('亮色').id('theme-light').fontSize(13).height(32).padding({ left: 12, right: 12 })
            .backgroundColor(this.themeMode === 'light' ? $r('app.color.market_brand') : $r('app.color.market_panel'))
            .fontColor(this.themeMode === 'light' ? $r('app.color.market_on_brand') : $r('app.color.market_text'))
            .accessibilityText(this.themeMode === 'light' ? '亮色，已选择' : '亮色')
            .enabled(this.themeReady && !this.themeSaving).onClick(() => this.changeTheme('light'))
          Button('暗色').id('theme-dark').fontSize(13).height(32).padding({ left: 12, right: 12 })
            .backgroundColor(this.themeMode === 'dark' ? $r('app.color.market_brand') : $r('app.color.market_panel'))
            .fontColor(this.themeMode === 'dark' ? $r('app.color.market_on_brand') : $r('app.color.market_text'))
            .accessibilityText(this.themeMode === 'dark' ? '暗色，已选择' : '暗色')
            .enabled(this.themeReady && !this.themeSaving).onClick(() => this.changeTheme('dark'))
        }.width('100%').id('theme-selector')
      }
      if (this.themeError.length > 0) {
        Text(this.themeError).fontSize(12).fontColor($r('app.color.market_warning')).width('100%')
      }
      if (!this.dualPane) {
        Row({ space: 8 }) {
          Button('指数').layoutWeight(1).height(32).fontSize(13)
            .backgroundColor(this.selectedPane === 'index' ? $r('app.color.market_brand') : $r('app.color.market_line'))
            .fontColor(this.selectedPane === 'index' ? $r('app.color.market_on_brand') : $r('app.color.market_text'))
            .onClick(() => { this.selectedPane = 'index'; })
          Button('个股').layoutWeight(1).height(32).fontSize(13)
            .backgroundColor(this.selectedPane === 'stock' ? $r('app.color.market_brand') : $r('app.color.market_line'))
            .fontColor(this.selectedPane === 'stock' ? $r('app.color.market_on_brand') : $r('app.color.market_text'))
            .onClick(() => { this.selectedPane = 'stock'; })
        }.width('100%').id('market-tabs')
      }
      // Keep both panes mounted while changing orientation, preserving edits,
      // scroll positions and the user's saved selections.
      Row({ space: this.dualPane ? 12 : 0 }) {
        Column() { this.indexPanel() }
          .layoutWeight(1).height('100%').id('index-pane')
          .visibility(this.dualPane || this.selectedPane === 'index' ? Visibility.Visible : Visibility.None)
        if (this.dualPane) {
          Divider().vertical(true).color($r('app.color.market_line')).width(1).height('100%')
        }
        Column() {
          StockPanel({ active: this.pageVisible && (this.dualPane || this.selectedPane === 'stock'), settings: $stockSettings })
        }.layoutWeight(1).height('100%').id('stock-pane')
          .visibility(this.dualPane || this.selectedPane === 'stock' ? Visibility.Visible : Visibility.None)
      }.layoutWeight(1).width('100%').alignItems(VerticalAlign.Top)
    }.width('100%').height('100%').padding({ top: 8, bottom: 12, left: 12, right: 12 }).backgroundColor($r('app.color.market_background'))
      .onAreaChange((_oldArea: Area, area: Area) => {
        this.dualPane = useDualPane(Number(area.width), Number(area.height));
      })
  }
}
