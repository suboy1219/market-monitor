import * as vscode from 'vscode';
import { addStock, buildStockRows, fetchStockSnapshot, mergeStockQuotes, normalizeStockAliases, normalizeStockWatchlist, parseStockSnapshot, saveStockTarget, STOCK_RECOMMENDATIONS, StockAliases, StockQuoteMap, validateDisplayName } from '@market-monitor/core';

export function registerStockMonitor(context: vscode.ExtensionContext) {
  const changed = new vscode.EventEmitter<void>();
  let symbols = normalizeStockWatchlist(context.globalState.get('stocks.watchlist'));
  let aliases: StockAliases = normalizeStockAliases(context.globalState.get('stocks.aliases'), symbols);
  let quotes: StockQuoteMap = {}, demo = false, error = '', everySec = 60, generation = 0, disposed = false;
  let controller: AbortController | undefined;
  let url = vscode.workspace.getConfiguration('marketMonitor').get<string>('apiUrl', 'http://127.0.0.1:8787');
  const cached = context.globalState.get<{ url: string; snapshot: unknown }>('stocks.snapshot');
  try {
    if (cached?.url === url) {
      const snapshot = parseStockSnapshot(cached.snapshot, symbols);
      quotes = mergeStockQuotes({}, snapshot.quotes, symbols); demo = snapshot.demo; everySec = snapshot.everySec;
    }
  } catch { /* Fresh requests replace corrupt caches. */ }
  const tree: vscode.TreeDataProvider<vscode.TreeItem> = {
    onDidChangeTreeData: changed.event,
    getTreeItem: item => item,
    getChildren: () => {
      const items: vscode.TreeItem[] = [];
      if (demo && symbols.length) items.push(new vscode.TreeItem('演示数据 · 非真实行情'));
      if (error) { const item = new vscode.TreeItem(error); item.iconPath = new vscode.ThemeIcon('warning'); items.push(item); }
      for (const row of buildStockRows(quotes, symbols, everySec, Date.now(), aliases)) {
        const item = new vscode.TreeItem(`${row.symbol}  ${row.priceText} ${row.currency}  ${row.changeText}`);
        item.id = row.symbol; item.contextValue = 'stockTarget';
        item.description = `${row.name} · ${row.stale && row.source ? '偏旧 · ' : ''}${row.ageText}`;
        item.tooltip = `${row.name}\n${row.canonicalName}\n${row.market} · ${row.currency} · 常规交易时段\n${row.source || '暂无数据'}\n${row.ageText}`;
        item.iconPath = new vscode.ThemeIcon(row.stale ? 'history' : row.tone === 'up' ? 'arrow-up' : row.tone === 'down' ? 'arrow-down' : 'dash');
        item.command = { command: 'marketMonitor.stocks.refresh', title: '刷新股票' }; items.push(item);
      }
      if (!symbols.length) { const item = new vscode.TreeItem('添加股票自选'); item.command = { command: 'marketMonitor.stocks.add', title: '添加股票' }; items.push(item); }
      return items;
    },
  };
  async function refresh() {
    if (disposed || controller || !symbols.length) return;
    const request = new AbortController(), seq = generation, watchlist = [...symbols]; controller = request;
    const timer = setTimeout(() => request.abort(), 15000);
    try {
      const snapshot = await fetchStockSnapshot(url, watchlist, async target => {
        const response = await fetch(target, { signal: request.signal });
        if (!response.ok) throw new Error(`个股行情 HTTP ${response.status}`);
        return response.json();
      });
      if (disposed || seq !== generation) return;
      quotes = mergeStockQuotes(snapshot.demo !== demo ? {} : quotes, snapshot.quotes, watchlist);
      demo = snapshot.demo; everySec = snapshot.everySec; error = snapshot.errors.join('；');
      await context.globalState.update('stocks.snapshot', { url, snapshot: { ok: true, ...snapshot, quotes: Object.values(quotes) } });
    } catch (e) { if (!disposed && seq === generation) error = e instanceof Error ? e.message : '个股更新失败'; }
    finally { clearTimeout(timer); if (controller === request) controller = undefined; if (!disposed) changed.fire(); }
  }
  async function updateWatchlist(next: string[]) {
    generation++; controller?.abort(); controller = undefined;
    symbols = next; quotes = mergeStockQuotes(quotes, [], symbols); error = '';
    aliases = normalizeStockAliases(aliases, symbols);
    await context.globalState.update('stocks.watchlist', symbols); await context.globalState.update('stocks.aliases', aliases); changed.fire(); void refresh();
  }
  context.subscriptions.push(changed, vscode.window.registerTreeDataProvider('marketMonitor.stocks', tree));
  context.subscriptions.push(vscode.commands.registerCommand('marketMonitor.stocks.refresh', refresh));
  context.subscriptions.push(vscode.commands.registerCommand('marketMonitor.stocks.add', async () => {
    const preset = await vscode.window.showQuickPick([
      { label: '手动输入股票代码…', symbol: '', description: '美股或港股，如 AAPL、0700.HK' },
      ...STOCK_RECOMMENDATIONS.filter(item => !symbols.includes(item.symbol)).map(item => ({ label: `${item.name} · ${item.symbol}`, symbol: item.symbol, description: `${item.market} · ${item.currency}` })),
    ], { title: '添加股票：美股七姐妹或手动输入', matchOnDescription: true });
    if (!preset) return;
    const input = preset.symbol || await vscode.window.showInputBox({ title: '添加股票自选', prompt: '输入股票代码，如 AAPL、BRK.B、0700.HK',
      validateInput: value => { try { addStock(symbols, value); return null; } catch (e) { return e instanceof Error ? e.message : '代码不正确'; } } });
    if (input === undefined) return;
    try { await updateWatchlist(addStock(symbols, input)); }
    catch (e) { error = e instanceof Error ? e.message : '添加失败'; changed.fire(); }
  }));
  context.subscriptions.push(vscode.commands.registerCommand('marketMonitor.stocks.edit', async (item?: vscode.TreeItem) => {
    const selected = item?.id && symbols.includes(item.id) ? item.id : (await vscode.window.showQuickPick(symbols.map(symbol => ({ label: symbol, symbol })), { title: '选择要编辑的股票' }))?.symbol;
    if (!selected) return;
    const input = await vscode.window.showInputBox({ title: '编辑股票代码', value: selected,
      validateInput: value => { try { saveStockTarget(symbols, aliases, selected, value, aliases[selected] || ''); return null; } catch (e) { return e instanceof Error ? e.message : '代码不正确'; } } });
    if (input === undefined) return;
    const alias = await vscode.window.showInputBox({ title: '个股显示名称', prompt: '可选，留空使用行情名称', value: aliases[selected] || '',
      validateInput: value => { try { validateDisplayName(value); return null; } catch (e) { return e instanceof Error ? e.message : '名称不正确'; } } });
    if (alias === undefined) return;
    try { const next = saveStockTarget(symbols, aliases, selected, input, alias); aliases = next.aliases; await updateWatchlist(next.symbols); }
    catch (e) { error = e instanceof Error ? e.message : '编辑失败'; changed.fire(); }
  }));
  context.subscriptions.push(vscode.commands.registerCommand('marketMonitor.stocks.remove', async (item?: vscode.TreeItem) => {
    if (item?.id && symbols.includes(item.id)) { await updateWatchlist(symbols.filter(symbol => symbol !== item.id)); return; }
    const selected = await vscode.window.showQuickPick(symbols.map(symbol => ({ label: symbol, symbol })), { canPickMany: true, title: '选择要移除的股票' });
    if (selected) await updateWatchlist(symbols.filter(symbol => !selected.some(item => item.symbol === symbol)));
  }));
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => {
    if (!event.affectsConfiguration('marketMonitor.apiUrl')) return;
    const next = vscode.workspace.getConfiguration('marketMonitor').get<string>('apiUrl', 'http://127.0.0.1:8787');
    if (next !== url) { generation++; controller?.abort(); controller = undefined; url = next; quotes = {}; demo = false; error = ''; changed.fire(); void refresh(); }
  }));
  const poll = setInterval(() => { changed.fire(); void refresh(); }, 60000);
  context.subscriptions.push({ dispose() { disposed = true; generation++; controller?.abort(); clearInterval(poll); } });
  void refresh();
}
