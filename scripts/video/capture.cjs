// Capture only this project's isolated, explicitly labeled local demo UI.
const { chromium, expect } = require('@playwright/test');
const { createBrowserPreview } = require('../preview-browser.cjs');
const fs = require('node:fs/promises');
const path = require('node:path');

(async () => {
  process.env.MARKET_PROVIDER = 'demo';
  const output = path.resolve(__dirname, '../../video/work');
  await fs.mkdir(output, { recursive: true });
  const app = createBrowserPreview();
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const context = await browser.newContext({ viewport: { width: 430, height: 590 }, deviceScaleFactor: 2, colorScheme: 'dark', locale: 'zh-CN' });
    const page = await context.newPage();
    await page.route('https://api.github.com/**', route => route.abort());
    await page.addInitScript(() => {
      if (!localStorage.getItem('market-monitor:preferences:v1')) localStorage.setItem('market-monitor:preferences:v1', JSON.stringify({ themeMode: 'dark', watchlist: [{ key: 'vix' }, { key: 'ndx' }, { key: 'ust30' }, { key: 'gold' }] }));
      if (!localStorage.getItem('market-monitor:stocks:preferences:v2')) localStorage.setItem('market-monitor:stocks:preferences:v2', JSON.stringify({ schemaVersion: 2, symbols: ['AAPL', 'NVDA', '0700.HK'], aliases: {} }));
    });
    await page.goto(`http://127.0.0.1:${app.server.address().port}`);
    await expect(page.getByTestId('index-price-vix')).not.toHaveText('—');
    await expect(page.getByTestId('index-card-ust30')).toContainText('%');
    await expect(page.getByTestId('index-card-ndx')).toContainText('期货');
    await expect(page.getByText('演示模式 · 当前数值不是实际行情', { exact: true })).toBeVisible();
    const shot = async name => page.screenshot({ path: path.join(output, `${name}.png`), animations: 'disabled' });
    await shot('indices');
    await page.getByRole('button', { name: '查看 恐慌指数 VIX 走势', exact: true }).click();
    await expect(page.getByTestId('history-chart')).toBeVisible();
    await expect(page.getByTestId('history-last')).not.toHaveText('—');
    await shot('history');
    await page.getByRole('tab', { name: '列表', exact: true }).click();
    await shot('history-list');
    await page.getByRole('button', { name: '关闭走势', exact: true }).click();
    await page.getByRole('tab', { name: '个股', exact: true }).click();
    await expect(page.getByTestId('stock-card-0700.HK')).toContainText('HKD');
    await expect(page.getByTestId('stock-card-AAPL')).toContainText('Apple');
    await shot('stocks');
    await page.getByRole('tab', { name: '指数', exact: true }).click();
    await page.getByRole('button', { name: '设置', exact: true }).click();
    await page.getByRole('radio', { name: '亮色', exact: true }).check();
    await page.getByRole('button', { name: '设置', exact: true }).click();
    await shot('light');
    await page.getByRole('button', { name: '设置', exact: true }).click();
    await shot('settings');
    console.log(`Captured 6 actual browser-demo views in ${output}`);
  } finally {
    if (browser) await browser.close();
    app.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
