import { INDEX_CATALOG, buildManagedIndexRows, buildStockRows, normalizeIndexWatchlist, normalizeStockWatchlist, addStock, mergeQuotes, mergeStockQuotes, parseSnapshot, parseStockSnapshot, QuoteMap, StockQuoteMap } from '@market-monitor/core';
declare global { interface Window { widget: { action: (action: string, value?: unknown) => Promise<any>; quotes: (kind: string, symbols?: string[]) => Promise<any>; onState: (callback: (state: any) => void) => void; onRefresh: (callback: () => void) => void } } }
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const KEY = 'market-monitor:windows:v1';
type ThemeMode = 'dark' | 'light' | 'system';
let themeMode: ThemeMode = 'dark';
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
let indices = normalizeIndexWatchlist(undefined), symbols: string[] = [], quotes: QuoteMap = {}, stocks: StockQuoteMap = {};
let tab = 'indices', loading = false, nextRefresh = Date.now(), pinned = true;
let errors: Record<string, string> = {}, storageError = '';
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (saved) {
    themeMode = saved.themeMode === 'light' || saved.themeMode === 'system' ? saved.themeMode : 'dark';
    indices = normalizeIndexWatchlist(saved.indices); symbols = normalizeStockWatchlist(saved.symbols);
    quotes = mergeQuotes({}, parseSnapshot({ ok: true, quotes: saved.quotes || [] }).quotes);
    stocks = mergeStockQuotes({}, parseStockSnapshot({ ok: true, quotes: saved.stocks || [] }, symbols).quotes, symbols);
  }
} catch { storageError = '本地设置未能恢复，请重新选择标的。'; }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ indices, symbols, themeMode, quotes: Object.values(quotes), stocks: Object.values(stocks) })); storageError = ''; }
  catch { storageError = '本地保存失败，关闭后可能无法恢复设置。'; }
}
function element(tag: string, className: string, text = '') { const node = document.createElement(tag); node.className = className; node.textContent = text; return node; }
function applyTheme() {
  document.documentElement.dataset.theme = themeMode === 'system' ? (systemTheme.matches ? 'dark' : 'light') : themeMode;
  $<HTMLSelectElement>('theme').value = themeMode;
}
applyTheme();
systemTheme.addEventListener('change', applyTheme);
$<HTMLSelectElement>('theme').onchange = () => {
  const value = $<HTMLSelectElement>('theme').value;
  themeMode = value === 'light' || value === 'system' ? value : 'dark';
  applyTheme(); save(); renderRows();
};
function renderRows() {
  const rows = tab === 'indices' ? buildManagedIndexRows(quotes, indices.map(item => item.key), indices) : buildStockRows(stocks, symbols);
  $('list-label').textContent = `监控标的 · ${rows.length.toString().padStart(2, '0')}`;
  $('rows').replaceChildren(...rows.map(row => {
    const quote = tab === 'indices' ? quotes[row.key] : stocks[row.key];
    const card = element('article', 'quote');
    const identity = element('div', 'identity');
    identity.append(element('div', 'name', row.name));
    const timestamp = quote ? new Date(quote.ts).toLocaleString('zh-CN', { hour12: false }) : '等待行情';
    identity.append(element('div', `meta ${row.stale && quote ? 'stale' : ''}`, `${'quoteSessionText' in row ? `${row.quoteSessionText} · ` : ''}${quote ? row.ageText : '暂无数据'}${row.stale && quote ? ' · 偏旧' : ''}`));
    identity.title = `${row.name}\n${timestamp}\n${row.source}${'description' in row ? `\n${row.description}` : ''}`;
    const numbers = element('div', 'numbers'), price = element('div', 'price', row.priceText);
    const unit = 'currency' in row ? row.currency : row.valueUnit === '%' ? '' : row.valueUnit;
    price.append(element('span', 'unit', unit));
    numbers.append(price, element('div', `change ${row.tone}`, row.changeText));
    card.append(identity, numbers); return card;
  }));
  if (!rows.length) $('rows').append(element('div', 'empty', '还没有监控标的\n点击右上角设置添加。'));
  const message = [errors[tab], storageError].filter(Boolean).join(' · ');
  $('error').hidden = !message; $('error').textContent = message;
}
function tick() {
  $('countdown').textContent = loading ? '行情更新中…' : `${Math.max(0, Math.ceil((nextRefresh - Date.now()) / 1000))} 秒后刷新`;
  $('clock').textContent = new Date().toLocaleTimeString('zh-CN', { hour12: false });
}
async function refresh() {
  if (loading) return;
  loading = true; ($('refresh') as HTMLButtonElement).disabled = true; tick();
  // Independent lanes: one failed feed must not discard the other market's quotes.
  const requestedSymbols = [...symbols];
  await Promise.all([
    (async () => { try {
      const snapshot = parseSnapshot({ ok: true, ...await window.widget.quotes('indices') });
      quotes = mergeQuotes(quotes, snapshot.quotes);
      const missing = indices.filter(item => !snapshot.quotes.some(quote => quote.key === item.key));
      errors.indices = missing.length ? `${missing.length} 项未取得新报价，保留原值及源时间` : '';
    } catch { errors.indices = '指数取数失败，保留原报价及源时间；请检查网络。'; } })(),
    (async () => { if (!requestedSymbols.length) { errors.stocks = ''; return; } try {
      const snapshot = parseStockSnapshot({ ok: true, ...await window.widget.quotes('stocks', requestedSymbols) }, requestedSymbols);
      stocks = mergeStockQuotes(stocks, snapshot.quotes, symbols);
      errors.stocks = [...snapshot.errors, ...(symbols.some(symbol => !snapshot.quotes.some(quote => quote.symbol === symbol)) ? ['部分个股未取得新报价，保留原值及源时间'] : [])].join('；');
    } catch { errors.stocks = '个股取数失败，保留原报价及源时间；请检查网络。'; } })(),
  ]);
  save(); loading = false; nextRefresh = Date.now() + 60000;
  ($('refresh') as HTMLButtonElement).disabled = false; renderRows(); tick();
}
function renderSettings() {
  $('catalog').replaceChildren(...INDEX_CATALOG.map(def => {
    const label = document.createElement('label'), checkbox = document.createElement('input');
    checkbox.type = 'checkbox'; checkbox.checked = indices.some(item => item.key === def.key);
    checkbox.addEventListener('change', () => { indices = checkbox.checked ? [...indices, { key: def.key, alias: '' }] : indices.filter(item => item.key !== def.key); save(); renderRows(); });
    label.append(checkbox, document.createTextNode(def.name)); label.title = def.description; return label;
  }));
  $('stock-list').replaceChildren(...symbols.map(symbol => {
    const button = element('button', '', `${symbol} ×`); button.title = `移除 ${symbol}`;
    button.onclick = () => { symbols = symbols.filter(item => item !== symbol); stocks = mergeStockQuotes(stocks, [], symbols); save(); renderSettings(); renderRows(); }; return button;
  }));
}
function selectTab(value: string) {
  tab = value;
  for (const name of ['indices', 'stocks']) { $(`${name}-tab`).classList.toggle('active', name === tab); $(`${name}-tab`).setAttribute('aria-selected', String(name === tab)); }
  renderRows();
}
function updateState(state: any) {
  document.body.classList.toggle('collapsed', state.collapsed);
  pinned = state.pinned; $('pin').setAttribute('aria-pressed', String(pinned)); $('pin').title = pinned ? '取消置顶' : '置顶';
}
$('indices-tab').onclick = () => selectTab('indices'); $('stocks-tab').onclick = () => selectTab('stocks');
$('settings-toggle').onclick = () => { $('settings').hidden = !$('settings').hidden; };
$('refresh').onclick = () => void refresh();
async function action(name: string, value?: unknown) { try { updateState(await window.widget.action(name, value)); } catch { storageError = '窗口操作失败，请重试。'; renderRows(); } }
$('pin').onclick = () => void action('pin', !pinned); $('hide').onclick = () => void action('hide'); $('quit').onclick = () => void action('quit');
const header = document.querySelector('header')!;
let dragging = false;
header.addEventListener('pointerdown', event => {
  if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
  event.preventDefault(); dragging = true; header.setPointerCapture(event.pointerId); void action('drag-start');
});
function finishDrag() { if (dragging) { dragging = false; void action('drag-end'); } }
header.addEventListener('pointerup', finishDrag); header.addEventListener('pointercancel', finishDrag);
header.addEventListener('lostpointercapture', finishDrag); window.addEventListener('blur', finishDrag);
$('undock').onclick = () => void action('undock'); $('edge').onclick = () => void action('expand');
$('stock-form').onsubmit = event => {
  event.preventDefault();
  try { symbols = addStock(symbols, $<HTMLInputElement>('symbol').value); $<HTMLInputElement>('symbol').value = ''; $('settings-error').textContent = ''; save(); renderSettings(); selectTab('stocks'); void refresh(); }
  catch (error) { $('settings-error').textContent = error instanceof Error ? error.message : '添加失败'; }
};
window.widget.onState(updateState); window.widget.onRefresh(() => void refresh()); void action('state');
renderSettings(); renderRows(); void refresh();
setInterval(() => { tick(); if (!loading && Date.now() >= nextRefresh) void refresh(); }, 1000);
setInterval(renderRows, 15000);
