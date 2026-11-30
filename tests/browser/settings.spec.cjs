const { test, expect } = require('@playwright/test');

test('both add flows live in settings and quotes always use small text after legacy preferences restore', async ({ page }) => {
  await page.addInitScript(() => {
    const key = 'market-monitor:preferences:v1';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ cardSize: 'large', themeMode: 'dark' }));
  });
  await page.goto('/');
  await expect(page.getByTestId('index-price-vix')).toHaveCSS('font-size', '20px');
  await expect(page.getByRole('button', { name: '添加指数', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '添加个股', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const settings = page.getByTestId('market-settings');
  await expect(settings.getByRole('button', { name: '添加个股', exact: true })).toBeVisible();
  await expect(page.getByRole('radio', { name: /大号|小号/ })).toHaveCount(0);
  await settings.getByRole('button', { name: '添加指数', exact: true }).click();
  await settings.getByRole('radio', { name: '恒生科技指数', exact: true }).check();
  await settings.getByRole('button', { name: '保存标的', exact: true }).click();
  await expect(page.getByTestId('index-card-hstech')).toBeVisible();
  await settings.getByRole('button', { name: '添加个股', exact: true }).click();
  await expect(page.getByRole('tab', { name: '个股', exact: true })).toHaveAttribute('aria-selected', 'true');
  await settings.getByRole('textbox', { name: '股票代码', exact: true }).fill('AAPL');
  await settings.getByRole('button', { name: '添加股票', exact: true }).click();
  await expect(page.getByTestId('stock-price-AAPL')).toHaveCSS('font-size', '20px');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(settings).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: '股票代码', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '备选标的 · 美股 / 港股', exact: true })).toHaveCount(0);
  await page.reload();
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  await expect(page.getByTestId('stock-price-AAPL')).toHaveCSS('font-size', '20px');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('market-monitor:preferences:v1')))).not.toHaveProperty('cardSize');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
