import { preferences } from '@kit.ArkData';
import {
  SavedMarketState, StockChoice, StockRow, addStockToState, loadStocks, mergeStockState, missingStocks,
  moveStockInState, removeStockFromState, restoreStockState, stockChoicesJson, stockLimit, stockRowsJson
} from '../generated/market';
import { PublicHttp } from '../market/PublicHttp';

@Component
export struct StockPanel {
  @Prop @Watch('activityChanged') active: boolean = true;
  @StorageLink('marketForeground') @Watch('activityChanged') private foreground: boolean = true;
  @State private rows: StockRow[] = [];
  @State private choices: StockChoice[] = [];
  @State private busy: boolean = false;
  @State private refreshing: boolean = false;
  @State private refreshRemaining: number = 60;
  private nextRefreshAt: number = 0;
  private sessionMinute: number = -1;
  @State private ready: boolean = false;
  @Link settings: boolean;
  @State private input: string = '';
  @State private message: string = '正在读取个股自选…';
  private saved: string = '';
  private store: preferences.Preferences | undefined = undefined;
  private request: PublicHttp | undefined = undefined;
  private timer: number = -1;
  private mounted: boolean = false;
  private generation: number = 0;
  private touching: boolean = false;
  private moving: number = 0;
  private releaseTimer: number = -1;
  private writer: SavedMarketState = new SavedMarketState('');
  @State private pressedKey: string = '';

  aboutToAppear(): void { this.mounted = true; this.initialize(); }
  aboutToDisappear(): void { this.mounted = false; this.stop(); }

  private async initialize(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const context = this.getUIContext().getHostContext();
      if (!context) throw new Error('应用上下文尚未就绪');
      const store = await preferences.getPreferences(context, { name: 'market_monitor_stocks' });
      const cached = await store.get('stocks_v1', '');
      if (!this.mounted) return;
      if (typeof cached !== 'string') throw new Error('本地个股记录格式不正确');
      this.saved = restoreStockState(cached);
      this.writer = new SavedMarketState(this.saved);
      this.store = store;
      this.renderRows();
      this.ready = true;
      this.message = '';
    } catch {
      this.message = '本地个股读取失败，原有记录已保留。请重试。';
    } finally { this.busy = false; }
    this.start();
  }

  private renderRows(): void {
    if (this.touching || this.moving > 0) return;
    this.rows = JSON.parse(stockRowsJson(this.saved)) as StockRow[];
    this.choices = JSON.parse(stockChoicesJson(this.saved)) as StockChoice[];
  }

  private activityChanged(): void {
    if (this.active && this.foreground) this.start();
    else this.stop();
  }

  private start(): void {
    if (!this.mounted || !this.active || !this.foreground || !this.ready || this.timer !== -1) return;
    this.renderRows();
    this.refresh();
    this.timer = setInterval(() => {
      const minute = Math.floor(Date.now() / 60000);
      if (minute !== this.sessionMinute) { this.sessionMinute = minute; this.renderRows(); }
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
  }

  private async save(change: (saved: string) => string): Promise<void> {
    await this.writer.update(change, async (next: string, previous: string) => {
      if (!this.store) throw new Error('本地存储未就绪');
      try {
        await this.store.put('stocks_v1', next);
        await this.store.flush();
      } catch {
        try { await this.store.put('stocks_v1', previous); }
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
      this.releaseTimer = setTimeout(() => {
        this.touching = false; this.pressedKey = ''; this.renderRows();
      }, 120);
    }
  }

  private async refresh(): Promise<void> {
    if (this.busy || this.touching || !this.ready || !this.mounted || !this.active || !this.foreground || !this.rows.length) return;
    this.busy = true;
    this.refreshing = true;
    this.nextRefreshAt = 0;
    const generation = this.generation;
    const request = new PublicHttp();
    this.request = request;
    try {
      const snapshot = await loadStocks(this.saved, (url: string, headers: string) => request.getText(url, headers));
      if (generation !== this.generation) return;
      const status = missingStocks(this.saved, snapshot);
      await this.save((saved: string) => mergeStockState(saved, snapshot));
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
      if (generation !== this.generation) this.refresh();
    }
  }

  private refreshLabel(): string {
    if (!this.ready) return '等待刷新';
    if (this.rows.length === 0) return '添加自选后自动刷新';
    if (this.refreshing) return '更新中…';
    if (this.refreshRemaining === 0) return this.touching ? '松手后刷新' : '等待刷新';
    return `${this.refreshRemaining} 秒后刷新`;
  }

  private async changeStock(symbol: string, remove: boolean): Promise<void> {
    if (this.busy || !this.ready) return;
    this.busy = true;
    let committed = false;
    try {
      await this.save((saved: string) => remove ? removeStockFromState(saved, symbol) : addStockToState(saved, symbol));
      this.message = '';
      if (!remove) this.input = '';
      committed = true;
    } catch (error) { this.message = `${error}`; }
    finally { this.busy = false; }
    if (committed && !remove) this.refresh();
  }

  @Builder
  private quoteCard(row: StockRow) {
    Column({ space: 6 }) {
      Row({ space: 8 }) {
        Text('≡').fontColor($r('app.color.market_muted')).fontSize(22)
        Column({ space: 3 }) {
          Text(row.name).fontColor($r('app.color.market_text')).fontSize(14).fontWeight(FontWeight.Medium)
          Text(`${row.symbol} · ${row.market} · ${row.unit}`).fontSize(11).fontColor($r('app.color.market_muted'))
          Text(row.session).fontSize(11).fontColor($r('app.color.market_brand'))
        }.alignItems(HorizontalAlign.Start).layoutWeight(1)
        if (this.settings) {
          Button('移除').backgroundColor($r('app.color.market_brand')).fontColor($r('app.color.market_on_brand')).fontSize(12).onClick(() => this.changeStock(row.symbol, true)).enabled(!this.busy)
        }
      }.width('100%')
      Row({ space: 10 }) {
        Text(`${row.price} ${row.unit}`).fontColor($r('app.color.market_text')).fontSize(24).fontWeight(FontWeight.Bold).layoutWeight(1)
        Column({ space: 3 }) {
          Text(row.change).fontSize(14)
            .fontColor(row.tone === 'up' ? $r('app.color.market_up') : row.tone === 'down' ? $r('app.color.market_down') : $r('app.color.market_muted'))
          Text(`${row.absoluteChange} ${row.unit}`).fontSize(11).fontColor($r('app.color.market_muted'))
        }.alignItems(HorizontalAlign.End)
      }.width('100%')
      Text(`${row.quoteSession} · ${row.stale ? '报价偏旧 · ' : ''}${row.sourceTime}`).fontSize(11).fontColor($r('app.color.market_muted'))
      if (row.source.length > 0) { Text(row.source).fontSize(11).fontColor($r('app.color.market_muted')) }
    }.width('100%').alignItems(HorizontalAlign.Start).padding(12).backgroundColor($r('app.color.market_panel')).borderRadius(12)
  }

  private async move(from: number, to: number): Promise<void> {
    if (!this.ready || from === to || !this.rows[from] || !this.rows[to]) return;
    const source = this.rows[from].symbol, target = this.rows[to].symbol;
    this.moving++;
    const rows = this.rows.slice();
    rows.splice(to, 0, rows.splice(from, 1)[0]);
    this.rows = rows;
    try { await this.save((saved: string) => moveStockInState(saved, source, target)); }
    catch (error) { this.renderRows(); this.message = `${error}，排序未保存。`; }
    finally { this.moving--; this.renderRows(); }
  }

  build() {
    Column({ space: 8 }) {
      Row({ space: 6 }) {
        Row({ space: 6 }) {
          Text('个股自选').fontColor($r('app.color.market_text')).fontSize(18).fontWeight(FontWeight.Bold).maxLines(1)
          Text(`${this.rows.length}/${stockLimit()}`).fontSize(11).fontColor($r('app.color.market_muted')).maxLines(1)
        }.layoutWeight(1)
        Button(this.settings ? '完成' : '添加 / 管理').height(32).padding({ left: 12, right: 12 }).backgroundColor($r('app.color.market_brand')).fontColor($r('app.color.market_on_brand')).fontSize(13).onClick(() => { this.settings = !this.settings; })
          .enabled(this.ready && !this.busy)
        Button(this.busy ? '处理中…' : '刷新').height(32).padding({ left: 12, right: 12 }).backgroundColor($r('app.color.market_brand')).fontColor($r('app.color.market_on_brand')).fontSize(13).onClick(() => this.refresh())
          .enabled(this.ready && !this.busy && this.rows.length > 0)
      }.width('100%').height(36)
      Row({ space: 8 }) {
        Text(this.refreshLabel()).id('stock-refresh-countdown').fontSize(11).fontColor($r('app.color.market_muted')).maxLines(1)
        Text(this.settings ? '美股 USD · 港股 HKD' : '长按拖动 · 自动保存').fontSize(11).fontColor($r('app.color.market_muted'))
          .layoutWeight(1).textAlign(TextAlign.End).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
      }.width('100%').height(20)
      if (this.message.length > 0) { Text(this.message).fontSize(12).fontColor($r('app.color.market_warning')).width('100%') }
      if (!this.ready) {
        Button('重新读取').backgroundColor($r('app.color.market_brand')).fontColor($r('app.color.market_on_brand')).onClick(() => this.initialize()).enabled(!this.busy)
      } else {
        List({ space: 8 }) {
          if (this.settings) {
            ListItem() {
              Column({ space: 8 }) {
                Row({ space: 8 }) {
                  TextInput({ placeholder: '股票代码，如 AAPL、0700.HK', text: this.input })
                    .fontColor($r('app.color.market_text')).placeholderColor($r('app.color.market_muted'))
                    .backgroundColor($r('app.color.market_panel')).id('stock-symbol-input').layoutWeight(1).maxLength(12).enabled(!this.busy)
                    .onChange((value: string) => { this.input = value; })
                    .onSubmit(() => this.changeStock(this.input, false))
                  Button('添加').backgroundColor($r('app.color.market_brand')).fontColor($r('app.color.market_on_brand')).onClick(() => this.changeStock(this.input, false)).enabled(!this.busy && this.input.trim().length > 0)
                }.width('100%')
                Text('美股七姐妹 · 点击添加').fontColor($r('app.color.market_text')).fontSize(14).width('100%')
                Flex({ wrap: FlexWrap.Wrap }) {
                  ForEach(this.choices, (choice: StockChoice) => {
                    Button(`${choice.enabled ? '已添加 · ' : ''}${choice.name} ${choice.symbol}`).backgroundColor($r('app.color.market_brand')).fontColor($r('app.color.market_on_brand'))
                      .fontSize(12).margin({ right: 6, bottom: 6 })
                      .onClick(() => this.changeStock(choice.symbol, false)).enabled(!this.busy && !choice.enabled)
                  }, (choice: StockChoice) => `${choice.symbol}:${choice.enabled}`)
                }.width('100%')
              }.width('100%')
            }
          }
          if (this.rows.length === 0) {
            ListItem() {
              Column({ space: 12 }) {
                Text('还没有关注的股票').fontColor($r('app.color.market_text')).fontSize(18).fontWeight(FontWeight.Medium)
                Text('添加美股或港股，报价、涨跌和源时间会显示在这里。').fontSize(14).fontColor($r('app.color.market_muted'))
                if (!this.settings) { Button('添加个股').backgroundColor($r('app.color.market_brand')).fontColor($r('app.color.market_on_brand')).onClick(() => { this.settings = true; }) }
              }.width('100%').padding(24).backgroundColor($r('app.color.market_panel')).borderRadius(12)
            }
          }
          ForEach(this.rows, (row: StockRow) => {
            ListItem() { this.quoteCard(row) }.id(`stock-card-${row.symbol}`).accessibilityDescription(`长按拖动排序 ${row.symbol}`)
              .border({ width: 2, color: this.pressedKey === row.symbol ? $r('app.color.market_brand') : Color.Transparent }).borderRadius(12)
              .onTouch((event: TouchEvent) => { if (event.type === TouchType.Down) this.pressedKey = row.symbol; })
          }, (row: StockRow) => `${JSON.stringify(row)}:${this.settings}`)
            .onMove((from: number, to: number) => { this.move(from, to); })
        }.layoutWeight(1).width('100%').id('stock-list')
          .onTouch((event: TouchEvent) => this.touchList(event))
      }
    }.width('100%').height('100%')
  }
}
