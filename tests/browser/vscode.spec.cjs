const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const { fixture, settle } = require('../helpers/vscode.cjs');

async function dashboard(page) {
  const prefs = 'market-monitor:preferences:v1', stocks = 'market-monitor:stocks:preferences:v2';
  const app = fixture({ state: new Map([
    [`app.${prefs}`, JSON.stringify({ themeMode: 'dark', watchlist: [{ key: 'vix', alias: '' }, { key: 'btc', alias: '' }] })],
    [`app.${stocks}`, JSON.stringify({ schemaVersion: 2, symbols: ['AAPL', '0700.HK'], aliases: {} })],
  ]), fetch: async url => {
    if (url.includes('/v1/history?')) {
      const query = new URL(url).searchParams;
      return { ok: true, json: async () => ({ ok: true, schemaVersion: 1, kind: query.get('kind'), id: query.get('id'), range: query.get('range'), source: 'fixture history', demo: false,
        points: ['2026-11-23', '2026-11-24', '2026-11-25'].map((date, i) => ({ date, ts: Date.parse(`${date}T12:00:00Z`), close: 20 + i, change: i ? 1 : null })) }) };
    }
    const symbols = new URL(url).searchParams.get('symbols');
    return { ok: true, json: async () => ({ ok: true, demo: false, quotes: symbols ? symbols.split(',').map(symbol => ({ key: `${symbol.endsWith('.HK') ? 'HK' : 'US'}:${symbol}`, symbol, name: symbol === '0700.HK' ? '腾讯控股' : 'Apple', market: symbol.endsWith('.HK') ? 'HK' : 'US', currency: symbol.endsWith('.HK') ? 'HKD' : 'USD', last: 200, changePct: 1, ts: Date.now(), source: 'fixture' })) : [{ key: 'vix', last: 20, ts: Date.now(), changePct: 1, source: 'fixture' }, { key: 'btc', last: 45000, ts: Date.now(), changePct: -1, source: 'fixture' }] }) };
  } });
  await settle(); app.commands.get('marketMonitor.open')();
  const panel = app.panels[0];
  await page.exposeBinding('hostRpc', async (_source, message) => panel.send(message));
  await page.addInitScript(() => {
    window.acquireVsCodeApi = () => ({ postMessage(message) {
      window.hostRpc(message).then(response => { if (response) window.dispatchEvent(new MessageEvent('message', { data: response })); });
    } });
  });
  await page.route('**/vscode-dashboard', route => route.fulfill({ contentType: 'text/html', body: panel.webview.html }));
  await page.route('**/extension/dist/dashboard.js', route => route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync('apps/vscode/dist/dashboard.js') }));
  await page.goto('/vscode-dashboard');
  return app;
}

test('VS Code App panel renders real bridge quotes, history, price rules, stocks and persisted theme', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const app = await dashboard(page);
  try {
    await expect(page.getByTestId('index-price-vix')).toHaveText('20.00');
    await expect(page.getByText(/\d+ 秒后刷新/)).toBeVisible();
    await page.getByRole('button', { name: '查看 恐慌指数 VIX 走势', exact: true }).click();
    const history = page.getByTestId('history-modal');
    await expect(history.getByTestId('history-last')).toHaveText('22.00');
    await history.getByRole('tab', { name: '列表', exact: true }).click();
    await expect(history.getByTestId('history-row-2026-11-25')).toContainText('22.00');
    await history.getByRole('radio', { name: '1月', exact: true }).check();
    await expect(history.getByTestId('history-row-2026-11-25')).toBeVisible();
    await history.getByRole('button', { name: '关闭走势', exact: true }).click();
    await page.getByRole('button', { name: '设置恐慌指数 VIX价格监控', exact: true }).click();
    await page.getByRole('textbox', { name: '恐慌指数 VIX监控目标价' }).fill('21');
    await page.getByRole('button', { name: '保存恐慌指数 VIX价格监控', exact: true }).click();
    await expect(page.getByTestId('price-monitor-index:vix')).toContainText('监控 > 21 (+1)');
    expect(app.state.get('priceAlerts')['index:vix'].upper.threshold).toBe(21);
    await page.getByRole('tab', { name: '个股', exact: true }).click();
    await expect(page.getByText('200.000', { exact: true })).toBeVisible();
    await expect(page.getByText('HK · HKD', { exact: false })).toBeVisible();
    await expect(page.getByText('200.00', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '设置', exact: true }).click();
    await page.getByRole('radio', { name: '亮色', exact: true }).check();
    await expect.poll(() => JSON.parse(app.state.get('app.market-monitor:preferences:v1')).themeMode).toBe('light');
    await page.reload();
    await page.getByRole('button', { name: '设置', exact: true }).click();
    await expect(page.getByRole('radio', { name: '亮色', exact: true })).toBeChecked();
    await expect(page.getByTestId('price-monitor-index:vix')).toContainText('监控 > 21 (+1)');
    expect(errors).toEqual([]);
    await page.screenshot({ path: `output/vscode-panel-${test.info().project.name}.png`, fullPage: true });
  } finally { app.dispose(); }
});
