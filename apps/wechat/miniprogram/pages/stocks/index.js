const core = require('../../shared/index.js');
const PREFS = 'market-monitor:stocks:watchlist:v1', CACHE = 'market-monitor:stocks:snapshot:v1';
const ALIASES = 'market-monitor:stocks:aliases:v1';
Page({
  data: { rows: [], count: 0, input: '', alias: '', editing: null, error: '', demo: false, loading: false, everySec: 60, presetsOpen: false, presetMarket: 'US', presets: [] },
  onLoad() {
    this.quotes = {}; this.symbols = []; this.aliases = {}; this.generation = 0; this.visible = false;
    try {
      const prefs = wx.getStorageSync('market-monitor:preferences:v1');
      this.url = core.validateApiUrl((prefs && prefs.url) || 'http://127.0.0.1:8787');
      this.symbols = core.normalizeStockWatchlist(wx.getStorageSync(PREFS));
      this.aliases = core.normalizeStockAliases(wx.getStorageSync(ALIASES), this.symbols);
      const saved = wx.getStorageSync(CACHE);
      if (saved && saved.url === this.url) {
        const snapshot = core.parseStockSnapshot(saved.snapshot, this.symbols);
        this.quotes = core.mergeStockQuotes({}, snapshot.quotes, this.symbols);
        this.setData({ demo: snapshot.demo, everySec: snapshot.everySec });
      }
    } catch (_) { this.setData({ error: '本地个股记录未能恢复' }); }
    this.renderRows();
  },
  onShow() { this.visible = true; this.refresh(); this.startTimer(); },
  onHide() { this.stop(); }, onUnload() { this.stop(); },
  onPullDownRefresh() { this.refresh().finally(() => wx.stopPullDownRefresh()); },
  startTimer() { clearInterval(this.timer); this.timer = setInterval(() => { this.renderRows(); this.refresh(); }, this.data.everySec * 1000); },
  stop() { this.visible = false; this.generation++; clearInterval(this.timer); if (this.request) this.request.abort(); this.request = null; },
  renderRows() {
    this.setData({ rows: core.buildStockRows(this.quotes, this.symbols, this.data.everySec, Date.now(), this.aliases), count: this.symbols.length,
      presets: core.STOCK_CATALOG.filter(item => item.market === this.data.presetMarket).map(item => ({ ...item, added: this.symbols.includes(item.symbol) })) });
  },
  togglePresets() { this.setData({ presetsOpen: !this.data.presetsOpen }); },
  selectPresetMarket(event) { this.setData({ presetMarket: event.currentTarget.dataset.market === 'HK' ? 'HK' : 'US' }); this.renderRows(); },
  inputSymbol(event) { this.setData({ input: event.detail.value }); },
  inputAlias(event) { this.setData({ alias: event.detail.value }); },
  editStock(event) {
    const symbol = event.currentTarget.dataset.symbol;
    this.setData({ editing: symbol, input: symbol, alias: this.aliases[symbol] || '', error: '' });
    wx.pageScrollTo({ scrollTop: 0, duration: 200 });
  },
  cancelEdit() { this.setData({ editing: null, input: '', alias: '', error: '' }); },
  changeWatchlist(symbols) {
    this.generation++; if (this.request) this.request.abort(); this.request = null;
    this.symbols = symbols; this.quotes = core.mergeStockQuotes(this.quotes, [], symbols);
    this.aliases = core.normalizeStockAliases(this.aliases, symbols);
    try { wx.setStorageSync(PREFS, symbols); wx.setStorageSync(ALIASES, this.aliases); this.setData({ input: '', alias: '', editing: null, error: '', loading: false }); }
    catch (_) { this.setData({ error: '自选保存失败' }); }
    this.renderRows(); this.refresh();
  },
  addStock(event) {
    try {
      const next = core.saveStockTarget(this.symbols, this.aliases, this.data.editing, (event.currentTarget && event.currentTarget.dataset.symbol) || this.data.input, this.data.alias);
      this.aliases = next.aliases; this.changeWatchlist(next.symbols);
    }
    catch (error) { this.setData({ error: error.message }); }
  },
  removeStock(event) { this.changeWatchlist(this.symbols.filter(symbol => symbol !== event.currentTarget.dataset.symbol)); },
  async refresh() {
    if (!this.visible || this.request || !this.symbols.length) return;
    const generation = this.generation, symbols = this.symbols;
    this.setData({ loading: true });
    try {
      const snapshot = await core.fetchStockSnapshot(this.url, symbols, url => new Promise((resolve, reject) => {
        this.request = wx.request({ url, timeout: 15000,
          success: response => response.statusCode === 200 ? resolve(response.data) : reject(new Error(`个股行情 HTTP ${response.statusCode}`)),
          fail: () => reject(new Error('连接失败，请检查行情服务和网络')) });
      }));
      if (generation !== this.generation || !this.visible) return;
      this.quotes = core.mergeStockQuotes(snapshot.demo !== this.data.demo ? {} : this.quotes, snapshot.quotes, symbols);
      const changedInterval = snapshot.everySec !== this.data.everySec;
      this.setData({ demo: snapshot.demo, everySec: snapshot.everySec, error: snapshot.errors.join('；') });
      wx.setStorageSync(CACHE, { url: this.url, snapshot: { ok: true, ...snapshot, quotes: Object.values(this.quotes) } });
      this.renderRows(); if (changedInterval) this.startTimer();
    } catch (error) { if (generation === this.generation && this.visible) this.setData({ error: error.message || '个股更新失败' }); }
    finally { if (generation === this.generation) { this.request = null; this.setData({ loading: false }); } }
  },
});
