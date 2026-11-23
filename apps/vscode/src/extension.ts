import * as vscode from 'vscode';
import { buildManagedIndexRows, fetchIndexSnapshot, INDEX_CATALOG, mergeQuotes, normalizeEnabled, normalizeIndexWatchlist, parseSnapshot, QuoteMap, saveIndexTarget, validateApiUrl, validateDisplayName } from '@market-monitor/core';
import { registerStockMonitor } from './stocks';

type Row = ReturnType<typeof buildManagedIndexRows>[number];
class IndexTree implements vscode.TreeDataProvider<vscode.TreeItem> {
  private changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  rows: Row[] = [];
  demo = false;
  error = '';
  update() { this.changed.fire(); }
  getTreeItem(item: vscode.TreeItem) { return item; }
  getChildren(): vscode.TreeItem[] {
    const items: vscode.TreeItem[] = [];
    if (this.demo) items.push(new vscode.TreeItem('演示数据 · 非真实行情'));
    if (this.error) { const item = new vscode.TreeItem(this.error); item.iconPath = new vscode.ThemeIcon('warning'); items.push(item); }
    for (const row of this.rows.filter(r => r.enabled)) {
      const item = new vscode.TreeItem(`${row.shortName}  ${row.priceText}  ${row.changeText}`);
      item.id = row.key; item.contextValue = 'indexTarget';
      item.description = `${row.stale && row.source ? '偏旧 · ' : ''}${row.ageText}`;
      item.tooltip = `${row.name}\n${row.canonicalName}\n${row.description}\n${row.source}\n${row.ageText}`;
      item.iconPath = new vscode.ThemeIcon(row.stale ? 'history' : row.tone === 'up' ? 'arrow-up' : row.tone === 'down' ? 'arrow-down' : 'dash');
      item.command = { command: 'marketMonitor.refresh', title: '刷新' };
      items.push(item);
    }
    if (!this.rows.some(r => r.enabled)) {
      const title = this.rows.length ? '选择关注指数' : '添加指数标的';
      const item = new vscode.TreeItem(title);
      item.command = { command: this.rows.length ? 'marketMonitor.select' : 'marketMonitor.indices.add', title }; items.push(item);
    }
    return items;
  }
  dispose() { this.changed.dispose(); }
}

export function activate(context: vscode.ExtensionContext) {
  registerStockMonitor(context);
  const tree = new IndexTree();
  let watchlist = normalizeIndexWatchlist(context.globalState.get('indices.watchlist'));
  let enabled = normalizeEnabled(context.globalState.get('enabled')).filter(key => watchlist.some(item => item.key === key));
  let quotes: QuoteMap = {}, everySec = 60, nextPoll = 0, busy = false, generation = 0, disposed = false;
  let controller: AbortController | undefined;
  let bars: vscode.StatusBarItem[] = [];
  let activeUrl = vscode.workspace.getConfiguration('marketMonitor').get<string>('apiUrl', 'http://127.0.0.1:8787');
  try {
    const cached = context.globalState.get<{ url: string; snapshot: unknown }>('snapshot');
    if (cached?.url === activeUrl) {
      const snapshot = parseSnapshot(cached.snapshot);
      quotes = mergeQuotes({}, snapshot.quotes); everySec = snapshot.everySec; tree.demo = snapshot.demo;
    }
  } catch { /* A corrupt cache does not prevent fresh requests. */ }
  function render() {
    tree.rows = buildManagedIndexRows(quotes, enabled, watchlist, everySec); tree.update();
    for (const item of bars) item.dispose();
    bars = [];
    const configured = vscode.workspace.getConfiguration('marketMonitor').get<number>('statusBarItems', 3);
    const limit = Number.isFinite(configured) ? Math.max(0, Math.min(12, Math.floor(configured))) : 3;
    for (const row of tree.rows.filter(r => r.enabled).slice(0, limit)) {
      const bar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 20 - bars.length);
      bar.text = `${tree.demo ? '[演示] ' : ''}${row.stale ? '$(history) ' : ''}${row.shortName} ${row.priceText} ${row.changeText}`;
      bar.tooltip = `${row.name}\n${row.source || '暂无数据'} · ${row.ageText}\n${tree.error || '点击刷新指数'}`;
      bar.command = 'marketMonitor.refresh';
      if (row.stale || tree.error) bar.color = new vscode.ThemeColor('disabledForeground');
      else if (row.tone !== 'flat') bar.color = row.tone === 'up' ? '#f47979' : '#6ed5af';
      bar.show(); bars.push(bar);
    }
  }
  async function refresh() {
    if (busy || disposed) return;
    busy = true; const seq = generation;
    const request = new AbortController(); controller = request;
    const timer = setTimeout(() => request.abort(), 15000);
    try {
      const snapshot = await fetchIndexSnapshot(activeUrl, async url => {
        const response = await fetch(url, { signal: request.signal });
        if (!response.ok) throw new Error(`行情服务 HTTP ${response.status}`);
        return response.json();
      });
      if (disposed || seq !== generation) return;
      quotes = mergeQuotes(snapshot.demo !== tree.demo ? {} : quotes, snapshot.quotes);
      everySec = snapshot.everySec; tree.demo = snapshot.demo; tree.error = '';
      await context.globalState.update('snapshot', { url: activeUrl, snapshot: { ok: true, ...snapshot, quotes: Object.values(quotes) } });
    } catch (error) {
      if (!disposed && seq === generation) tree.error = error instanceof Error ? error.message : '行情更新失败';
    } finally {
      clearTimeout(timer); busy = false;
      if (!disposed) { nextPoll = Date.now() + everySec * 1000; render(); }
    }
  }
  const interval = setInterval(() => { render(); if (Date.now() >= nextPoll) void refresh(); }, 15000);
  context.subscriptions.push(tree, vscode.window.registerTreeDataProvider('marketMonitor.indices', tree));
  context.subscriptions.push(vscode.commands.registerCommand('marketMonitor.refresh', refresh));
  async function editTarget(originalKey: string | null) {
    const choices = INDEX_CATALOG.filter(def => def.key === originalKey || !watchlist.some(item => item.key === def.key));
    if (!choices.length) { tree.error = '行情目录中的标的已全部添加'; render(); return; }
    const target = await vscode.window.showQuickPick(choices.map(def => ({ label: def.name, description: def.description, key: def.key })), { title: '选择行情标的' });
    if (!target) return;
    const alias = await vscode.window.showInputBox({ title: '指数显示名称', prompt: '可选，留空使用原名称', value: watchlist.find(item => item.key === originalKey)?.alias || '',
      validateInput: input => { try { validateDisplayName(input); return null; } catch (e) { return e instanceof Error ? e.message : '名称不正确'; } } });
    if (alias === undefined) return;
    try {
      watchlist = saveIndexTarget(watchlist, originalKey, target.key, alias);
      enabled = originalKey === null ? [...enabled, target.key] : enabled.map(key => key === originalKey ? target.key : key);
      await context.globalState.update('indices.watchlist', watchlist); await context.globalState.update('enabled', enabled);
      tree.error = ''; render();
    } catch (e) { tree.error = e instanceof Error ? e.message : '标的保存失败'; render(); }
  }
  async function pickTarget(item?: vscode.TreeItem) {
    if (item?.id && watchlist.some(row => row.key === item.id)) return item.id;
    const picked = await vscode.window.showQuickPick(tree.rows.map(row => ({ label: row.name, description: row.canonicalName, key: row.key })), { title: '选择监控标的' });
    return picked?.key;
  }
  context.subscriptions.push(vscode.commands.registerCommand('marketMonitor.indices.add', () => editTarget(null)));
  context.subscriptions.push(vscode.commands.registerCommand('marketMonitor.indices.edit', async (item?: vscode.TreeItem) => { const key = await pickTarget(item); if (key) await editTarget(key); }));
  context.subscriptions.push(vscode.commands.registerCommand('marketMonitor.indices.remove', async (item?: vscode.TreeItem) => {
    const key = await pickTarget(item); if (!key) return;
    watchlist = watchlist.filter(row => row.key !== key); enabled = enabled.filter(value => value !== key);
    await context.globalState.update('indices.watchlist', watchlist); await context.globalState.update('enabled', enabled); render();
  }));
  context.subscriptions.push(vscode.commands.registerCommand('marketMonitor.select', async () => {
    const picked = await vscode.window.showQuickPick(tree.rows.map(row => ({ label: row.name, description: row.priceText, picked: enabled.includes(row.key), key: row.key })), { canPickMany: true, title: '选择关注指数' });
    if (!picked) return;
    enabled = normalizeEnabled(picked.map(row => row.key));
    await context.globalState.update('enabled', enabled); render();
  }));
  context.subscriptions.push(vscode.commands.registerCommand('marketMonitor.configure', async () => {
    const value = await vscode.window.showInputBox({ title: '行情服务地址', value: activeUrl, validateInput: input => { try { validateApiUrl(input); return null; } catch { return '请输入有效的 HTTPS 服务地址；本机开发允许 HTTP。'; } } });
    if (value) await vscode.workspace.getConfiguration('marketMonitor').update('apiUrl', validateApiUrl(value), vscode.ConfigurationTarget.Global);
  }));
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => {
    if (!event.affectsConfiguration('marketMonitor')) return;
    const newUrl = vscode.workspace.getConfiguration('marketMonitor').get<string>('apiUrl', 'http://127.0.0.1:8787');
    if (newUrl !== activeUrl) { generation++; controller?.abort(); quotes = {}; tree.demo = false; activeUrl = newUrl; nextPoll = 0; }
    render(); if (!busy) void refresh();
  }));
  context.subscriptions.push({ dispose() { disposed = true; generation++; controller?.abort(); clearInterval(interval); for (const bar of bars) bar.dispose(); } });
  render(); void refresh();
}
