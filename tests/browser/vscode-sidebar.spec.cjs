const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const { fixture, settle } = require('../helpers/vscode.cjs');

async function sidebar(page, theme) {
  const now = Date.now();
  const data = [
    ['vix', 21.66, 17.4], ['cnnfg', 39.8, -7.29], ['ndx', 26915.44, -2.68],
    ['btc', 45030.98, null], ['btcfg', 9, 3], ['gold', 3820.24, 1.31],
    ['dxy', 104.95, -.09], ['oil', 82.96, -1.66], ['ust30', 5.372, -.02],
    ['hkdcny', .851, 0], ['usdtrmb', 6.6607, .04], ['usdcrmb', 6.6645, .06],
  ];
  const app = fixture({ state: new Map([
    ['app.market-monitor:stocks:preferences:v2', JSON.stringify({ schemaVersion: 2, symbols: ['AAPL', '0700.HK'], aliases: {} })],
  ]), fetch: async url => ({ ok: true, json: async () => ({ ok: true, quotes: url.includes('/v1/stocks?') ? [
    { key: 'US:AAPL', symbol: 'AAPL', name: '苹果', market: 'US', currency: 'USD', last: 200.5, changePct: 1.25, ts: now, source: 'fixture' },
    { key: 'HK:0700.HK', symbol: '0700.HK', name: '腾讯控股', market: 'HK', currency: 'HKD', last: 512.5, changePct: -1.25, ts: now, source: 'fixture' },
  ] : data.map(([key, last, changePct]) => ({ key, last, changePct, ts: key === 'btc' ? now : now - 11 * 3600000, source: '行情源测试' })) }) }) });
  await settle();
  const view = await app.openSidebar();
  await page.exposeBinding('sidebarHost', async (_, message) => view.send(message));
  view.onMessage = message => page.evaluate(data => window.dispatchEvent(new MessageEvent('message', { data })), message).catch(() => {});
  await page.addInitScript(({ theme }) => {
    window.acquireVsCodeApi = () => ({
      postMessage: message => window.sidebarHost(message),
      getState: () => JSON.parse(sessionStorage.getItem('sidebar-tab') || 'null'),
      setState: state => sessionStorage.setItem('sidebar-tab', JSON.stringify(state)),
    });
    document.addEventListener('DOMContentLoaded', () => {
      document.body.className = theme;
      document.body.style.setProperty('--vscode-sideBar-background', theme === 'vscode-dark' ? '#181c24' : '#f5f7fa');
      document.body.style.setProperty('--vscode-editor-background', theme === 'vscode-dark' ? '#212631' : '#ffffff');
      document.body.style.setProperty('--vscode-foreground', theme === 'vscode-dark' ? '#e3e8ef' : '#253145');
      document.body.style.setProperty('--vscode-descriptionForeground', theme === 'vscode-dark' ? '#98a4b7' : '#657083');
    });
  }, { theme });
  await page.route('**/vscode-sidebar', route => route.fulfill({ contentType: 'text/html', body: view.webview.html }));
  await page.route('**/extension/dist/sidebar.js', route => route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync('apps/vscode/dist/sidebar.js') }));
  await page.goto('/vscode-sidebar');
  await expect(page.locator('.quote')).toHaveCount(12);
  return { app, view };
}

for (const theme of ['vscode-light', 'vscode-dark']) {
  test(`sidebar aligns quotes, preserves units and supports narrow widths in ${theme}`, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    const { app } = await sidebar(page, theme);
    try {
      await expect(page.locator('[data-id="index:vix"] .change')).toHaveText('↗ +17.40%');
      await expect(page.locator('[data-id="index:cnnfg"] .change')).toHaveText('↘ -7.29点');
      await expect(page.locator('[data-id="index:ust30"] .price')).toHaveText('5.372%');
      await expect(page.locator('[data-id="index:ndx"] .name')).toHaveText('纳斯达克 100 期货');
      await expect(page.locator('[data-id="index:vix"] .age')).toHaveText('偏旧 · 11 小时前');
      await expect(page.locator('[data-id="index:btc"] .age')).toHaveText('刚刚更新');
      await expect(page.locator('[data-id="index:usdtrmb"] .price')).toHaveText('6.6607');
      await expect(page.locator('[data-id="index:usdcrmb"] .price')).toHaveText('6.6645');
      await expect(page.getByRole('checkbox', { name: '在状态栏显示恐慌指数 VIX', exact: true })).toBeChecked();
      const gold = page.getByRole('checkbox', { name: '在状态栏显示黄金期货', exact: true });
      await gold.check();
      await expect(gold).toBeChecked();
      await expect(gold).toBeEnabled();
      await expect.poll(() => app.bars.filter(bar => !bar.disposed).length).toBe(4);
      expect(app.panels.length).toBe(0);
      await page.reload();
      await expect(gold).toBeChecked();
      const width = page.viewportSize().width;
      const contrasts = await page.locator('.quotes').evaluate(node => {
        const context = document.createElement('canvas').getContext('2d');
        function luminance(color) {
          context.clearRect(0, 0, 1, 1); context.fillStyle = color; context.fillRect(0, 0, 1, 1);
          const rgb = Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3).map(value => {
            const channel = value / 255;
            return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
          });
          return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
        }
        const background = luminance(getComputedStyle(node).backgroundColor);
        return ['.name', '.price', '.detail', '.quote-meta'].map(selector => {
          const foreground = luminance(getComputedStyle(node.querySelector(selector)).color);
          return (Math.max(background, foreground) + .05) / (Math.min(background, foreground) + .05);
        });
      });
      for (const contrast of contrasts) expect(contrast).toBeGreaterThanOrEqual(4.5);
      await page.screenshot({ path: `output/vscode-sidebar-${theme}-${width}.png`, fullPage: true });
      for (const narrow of [280, 224]) {
        await page.setViewportSize({ width: narrow, height: 740 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        for (const row of await page.locator('.quote').all()) {
          const name = await row.locator('.identity').boundingBox();
          const numbers = await row.locator('.numbers').boundingBox();
          expect(name.x + name.width <= numbers.x + 1 || name.y + name.height <= numbers.y + 1).toBe(true);
        }
      }
      await page.setViewportSize({ width, height: 844 });
      await page.getByRole('tab', { name: /个股/ }).click();
      await expect(page.locator('.quote')).toHaveCount(2);
      await expect(page.locator('[data-id="stock:0700.HK"] .unit')).toHaveText('HKD');
      await expect(page.locator('[data-id="stock:AAPL"] .price')).toHaveText('200.50');
      const apple = page.getByRole('checkbox', { name: '在状态栏显示苹果', exact: true });
      await apple.focus(); await apple.press('Space');
      await expect(apple).toBeChecked();
      await expect(apple).toBeFocused();
      await expect.poll(() => app.bars.filter(bar => !bar.disposed).some(bar => bar.text.includes('AAPL 200.50'))).toBe(true);
      await page.reload();
      await expect(apple).toBeChecked();
      await expect(page.getByRole('tab', { name: /个股/ })).toHaveAttribute('aria-selected', 'true');
      await page.getByRole('tab', { name: /个股/ }).press('ArrowLeft');
      await expect(page.getByRole('tab', { name: /指数/ })).toBeFocused();
      await expect(page.locator('.quote')).toHaveCount(12);
      await gold.uncheck();
      await expect(gold).not.toBeChecked();
      await expect.poll(() => app.bars.filter(bar => !bar.disposed).length).toBe(4);
      await page.getByRole('button', { name: '刷新行情', exact: true }).click();
      await expect(page.locator('#cadence')).toHaveText('每 60 秒自动刷新');
      await expect(page.locator('[data-id="index:vix"] .age')).toHaveText('偏旧 · 11 小时前');
      app.setFailure(true);
      await page.getByRole('button', { name: '刷新行情', exact: true }).click();
      await expect(page.getByRole('status')).toContainText('保留已有报价和源时间');
      await expect(page.locator('[data-id="index:vix"] .price')).toHaveText('21.66');
      await page.getByRole('button', { name: '打开完整监控面板', exact: true }).click();
      await expect.poll(() => app.panels.length).toBe(1);
      expect(errors).toEqual([]);
    } finally { app.dispose(); }
  });
}
