import * as vscode from 'vscode';
import { buildManagedIndexRows, buildStockRows, IndexSnapshot, mergeQuotes, mergeStockQuotes, normalizeIndexWatchlist, normalizeStockAliases, normalizeStockWatchlist, parseSnapshot, parseStockSnapshot, StockSnapshot, validateDisplayName } from '@market-monitor/core';
import { AlertRules, evaluateAlert, parseAlertPrice, validateAlertId } from './alerts';
import { loadHistory, loadIndices, loadStocks, MarketSource, sourceId } from './market';
import { dashboardHtml } from './webview';
import { sidebarHtml, SidebarState } from './sidebar';
import { checkForUpdate, isProjectLink } from '../../android/src/releases';
import { version } from '../package.json';

const PREFS = 'market-monitor:preferences:v1', STOCKS = 'market-monitor:stocks:preferences:v2';
const CACHE = 'market-monitor:snapshot:v1', STOCK_CACHE = 'market-monitor:stocks:snapshot:v1';
const STATUS_BAR = 'market-monitor:status-bar:v1';
const validKey = (key: unknown): key is string => typeof key === 'string' && (key === PREFS || key === STOCKS || key === CACHE || key === STOCK_CACHE || key === 'market-monitor:stocks:watchlist:v1' || key === 'market-monitor:stocks:aliases:v1' || key === 'market-monitor:history:keys:v1' || key.startsWith('market-monitor:history:v1:')) && key.length < 1000;

export function activate(context: vscode.ExtensionContext) {
  const monitor = new MarketMonitor(context);
  context.subscriptions.push(monitor);
  monitor.start();
}

class MarketMonitor implements vscode.WebviewViewProvider {
  private sidebar?: vscode.WebviewView;
  private panel?: vscode.WebviewPanel;
  private bars: vscode.StatusBarItem[] = [];
  private source: MarketSource;
  private epoch = 0;
  private disposed = false;
  private timer?: ReturnType<typeof setTimeout>;
  private controllers = new Set<AbortController>();
  private pending = new Map<string, Promise<any>>();
  private requests = new Map<number, AbortController>();
  private rules: AlertRules;
  private error = '';
  private statusBarError = '';
  private writes: Promise<unknown> = Promise.resolve();
  constructor(private context: vscode.ExtensionContext) {
    this.source = this.readSource();
    this.rules = context.globalState.get<AlertRules>('priceAlerts', {});
  }
  start() {
    this.context.subscriptions.push(
      vscode.window.registerWebviewViewProvider('marketMonitor.overview', this, { webviewOptions: { retainContextWhenHidden: true } }),
      vscode.commands.registerCommand('marketMonitor.open', () => this.open()),
      vscode.commands.registerCommand('marketMonitor.refresh', () => this.refresh()),
      vscode.commands.registerCommand('marketMonitor.configure', () => vscode.commands.executeCommand('workbench.action.openSettings', 'marketMonitor')),
      vscode.workspace.onDidChangeConfiguration(event => {
        if (!event.affectsConfiguration('marketMonitor')) return;
        const next = this.readSource();
        if (JSON.stringify(next) !== JSON.stringify(this.source)) {
          this.epoch++; for (const controller of this.controllers) controller.abort();
          this.pending.clear(); this.refreshing = undefined; this.source = next; this.error = '';
          const reopen = Boolean(this.panel); this.panel?.dispose(); if (reopen) this.open();
          void this.refresh();
        }
        this.render(); void this.evaluate();
      }));
    this.render(); void this.refresh();
  }
  private readSource(): MarketSource {
    const config = vscode.workspace.getConfiguration('marketMonitor');
    return { mode: config.get<string>('dataSource', 'public') === 'api' ? 'api' : 'public', apiUrl: config.get('apiUrl', 'http://127.0.0.1:8787') };
  }
  private get(key: string): string | null {
    const current = this.context.globalState.get<string>(`app.${key}`);
    if (current !== undefined) return current;
    // Migrate the previous tree-only extension's selections and aliases once.
    if (key === PREFS) {
      let list = normalizeIndexWatchlist(this.context.globalState.get('indices.watchlist'));
      const enabled = this.context.globalState.get<string[]>('enabled');
      if (Array.isArray(enabled)) list = list.filter(item => enabled.includes(item.key));
      return JSON.stringify({ watchlist: list, themeMode: 'system' });
    }
    if (key === STOCKS) {
      const symbols = normalizeStockWatchlist(this.context.globalState.get('stocks.watchlist'));
      return JSON.stringify({ schemaVersion: 2, symbols, aliases: normalizeStockAliases(this.context.globalState.get('stocks.aliases'), symbols) });
    }
    if (key === CACHE || key === STOCK_CACHE) {
      const old = this.context.globalState.get<{ url: string; snapshot: unknown }>(key === CACHE ? 'snapshot' : 'stocks.snapshot');
      if (old?.url === sourceId(this.source)) return JSON.stringify(old);
    }
    return null;
  }
  private indexList() { return normalizeIndexWatchlist(JSON.parse(this.get(PREFS) || '{}').watchlist); }
  private stockPrefs() {
    const saved = JSON.parse(this.get(STOCKS) || '{}');
    if (saved.schemaVersion !== 2 || !Array.isArray(saved.symbols)) throw new Error('本地股票自选格式不正确');
    const symbols = normalizeStockWatchlist(saved.symbols);
    return { symbols, aliases: normalizeStockAliases(saved.aliases, symbols) };
  }
  private indexCache(): IndexSnapshot {
    try {
      const saved = JSON.parse(this.get(CACHE) || 'null');
      if (saved?.url === sourceId(this.source)) return parseSnapshot(saved.snapshot);
    } catch { /* Keep persisted records; a new request can repair quote caches. */ }
    return parseSnapshot({ ok: true, quotes: [] });
  }
  private statusBarIds(): Set<string> {
    const indices = this.indexList().map(item => `index:${item.key}`);
    const available = new Set([...indices, ...this.stockPrefs().symbols.map(symbol => `stock:${symbol}`)]);
    const saved = this.context.globalState.get<unknown>(`app.${STATUS_BAR}`);
    if (Array.isArray(saved)) return new Set(saved.filter((id): id is string => typeof id === 'string' && available.has(id)));
    // Preserve the previous first-N setting until the user chooses individual rows.
    const count = vscode.workspace.getConfiguration('marketMonitor').get<number>('statusBarItems', 3);
    const limit = Number.isFinite(count) ? Math.max(0, Math.min(12, Math.floor(count))) : 3;
    return new Set(indices.slice(0, limit));
  }
  private setStatusBar(id: unknown, checked: unknown): Promise<void> {
    const task = this.mutations.then(async () => {
      const available = new Set([...this.indexList().map(item => `index:${item.key}`), ...this.stockPrefs().symbols.map(symbol => `stock:${symbol}`)]);
      if (typeof id !== 'string' || !available.has(id) || typeof checked !== 'boolean') throw new Error('无效的状态栏选择');
      const selected = this.statusBarIds();
      if (checked) selected.add(id); else selected.delete(id);
      await this.write(STATUS_BAR, Array.from(selected));
    });
    this.mutations = task.catch(() => {});
    return task;
  }
  private stockCache(): StockSnapshot {
    try {
      const saved = JSON.parse(this.get(STOCK_CACHE) || 'null');
      if (saved?.url === sourceId(this.source)) return parseStockSnapshot(saved.snapshot, this.stockPrefs().symbols);
    } catch { /* Never reset preferences after a failed cache read. */ }
    return parseStockSnapshot({ ok: true, quotes: [] }, []);
  }
  private write(key: string, value: string | string[] | undefined) {
    const task = this.writes.then(() => this.context.globalState.update(`app.${key}`, value));
    this.writes = task.catch(() => {});
    return task;
  }
  private mutations: Promise<unknown> = Promise.resolve();
  private set(key: string, value: string): Promise<void> {
    const task = this.mutations.then(() => this.setValue(key, value));
    this.mutations = task.catch(() => {});
    return task;
  }
  private async setValue(key: string, value: string) {
    if (value.length > 2_000_000) throw new Error('本地记录过大');
    const parsed = JSON.parse(value);
    if (key === PREFS) {
      if (!Array.isArray(parsed?.watchlist)) throw new Error('指数自选格式不正确');
      value = JSON.stringify({ watchlist: normalizeIndexWatchlist(parsed.watchlist), themeMode: ['dark', 'light'].includes(parsed.themeMode) ? parsed.themeMode : 'system' });
    } else if (key === STOCKS) {
      if (parsed?.schemaVersion !== 2 || !Array.isArray(parsed.symbols)) throw new Error('股票自选格式不正确');
      const symbols = normalizeStockWatchlist(parsed.symbols);
      value = JSON.stringify({ schemaVersion: 2, symbols, aliases: normalizeStockAliases(parsed.aliases, symbols) });
    } else if (key === CACHE || key === STOCK_CACHE) {
      // Host owns quote caches. App writes the same snapshots, which may race
      // a newer background refresh; merge by source timestamp before saving.
      if (parsed?.url !== sourceId(this.source)) return;
      if (key === CACHE) {
        const incoming = parseSnapshot(parsed.snapshot), previous = this.indexCache();
        value = JSON.stringify({ url: sourceId(this.source), snapshot: { ok: true, ...incoming,
          quotes: Object.values(mergeQuotes(incoming.demo === previous.demo ? mergeQuotes({}, previous.quotes) : {}, incoming.quotes)) } });
      } else {
        const symbols = this.stockPrefs().symbols, incoming = parseStockSnapshot(parsed.snapshot, symbols), previous = this.stockCache();
        value = JSON.stringify({ url: sourceId(this.source), snapshot: { ok: true, ...incoming,
          quotes: Object.values(mergeStockQuotes(incoming.demo === previous.demo ? mergeStockQuotes({}, previous.quotes, symbols) : {}, incoming.quotes, symbols)) } });
      }
    }
    await this.write(key, value);
    if (key === PREFS || key === STOCKS) {
      const ids = new Set([...this.indexList().map(item => `index:${item.key}`), ...this.stockPrefs().symbols.map(symbol => `stock:${symbol}`)]);
      await this.withAlerts(async () => {
        const next = Object.fromEntries(Object.entries(this.rules).filter(([id]) => ids.has(id)));
        await this.context.globalState.update('priceAlerts', next); this.rules = next;
      });
    }
    this.render();
  }
  private async request<T>(key: string, work: (signal: AbortSignal) => Promise<T>, timeout = 18000): Promise<T> {
    const existing = this.pending.get(key); if (existing) return existing;
    const controller = new AbortController(), generation = this.epoch;
    this.controllers.add(controller);
    const timer = setTimeout(() => controller.abort(), timeout);
    const task = Promise.resolve().then(async () => {
      try {
        const result = await work(controller.signal);
        if (this.disposed || generation !== this.epoch || controller.signal.aborted) throw new Error('行情请求已取消');
        return result;
      } finally {
        clearTimeout(timer); this.controllers.delete(controller);
        if (this.pending.get(key) === task) this.pending.delete(key);
        if (!this.disposed && generation === this.epoch) this.scheduleRefresh();
      }
    });
    this.pending.set(key, task);
    return task;
  }
  private async indices() {
    return this.request('indices', async signal => {
      const generation = this.epoch, source = this.source;
      const result = await loadIndices(source, signal);
      if (this.disposed || generation !== this.epoch || signal.aborted) throw new Error('行情请求已取消');
      await this.set(CACHE, JSON.stringify({ url: sourceId(source), snapshot: { ok: true, ...result } }));
      await this.evaluate();
      return result;
    });
  }
  private async stocks(input: unknown) {
    if (!Array.isArray(input) || input.length > 20) throw new Error('股票自选格式不正确');
    const symbols = normalizeStockWatchlist(input);
    return this.request(`stocks:${symbols.join(',')}`, async signal => {
      const generation = this.epoch, source = this.source;
      const result = await loadStocks(source, symbols, signal);
      if (this.disposed || generation !== this.epoch || signal.aborted) throw new Error('行情请求已取消');
      await this.set(STOCK_CACHE, JSON.stringify({ url: sourceId(source), snapshot: { ok: true, ...result } }));
      await this.evaluate();
      return result;
    });
  }
  private alertWrites: Promise<unknown> = Promise.resolve();
  private withAlerts<T>(work: () => Promise<T>) {
    const task = this.alertWrites.then(work); this.alertWrites = task.catch(() => {}); return task;
  }
  private evaluate() {
    return this.withAlerts(async () => {
      if (this.disposed || !vscode.workspace.getConfiguration('marketMonitor').get('notifications', true)) return;
      const indices = this.indexCache(), stocks = this.stockCache();
      const messages: string[] = [];
      const next: AlertRules = JSON.parse(JSON.stringify(this.rules));
      for (const [id, rule] of Object.entries(next)) {
        const quote = id.startsWith('index:') ? !indices.demo && indices.quotes.find(item => id === `index:${item.key}`) : !stocks.demo && stocks.quotes.find(item => id === `stock:${item.symbol}`);
        if (quote) messages.push(...evaluateAlert(id, rule, quote));
      }
      // Persist trigger/rearm state before showing notifications, including
      // across extension-host restarts. Repeated/older source times do nothing.
      await this.context.globalState.update('priceAlerts', next); this.rules = next;
      if (!this.disposed) for (const message of messages) void vscode.window.showInformationMessage(`Market Monitor · ${message}`);
    });
  }
  private refreshing?: Promise<void>;
  private scheduleRefresh() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.refresh(); }, 60000);
  }
  private refresh(): Promise<void> {
    if (this.refreshing) return this.refreshing;
    const task = Promise.resolve().then(() => this.refreshRound()).finally(() => {
      if (this.refreshing === task) { this.refreshing = undefined; this.render(); }
    });
    this.refreshing = task; this.render(); return task;
  }
  private async refreshRound() {
    if (this.disposed) return;
    const generation = this.epoch;
    clearTimeout(this.timer);
    try {
      const results = await Promise.allSettled([this.indices(), ...(this.stockPrefs().symbols.length ? [this.stocks(this.stockPrefs().symbols)] : [])]);
      if (generation === this.epoch) this.error = results.flatMap(result => result.status === 'rejected' ? [result.reason instanceof Error ? result.reason.message : '行情更新失败'] : []).join('；');
    } catch (error) { if (generation === this.epoch) this.error = error instanceof Error ? error.message : '行情更新失败'; }
    finally {
      if (!this.disposed && generation === this.epoch) { this.render(); this.scheduleRefresh(); }
    }
  }
  resolveWebviewView(view: vscode.WebviewView) {
    this.sidebar = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'dist')] };
    const messages = view.webview.onDidReceiveMessage(async message => {
      if (this.sidebar !== view || this.disposed) return;
      switch (message?.type) {
        case 'sidebar.ready': this.render(); break;
        case 'sidebar.open': this.open(); break;
        case 'sidebar.refresh': void this.refresh(); break;
        case 'sidebar.statusBar':
          try { await this.setStatusBar(message.id, message.checked); this.statusBarError = ''; }
          catch (error) { this.statusBarError = error instanceof Error ? error.message : '状态栏选择保存失败，请重试'; }
          this.render(); break;
      }
    });
    const visibility = view.onDidChangeVisibility(() => { if (view.visible) this.render(); });
    const disposal = view.onDidDispose(() => {
      messages.dispose(); visibility.dispose(); disposal.dispose();
      if (this.sidebar === view) this.sidebar = undefined;
    });
    view.webview.html = sidebarHtml(view.webview, this.context.extensionUri);
  }
  private sidebarState(): SidebarState {
    const state: SidebarState = { indices: [], stocks: [], demo: false, error: this.error, selectionError: this.statusBarError, refreshing: Boolean(this.refreshing) };
    try {
      const snapshot = this.indexCache(), list = this.indexList(), stocks = this.stockCache(), prefs = this.stockPrefs();
      const selected = this.statusBarIds();
      const kinds = { index: '现货指数', future: '连续期货', crypto: '加密资产', fx: '汇率', score: '情绪分数', yield: '国债收益率' };
      state.demo = snapshot.demo || stocks.demo;
      state.indices = buildManagedIndexRows(mergeQuotes({}, snapshot.quotes), list.map(item => item.key), list, snapshot.everySec).map(row => ({
        id: `index:${row.key}`, statusBar: selected.has(`index:${row.key}`), name: row.name, detail: `${row.alias ? `${row.canonicalName} · ` : ''}${kinds[row.kind]}`,
        price: row.priceText, unit: row.valueUnit === '%' ? '' : row.valueUnit, change: row.changeText,
        tone: row.tone as 'up' | 'down' | 'flat', age: row.ageText, stale: row.stale, source: row.source,
        timestamp: snapshot.quotes.find(quote => quote.key === row.key)?.ts, description: row.description,
      }));
      state.stocks = buildStockRows(mergeStockQuotes({}, stocks.quotes, prefs.symbols), prefs.symbols, stocks.everySec, Date.now(), prefs.aliases).map(row => ({
        id: `stock:${row.symbol}`, statusBar: selected.has(`stock:${row.symbol}`), name: row.name, detail: `${row.symbol} · ${row.market === 'HK' ? '港股' : '美股'} · ${row.quoteSessionText}`,
        price: row.priceText, unit: row.currency, change: row.changeText, tone: row.tone as 'up' | 'down' | 'flat',
        age: row.ageText, stale: row.stale, source: row.source, timestamp: stocks.quotes.find(quote => quote.symbol === row.symbol)?.ts,
        description: `${row.canonicalName} · ${row.symbol} · ${row.currency}`,
      }));
    } catch { state.error = [state.error, '本地自选读取失败，已有记录保留'].filter(Boolean).join('；'); }
    return state;
  }
  private render() {
    if (this.disposed) return;
    if (this.sidebar?.visible) void this.sidebar.webview.postMessage({ type: 'sidebar.state', state: this.sidebarState() });
    for (const bar of this.bars) bar.dispose(); this.bars = [];
    try {
      const selected = this.statusBarIds();
      const snapshot = this.indexCache(), list = this.indexList(), stocks = this.stockCache(), prefs = this.stockPrefs();
      const rows = [
        ...buildManagedIndexRows(mergeQuotes({}, snapshot.quotes), list.map(item => item.key), list, snapshot.everySec)
          .map(row => ({ ...row, id: `index:${row.key}`, demo: snapshot.demo })),
        ...buildStockRows(mergeStockQuotes({}, stocks.quotes, prefs.symbols), prefs.symbols, stocks.everySec, Date.now(), prefs.aliases)
          .map(row => ({ ...row, id: `stock:${row.symbol}`, shortName: prefs.aliases[row.symbol] || row.symbol, demo: stocks.demo })),
      ];
      for (const row of rows.filter(row => selected.has(row.id))) {
        const bar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 20 - this.bars.length);
        bar.text = `${row.demo ? '[演示] ' : ''}${row.stale ? '$(history) ' : ''}${row.shortName} ${row.priceText} ${row.changeText}`;
        bar.tooltip = `${row.name}\n${row.source || '暂无数据'} · ${row.ageText}\n${this.error || '点击打开市场监控'}`;
        bar.command = 'marketMonitor.open';
        if (row.stale || this.error) bar.color = new vscode.ThemeColor('disabledForeground');
        else if (row.tone !== 'flat') bar.color = row.tone === 'up' ? '#f47979' : '#6ed5af';
        bar.show(); this.bars.push(bar);
      }
    } catch { /* Invalid preferences are preserved for recovery. */ }
  }
  private open() {
    if (this.panel) { this.panel.reveal(); return; }
    const panel = vscode.window.createWebviewPanel('marketMonitor.dashboard', '市场监控', vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'dist')] });
    this.panel = panel;
    panel.webview.html = dashboardHtml(panel.webview, this.context.extensionUri);
    const listener = panel.webview.onDidReceiveMessage(async message => {
      if (!message || !Number.isSafeInteger(message.id) || message.id < 1 || typeof message.method !== 'string') return;
      if (message.method === 'cancel') { this.requests.get(message.id)?.abort(); return; }
      try {
        const result = await this.handle(message.id, message.method, message.params || {});
        if (this.panel === panel) await panel.webview.postMessage({ id: message.id, result });
      } catch (error) { if (this.panel === panel) await panel.webview.postMessage({ id: message.id, error: error instanceof Error ? error.message : '操作失败，请重试' }); }
    });
    panel.onDidDispose(() => { listener.dispose(); if (this.panel === panel) this.panel = undefined; for (const controller of this.requests.values()) controller.abort(); this.requests.clear(); });
  }
  private async handle(id: number, method: string, params: any): Promise<unknown> {
    switch (method) {
      case 'bootstrap': return { source: sourceId(this.source) };
      case 'updates.check': {
        const controller = new AbortController();
        this.requests.set(id, controller); this.controllers.add(controller);
        try { return await checkForUpdate({ platform: 'vscode', version }, controller.signal); }
        finally { this.requests.delete(id); this.controllers.delete(controller); }
      }
      case 'project.open': {
        if (!isProjectLink(params.url)) throw new Error('无效的项目链接');
        if (!await vscode.env.openExternal(vscode.Uri.parse(params.url))) throw new Error('无法打开浏览器');
        return;
      }
      case 'storage.get': if (!validKey(params.key)) throw new Error('无效的本地记录'); return this.get(params.key);
      case 'storage.multiGet': {
        if (!Array.isArray(params.keys) || params.keys.length > 50 || !params.keys.every(validKey)) throw new Error('无效的本地记录');
        return params.keys.map((key: string) => [key, this.get(key)]);
      }
      case 'storage.set': if (!validKey(params.key) || typeof params.value !== 'string') throw new Error('无效的本地记录'); await this.set(params.key, params.value); return;
      case 'storage.remove': {
        if (!Array.isArray(params.keys) || params.keys.length > 50 || !params.keys.every((key: unknown) => validKey(key) && key.startsWith('market-monitor:history:v1:'))) throw new Error('只能清理历史缓存');
        for (const key of params.keys) await this.write(key, undefined); return;
      }
      case 'market.indices': return this.indices();
      case 'market.stocks': return this.stocks(params.symbols);
      case 'market.history': {
        if (this.requests.size >= 8) throw new Error('历史请求过多，请稍后重试');
        const controller = new AbortController(), generation = this.epoch;
        this.requests.set(id, controller); this.controllers.add(controller);
        const timer = setTimeout(() => controller.abort(), 42000);
        try {
          const result = await loadHistory(this.source, params.request, controller.signal, params.force === true, params.cached);
          if (this.disposed || generation !== this.epoch || controller.signal.aborted) throw new Error('历史请求已取消');
          return result;
        } finally { clearTimeout(timer); this.requests.delete(id); this.controllers.delete(controller); }
      }
      case 'alerts.get': validateAlertId(params.id); return { rule: this.rules[params.id] || {}, allowed: vscode.workspace.getConfiguration('marketMonitor').get('notifications', true) };
      case 'alerts.save': {
        validateAlertId(params.id);
        const monitored = params.id.startsWith('index:') ? this.indexList().some(item => params.id === `index:${item.key}`) : this.stockPrefs().symbols.some(symbol => params.id === `stock:${symbol}`);
        if (!monitored || !['upper', 'lower'].includes(params.side) || typeof params.text !== 'string') throw new Error('提醒条件不正确');
        const side: 'upper' | 'lower' = params.side, threshold = parseAlertPrice(params.text), name = validateDisplayName(params.name);
        await this.withAlerts(async () => {
          const rule: import('./alerts').AlertRule = { ...this.rules[params.id], name };
          if (threshold === null) delete rule[side]; else rule[side] = { threshold };
          const next: AlertRules = { ...this.rules, [params.id]: rule };
          if (!rule.upper && !rule.lower) delete next[params.id];
          await this.context.globalState.update('priceAlerts', next); this.rules = next;
        });
        await this.evaluate(); return { rule: this.rules[params.id] || {}, allowed: vscode.workspace.getConfiguration('marketMonitor').get('notifications', true) };
      }
      case 'alerts.settings': case 'settings.open': return vscode.commands.executeCommand('workbench.action.openSettings', 'marketMonitor');
      default: throw new Error('不支持的操作');
    }
  }
  dispose() {
    this.disposed = true; this.epoch++; clearTimeout(this.timer);
    this.panel?.dispose(); for (const controller of this.controllers) controller.abort();
    for (const bar of this.bars) bar.dispose(); this.pending.clear();
  }
}
