const { test, expect } = require('@playwright/test');
const { DEFAULT_INDEX_KEYS } = require('../../packages/core/dist');

test('partial index refresh identifies missing instruments and preserves their cached prices', async ({ page }) => {
  const ts = Date.now() - 600000;
  let partial = false;
  const quotes = DEFAULT_INDEX_KEYS.map((key, i) => ({ key, last: 17 + i, change: 1, changePct: 1, ts, source: 'network fixture' }));
  await page.route('**/v1/indices', route => route.fulfill({
    json: { ok: true, demo: false, everySec: 60, quotes: partial ? quotes.filter(q => q.key !== 'vix') : quotes },
  }));
  await page.goto('/');
  const vix = page.getByTestId('index-card-vix');
  await expect(vix).toContainText('17.00');
  await expect(page.getByRole('alert')).toHaveCount(0);
  partial = true;
  await page.getByText('↻ 刷新', { exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('本次未取得报价：恐慌指数 VIX');
  await expect(vix).toContainText('17.00');
  await expect(vix).toContainText('数据偏旧');
  partial = false;
  await page.getByText('↻ 刷新', { exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('daily stablecoin fallback is labeled and cannot overwrite a newer live quote', async ({ page }) => {
  const day = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const daily = { key: 'usdtrmb', last: 6.98, change: null, changePct: null,
    ts: Date.parse(`${day}T00:00:00Z`), source: `Currency API USDT/CNY · 日度参考价（非实时） · ${day} UTC` };
  let current = daily;
  await page.route('**/v1/indices', route => route.fulfill({ json: { ok: true, demo: false, everySec: 60, quotes: [current] } }));
  await page.goto('/');
  const card = page.getByTestId('index-card-usdtrmb');
  await expect(card).toContainText('6.9800');
  await expect(card).toContainText('日度参考价（非实时）');
  await expect(card).toContainText(`${day} UTC`);
  current = { ...daily, last: 6.99, ts: Date.now() - 60000, source: 'CoinGecko CNY' };
  await page.getByText('↻ 刷新', { exact: true }).click();
  await expect(card).toContainText('6.9900');
  await expect(card).not.toContainText('日度参考价');
  current = daily;
  await page.getByText('↻ 刷新', { exact: true }).click();
  await expect(card).toContainText('6.9900');
  await expect(card).not.toContainText('日度参考价');
});
