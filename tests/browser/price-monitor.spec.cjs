const { test, expect } = require('@playwright/test');
const esbuild = require('esbuild');
const path = require('node:path');
const { options } = require('../../scripts/build-browser.cjs');

// Exercise the actual Android form inside the shared cards. Only the OS bridge
// is simulated; real system notification delivery needs device validation.
let bundle;
test.beforeAll(async () => {
  const result = await esbuild.build({ ...options, write: false, sourcemap: false, logLevel: 'silent', alias: {}, plugins: [{
    name: 'android-alert-bridge', setup(build) {
      build.onResolve({ filter: /(?:^|\/)PriceMonitor$/ }, () => ({ path: path.resolve('apps/android/src/PriceMonitor.native.tsx') }));
      build.onResolve({ filter: /^react-native$/ }, () => ({ path: 'native-stub', namespace: 'test' }));
      build.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ loader: 'js', resolveDir: process.cwd(), contents: `
        export * from 'react-native-web';
        const rules = () => JSON.parse(localStorage.getItem('test:alerts') || '{}');
        export const NativeModules = { MarketHome: {
          getPriceAlerts: async () => JSON.stringify({ rules: rules(), allowed: localStorage.getItem('test:allowed') === 'yes' }),
          setPriceAlert: async (id, name, side, value) => {
            if (localStorage.getItem('test:fail')) throw new Error('提醒保存失败');
            const all = rules(); all[id] ||= {};
            if (value === null) delete all[id][side]; else all[id][side] = { threshold: value };
            localStorage.setItem('test:alerts', JSON.stringify(all));
          },
          evaluatePriceAlerts: async () => {},
          openPriceAlertNotifications: async () => localStorage.setItem('test:settings', 'opened'),
        } };
        export const Platform = { OS: 'web', Version: 36, select: values => values.web ?? values.default };
        export const PermissionsAndroid = {};
      ` }));
    },
  }] });
  bundle = result.outputFiles[0].text;
});
async function open(page) {
  await page.route('**/app.js', route => route.fulfill({ contentType: 'text/javascript', body: bundle }));
  await page.route('**/v1/indices', route => route.fulfill({ json: { ok: true, quotes: [{ key: 'btc', last: 45202, ts: Date.now(), source: 'fixture' }] } }));
  await page.route('**/v1/stocks?**', route => route.fulfill({ json: { ok: true, quotes: [{ key: 'HK:0700.HK', symbol: '0700.HK', name: '腾讯', market: 'HK', currency: 'HKD', last: 300, ts: Date.now(), source: 'fixture' }] } }));
  await page.addInitScript(() => {
    if (!localStorage.getItem('market-monitor:preferences:v1')) localStorage.setItem('market-monitor:preferences:v1', JSON.stringify({ themeMode: 'dark', watchlist: [{ key: 'btc' }] }));
    if (!localStorage.getItem('market-monitor:stocks:preferences:v2')) localStorage.setItem('market-monitor:stocks:preferences:v2', JSON.stringify({ schemaVersion: 2, symbols: ['0700.HK'], aliases: {} }));
  });
  await page.goto('/');
  await expect(page.getByTestId('index-price-btc')).toHaveText('45,202.00');
}
test('compact conditions persist by direction and open a modal with notification settings', async ({ page }) => {
  await open(page);
  const card = page.getByTestId('index-card-btc');
  await expect(card.getByRole('textbox')).toHaveCount(0);
  await card.getByRole('button', { name: '设置比特币价格监控' }).click();
  const modal = page.getByTestId('price-monitor-modal'), input = modal.getByRole('textbox');
  await input.fill('46000');
  await page.screenshot({ path: `output/price-monitor-dialog-${test.info().project.name}.png`, animations: 'disabled' });
  await modal.getByRole('button', { name: '保存比特币价格监控' }).click();
  await expect(modal.getByText('提醒已保存，点此开启系统通知')).toBeVisible();
  await modal.getByText('提醒已保存，点此开启系统通知').click();
  expect(await page.evaluate(() => localStorage.getItem('test:settings'))).toBe('opened');
  await modal.getByRole('button', { name: '关闭价格监控' }).click();
  await expect(card.getByText('监控 > 46000 (+798)', { exact: true })).toBeVisible();
  await expect(modal).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('price-monitor-modal')).toHaveCount(0);
  await card.getByRole('button', { name: '编辑比特币价格监控：大于 46000' }).click();
  await expect(input).toHaveValue('46000');
  await modal.getByRole('radio', { name: '小于', exact: true }).click();
  await input.fill('44000');
  await modal.getByRole('button', { name: '保存比特币价格监控' }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('test:alerts'))['index:btc'])).toEqual({ upper: { threshold: 46000 }, lower: { threshold: 44000 } });
  await modal.getByRole('button', { name: '关闭价格监控' }).click();
  await card.getByRole('button', { name: '编辑比特币价格监控：小于 44000' }).click();
  await expect(input).toHaveValue('44000');
  await input.fill('');
  await modal.getByRole('button', { name: '保存比特币价格监控' }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('test:alerts'))['index:btc'])).toEqual({ upper: { threshold: 46000 } });
  await modal.getByRole('button', { name: '关闭价格监控' }).click();
  await expect(card.getByText('监控 > 46000 (+798)', { exact: true })).toBeVisible();
  await expect(card.getByRole('textbox')).toHaveCount(0);
  expect((await card.boundingBox()).height).toBeLessThan(160);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(modal).toHaveCount(0);
  await page.screenshot({ path: `output/price-monitor-${test.info().project.name}.png`, animations: 'disabled' });
});
test('invalid and failed saves retain modal input; HK targets use their own identity and currency', async ({ page }) => {
  await open(page);
  const card = page.getByTestId('index-card-btc');
  await card.getByRole('button', { name: '设置比特币价格监控' }).click();
  const modal = page.getByTestId('price-monitor-modal'), input = modal.getByRole('textbox');
  await input.fill('abc');
  await modal.getByRole('button', { name: '保存比特币价格监控' }).click();
  await expect(modal.getByRole('alert')).toHaveText('请输入有效价格');
  await page.evaluate(() => localStorage.setItem('test:fail', 'yes'));
  await input.fill('47000');
  await modal.getByRole('button', { name: '保存比特币价格监控' }).click();
  await expect(modal.getByRole('alert')).toHaveText('提醒保存失败');
  await expect(input).toHaveValue('47000');
  await modal.getByRole('button', { name: '取消', exact: true }).click();
  await card.getByRole('button', { name: '设置比特币价格监控' }).click();
  await expect(input).toHaveValue('');
  await modal.getByRole('button', { name: '关闭价格监控' }).click();
  await page.evaluate(() => { localStorage.removeItem('test:fail'); localStorage.setItem('test:allowed', 'yes'); });
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  const stock = page.getByTestId('stock-card-0700.HK');
  await stock.getByRole('button', { name: /设置.*价格监控/ }).click();
  await expect(modal.getByText('腾讯 · HKD')).toBeVisible();
  await modal.getByRole('radio', { name: '小于', exact: true }).click();
  await input.fill('290.125');
  await modal.getByRole('button', { name: /保存.*价格监控/ }).click();
  await expect(modal).toHaveCount(0);
  await expect(stock.getByText('监控 < 290.125 (-9.875)', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('test:alerts')))).toEqual({ 'stock:0700.HK': { lower: { threshold: 290.125 } } });
  await stock.getByRole('button', { name: /编辑.*价格监控/ }).click();
  await input.fill('999');
  await page.getByRole('button', { name: '取消价格监控编辑', exact: true }).click({ position: { x: 5, y: 5 } });
  await stock.getByRole('button', { name: /编辑.*价格监控/ }).click();
  await expect(input).toHaveValue('290.125');
  await input.fill('');
  await modal.getByRole('button', { name: /保存.*价格监控/ }).click();
  await expect(modal).toHaveCount(0);
  await expect(stock.getByRole('button', { name: /设置.*价格监控/ })).toBeVisible();
});

test('monitor distance follows refreshed source quotes and retains the last value on failure', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('test:alerts', JSON.stringify({ 'index:btc': { upper: { threshold: 46000 } } }));
    localStorage.setItem('test:allowed', 'yes');
  });
  await open(page);
  const card = page.getByTestId('index-card-btc');
  await expect(card.getByText('监控 > 46000 (+798)', { exact: true })).toBeVisible();
  await page.route('**/v1/indices', route => route.fulfill({ json: { ok: true, quotes: [{ key: 'btc', last: 46000.5, ts: Date.now(), source: 'fixture' }] } }));
  await page.getByText('↻ 刷新', { exact: true }).click();
  await expect(page.getByTestId('index-price-btc')).toHaveText('46,000.50');
  await expect(card.getByText('监控 > 46000 (-0.5)', { exact: true })).toBeVisible();
  await page.route('**/v1/indices', route => route.fulfill({ status: 503, json: { ok: false } }));
  await page.getByText('↻ 刷新', { exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('已有报价保留原时间');
  await expect(card.getByText('监控 > 46000 (-0.5)', { exact: true })).toBeVisible();
});
