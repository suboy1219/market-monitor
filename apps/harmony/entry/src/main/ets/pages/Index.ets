import { preferences } from '@kit.ArkData';
import {
  IndexChoice, IndexRow, indexChoicesJson, indexRowsJson, loadIndices,
  mergeIndexState, missingIndices, restoreIndexState, toggleIndex
} from '../generated/market';
import { PublicHttp } from '../market/PublicHttp';

@Entry
@Component
struct Index {
  @State private rows: IndexRow[] = [];
  @State private choices: IndexChoice[] = [];
  @State private busy: boolean = false;
  @State private ready: boolean = false;
  @State private settings: boolean = false;
  @State private message: string = '正在读取本地行情…';
  @StorageLink('marketForeground') @Watch('foregroundChanged') private foreground: boolean = true;
  private saved: string = '';
  private store: preferences.Preferences | undefined = undefined;
  private request: PublicHttp | undefined = undefined;
  private timer: number = -1;
  private visible: boolean = false;
  private generation: number = 0;

  aboutToAppear(): void { this.initialize(); }
  onPageShow(): void { this.visible = true; this.start(); }
  onPageHide(): void { this.visible = false; this.stop(); }
  aboutToDisappear(): void { this.visible = false; this.stop(); }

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
      this.renderRows();
      this.ready = true;
      this.message = '';
    } catch {
      this.message = '本地数据读取失败，原有记录已保留。请重试。';
    } finally { this.busy = false; }
    this.start();
  }

  private renderRows(): void {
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
      this.renderRows();
      this.refresh();
    }, 60000);
  }

  private stop(): void {
    clearInterval(this.timer);
    this.timer = -1;
    this.generation++;
    this.request?.cancel();
    this.request = undefined;
    // Keep busy until the cancelled async operation has finished unwinding.
  }

  private async save(next: string): Promise<void> {
    if (!this.store) throw new Error('本地存储未就绪');
    try {
      await this.store.put('indices_v1', next);
      await this.store.flush();
    } catch {
      // Preferences.put also mutates its memory cache. Restore it when flush
      // fails so a subsequent operation cannot accidentally commit the change.
      try {
        await this.store.put('indices_v1', this.saved);
      } catch {
        // Block later writes if even the in-memory rollback failed.
        this.store = undefined;
        throw new Error('本地存储无法恢复，请重新打开应用后重试');
      }
      throw new Error('本地保存失败，请重试');
    }
    this.saved = next;
    this.renderRows();
  }

  private async refresh(): Promise<void> {
    if (this.busy || !this.ready || !this.visible || !this.foreground || this.rows.length === 0) return;
    this.busy = true;
    const generation = this.generation;
    const request = new PublicHttp();
    this.request = request;
    try {
      const snapshot = await loadIndices((url: string, headers: string) => request.getText(url, headers));
      if (generation !== this.generation) return;
      const status = missingIndices(this.saved, snapshot);
      await this.save(mergeIndexState(this.saved, snapshot));
      this.message = status;
    } catch (error) {
      if (generation === this.generation) this.message = `${error}`;
    } finally {
      request.cancel();
      if (this.request === request) this.request = undefined;
      this.busy = false;
      if (generation !== this.generation && this.visible && this.foreground) this.refresh();
    }
  }

  private async toggle(key: string): Promise<void> {
    if (this.busy || !this.ready) return;
    this.busy = true;
    try {
      await this.save(toggleIndex(this.saved, key));
      this.message = '';
    } catch (error) { this.message = `${error}`; }
    finally { this.busy = false; }
  }

  build() {
    Column({ space: 12 }) {
      Row({ space: 12 }) {
        Text('指数监控').fontSize(22).fontWeight(FontWeight.Bold).layoutWeight(1)
        Button(this.settings ? '完成' : '设置').onClick(() => {
          this.settings = !this.settings;
          if (!this.settings) this.refresh();
        }).enabled(this.ready && !this.busy)
        Button(this.busy ? '处理中…' : '刷新').onClick(() => this.refresh()).enabled(this.ready && !this.busy)
      }.width('100%')
      if (this.message.length > 0) {
        Text(this.message).fontSize(12).fontColor('#a04c12').width('100%')
      }
      if (!this.ready) {
        Button('重新读取').onClick(() => this.initialize()).enabled(!this.busy)
      } else if (this.settings) {
        Text('选择监控标的').fontSize(16).width('100%')
        List({ space: 8 }) {
          ForEach(this.choices, (choice: IndexChoice) => {
            ListItem() {
              Column({ space: 6 }) {
                Button(`${choice.enabled ? '移除' : '添加'} · ${choice.name}`)
                  .onClick(() => this.toggle(choice.key)).enabled(!this.busy)
                Text(choice.description).fontSize(12).fontColor('#64748b')
              }.alignItems(HorizontalAlign.Start).width('100%').padding(12)
            }
          }, (choice: IndexChoice) => `${choice.key}:${choice.enabled}`)
        }.layoutWeight(1).width('100%')
      } else {
        if (this.rows.length === 0) {
          Text('暂无监控标的，请在设置中添加。').fontSize(14)
        }
        List({ space: 8 }) {
          ForEach(this.rows, (row: IndexRow) => {
            ListItem() {
              Column({ space: 6 }) {
                Text(row.name).fontSize(14).fontWeight(FontWeight.Medium)
                Row({ space: 10 }) {
                  Text(`${row.price} ${row.unit}`).fontSize(24).fontWeight(FontWeight.Bold)
                  Text(row.change).fontSize(14)
                    .fontColor(row.tone === 'up' ? '#c43c4b' : row.tone === 'down' ? '#098465' : '#64748b')
                }
                Text(`${row.stale ? '报价偏旧 · ' : ''}${row.sourceTime}`).fontSize(11).fontColor('#64748b')
                if (row.source.length > 0) {
                  Text(row.source).fontSize(11).fontColor('#64748b')
                }
              }.width('100%').alignItems(HorizontalAlign.Start).padding(12)
                .backgroundColor('#f1f5f9').borderRadius(12)
            }
          // Rows cross the JS boundary as plain objects. Include their visible
          // values so ForEach rebuilds a reused card after a quote update.
          }, (row: IndexRow) => JSON.stringify(row))
        }.layoutWeight(1).width('100%')
      }
    }.width('100%').height('100%').padding(16).backgroundColor('#ffffff')
  }
}
