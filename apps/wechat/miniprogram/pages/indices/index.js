const core = require('../../shared/index.js');
const PREFS = 'market-monitor:preferences:v1';
const CACHE = 'market-monitor:snapshot:v1';

Page({
  data: { rows: [], selected: 0, everySec: 60, loading: false, error: '', demo: false, onlySelected: false, settings: false, draft: '', url: '' },
  onLoad() {
    this.quotes = {}; this.generation = 0; this.visible = false; this.busy = false;
    this.enabled = core.normalizeEnabled(null);
    try {
      const prefs = wx.getStorageSync(PREFS);
      this.enabled = core.normalizeEnabled(prefs && prefs.enabled);
      const url = core.validateApiUrl((prefs && prefs.url) || 'http://127.0.0.1:8787');
      this.setData({ url, draft: url });
      const saved = wx.getStorageSync(CACHE);
      if (saved) {
        const snapshot = core.parseSnapshot(saved);
        this.quotes = core.mergeQuotes({}, snapshot.quotes);
        this.setData({ everySec: snapshot.everySec, demo: snapshot.demo });
      }
    } catch (_) { this.setData({ url: 'http://127.0.0.1:8787', draft: 'http://127.0.0.1:8787', error: '本地记录未能恢复' }); }
    this.renderRows();
  },
  onShow() { this.visible = true; this.refresh(); this.startTimer(); },
  onHide() { this.stop(); },
  onUnload() { this.stop(); },
  onPullDownRefresh() { this.refresh().finally(() => wx.stopPullDownRefresh()); },
  startTimer() {
    clearInterval(this.timer);
    this.timer = setInterval(() => { this.renderRows(); this.refresh(); }, this.data.everySec * 1000);
  },
  stop() {
    this.visible = false; this.generation++;
    clearInterval(this.timer);
    if (this.requestTask) this.requestTask.abort();
  },
  renderRows() {
    const rows = core.buildRows(this.quotes, this.enabled, this.data.everySec);
    this.setData({ rows: rows.filter(row => !this.data.onlySelected || row.enabled), selected: this.enabled.length });
  },
  async refresh() {
    if (this.busy || !this.visible) return;
    this.busy = true;
    const generation = this.generation;
    this.setData({ loading: true });
    try {
      const snapshot = await core.fetchIndexSnapshot(this.data.url, url => new Promise((resolve, reject) => {
        this.requestTask = wx.request({ url, timeout: 15000,
          success: response => response.statusCode === 200 ? resolve(response.data) : reject(new Error(`行情服务 HTTP ${response.statusCode}`)),
          fail: () => reject(new Error('连接失败，请检查服务地址、网络和 request 合法域名')),
        });
      }));
      if (generation !== this.generation || !this.visible) return;
      this.quotes = core.mergeQuotes(snapshot.demo !== this.data.demo ? {} : this.quotes, snapshot.quotes);
      const changedInterval = snapshot.everySec !== this.data.everySec;
      this.setData({ everySec: snapshot.everySec, demo: snapshot.demo, error: '' });
      wx.setStorageSync(CACHE, { ok: true, ...snapshot, quotes: Object.values(this.quotes) });
      this.renderRows();
      if (changedInterval) this.startTimer();
    } catch (error) { if (generation === this.generation && this.visible) this.setData({ error: error.message || '行情更新失败' }); }
    finally { this.busy = false; this.requestTask = null; this.setData({ loading: false }); }
  },
  toggleIndex(event) {
    const key = event.currentTarget.dataset.key;
    this.enabled = core.normalizeEnabled(this.enabled.includes(key) ? this.enabled.filter(x => x !== key) : [...this.enabled, key]);
    this.savePrefs(); this.renderRows();
  },
  toggleFilter() { this.setData({ onlySelected: !this.data.onlySelected }); this.renderRows(); },
  toggleSettings() { this.setData({ settings: !this.data.settings }); },
  openStocks() { wx.navigateTo({ url: '/pages/stocks/index' }); },
  inputUrl(event) { this.setData({ draft: event.detail.value }); },
  savePrefs() {
    try { wx.setStorageSync(PREFS, { url: this.data.url, enabled: this.enabled }); }
    catch (_) { this.setData({ error: '设置保存失败' }); }
  },
  saveUrl() {
    try {
      const url = core.validateApiUrl(this.data.draft);
      this.generation++;
      if (this.requestTask) this.requestTask.abort();
      this.quotes = {};
      wx.removeStorageSync(CACHE);
      this.setData({ url, draft: url, settings: false, demo: false, error: '' });
      this.savePrefs(); this.renderRows();
      setTimeout(() => this.refresh(), 0);
    } catch (error) { this.setData({ error: error.message }); }
  },
});
