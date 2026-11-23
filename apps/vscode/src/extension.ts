import * as vscode from 'vscode';
import { buildRows, fetchIndexSnapshot, mergeQuotes, normalizeEnabled, parseSnapshot, QuoteMap, validateApiUrl } from '@market-monitor/core';
import { registerStockMonitor } from './stocks';

type Row = ReturnType<typeof buildRows>[number];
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
      item.description = `${row.stale && row.source ? '偏旧 · ' : ''}${row.ageText}`;
      item.tooltip = `${row.name}\n${row.description}\n${row.source}\n${row.ageText}`;
      item.iconPath = new vscode.ThemeIcon(row.stale ? 'history' : row.tone === 'up' ? 'arrow-up' : row.tone === 'down' ? 'arrow-down' : 'dash');
      item.command = { command: 'marketMonitor.refresh', title: '刷新' };
      items.push(item);
    }
    if (!this.rows.some(r => r.enabled)) {
      const item = new vscode.TreeItem('选择关注指数');
      item.command = { command: 'marketMonitor.select', title: '选择关注指数' }; items.push(item);
    }
    return items;
  }
  dispose() { this.changed.dispose(); }
}

export function activate(context: vscode.ExtensionContext) {
  registerStockMonitor(context);
  const tree = new IndexTree();
  let enabled = normalizeEnabled(context.globalState.get('enabled'));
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
    tree.rows = buildRows(quotes, enabled, everySec); tree.update();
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
