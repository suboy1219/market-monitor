import type { SidebarRow, SidebarState } from '../src/sidebar';

declare function acquireVsCodeApi(): {
  postMessage(message: unknown): void;
  getState(): { tab?: string } | undefined;
  setState(state: { tab: string }): void;
};

const api = acquireVsCodeApi();
const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const tabs = [element<HTMLButtonElement>('indices-tab'), element<HTMLButtonElement>('stocks-tab')];
let active: 'indices' | 'stocks' = api.getState()?.tab === 'stocks' ? 'stocks' : 'indices';
let state: SidebarState | undefined;
let lastRows = '';

function span(className: string, text: string) {
  const node = document.createElement('span');
  node.className = className;
  node.textContent = text;
  return node;
}

function quote(row: SidebarRow) {
  const container = document.createElement('div');
  container.className = 'quote';
  container.dataset.id = row.id;
  const choice = document.createElement('label');
  choice.className = 'status-choice';
  choice.title = '在 VS Code 状态栏显示';
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = row.statusBar;
  checkbox.dataset.id = row.id;
  checkbox.setAttribute('aria-label', `在状态栏显示${row.name}`);
  checkbox.addEventListener('change', () => {
    api.postMessage({ type: 'sidebar.statusBar', id: row.id, checked: checkbox.checked });
  });
  choice.append(checkbox);
  const button = document.createElement('button');
  button.className = 'quote-body';
  button.dataset.id = row.id;
  button.setAttribute('aria-label', `${row.name} ${row.price} ${row.unit} ${row.change}，${row.stale && row.source ? '偏旧，' : ''}${row.age}，打开完整监控面板`);
  button.title = [row.description, row.source || '暂无数据', row.timestamp ? `源时间：${new Date(row.timestamp).toLocaleString('zh-CN', { hour12: false })}` : '暂无源时间'].join('\n');
  const main = span('quote-main', '');
  const identity = span('identity', '');
  identity.append(span('name', row.name), span('detail', row.detail));
  const numbers = span('numbers', '');
  const price = span('price-line', '');
  price.append(span('price', row.price));
  if (row.unit) price.append(span('unit', row.unit));
  numbers.append(price, span(`change ${row.tone}`, `${row.tone === 'up' ? '↗ ' : row.tone === 'down' ? '↘ ' : ''}${row.change}`));
  main.append(identity, numbers);
  const meta = span(`quote-meta${row.stale && row.source ? ' stale' : ''}`, '');
  const dot = span('dot', '');
  dot.setAttribute('aria-hidden', 'true');
  meta.append(dot, span('source', row.source || '等待报价'), span('age', `${row.stale && row.source ? '偏旧 · ' : ''}${row.age}`));
  button.append(main, meta);
  button.addEventListener('click', () => api.postMessage({ type: 'sidebar.open' }));
  container.append(choice, button);
  return container;
}

function render() {
  tabs.forEach((tab, index) => {
    const selected = (index === 0 ? 'indices' : 'stocks') === active;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  });
  element('quotes-panel').setAttribute('aria-labelledby', `${active}-tab`);
  if (!state) return;
  const rows = state[active];
  element('indices-count').textContent = String(state.indices.length);
  element('stocks-count').textContent = String(state.stocks.length);
  element('summary').textContent = `${rows.length} 个标的`;
  element('cadence').textContent = state.refreshing ? '正在刷新行情…' : '每 60 秒自动刷新';
  const refresh = element<HTMLButtonElement>('refresh');
  refresh.disabled = state.refreshing;
  refresh.setAttribute('aria-busy', String(state.refreshing));
  const notice = element('notice');
  notice.hidden = !state.error && !state.demo && !state.selectionError;
  notice.textContent = [state.demo ? '演示数据 · 非真实行情' : '', state.error ? `更新失败，保留已有报价和源时间。${state.error}` : '', state.selectionError ? `状态栏选择保存失败：${state.selectionError}` : ''].filter(Boolean).join(' ');
  const signature = JSON.stringify([active, rows]);
  if (signature === lastRows) {
    element('quotes').querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach(input => {
      const row = rows.find(row => row.id === input.dataset.id);
      input.checked = row?.statusBar === true;
    });
    return;
  }
  lastRows = signature;
  const focusElement = document.activeElement;
  const focused = focusElement instanceof HTMLButtonElement || focusElement instanceof HTMLInputElement ? focusElement.dataset.id : undefined;
  const focusSelector = focusElement instanceof HTMLInputElement ? 'input' : 'button';
  const container = element('quotes');
  container.replaceChildren(...rows.map(quote));
  if (!rows.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    const title = document.createElement('strong');
    title.textContent = active === 'stocks' ? '还没有关注的个股' : '还没有关注的指数';
    empty.append(title, document.createTextNode('打开完整面板，添加你的第一个标的。'));
    container.append(empty);
  }
  if (focused) Array.from(container.querySelectorAll<HTMLElement>(focusSelector)).find(node => node.dataset.id === focused)?.focus({ preventScroll: true });
}

function select(tab: 'indices' | 'stocks') {
  active = tab;
  api.setState({ tab });
  render();
}

tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => select(index === 0 ? 'indices' : 'stocks'));
  tab.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - index;
    select(next === 0 ? 'indices' : 'stocks');
    tabs[next].focus();
  });
});
element('open').addEventListener('click', () => api.postMessage({ type: 'sidebar.open' }));
element('refresh').addEventListener('click', () => api.postMessage({ type: 'sidebar.refresh' }));
window.addEventListener('message', (event: MessageEvent<{ type: string; state: SidebarState }>) => {
  if (event.data?.type !== 'sidebar.state') return;
  state = event.data.state;
  render();
});
render();
api.postMessage({ type: 'sidebar.ready' });
