const { test, expect } = require('@playwright/test');
const PREFS = 'market-monitor:stocks:preferences:v2';

test('a corrupt stock quote cache cannot erase the saved watchlist or aliases', async ({ page }) => {
  await page.addInitScript(() => {
    const key = 'market-monitor:stocks:watchlist:v1';
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, JSON.stringify(['AAPL']));
    localStorage.setItem('market-monitor:stocks:aliases:v1', JSON.stringify({ AAPL: '苹果观察' }));
    localStorage.setItem('market-monitor:stocks:snapshot:v1', '{broken');
  });
  await page.route('**/v1/stocks?**', route => route.fulfill({ status: 503, body: '{}' }));
  await page.goto('/');
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  await expect(page.getByTestId('stock-card-AAPL')).toContainText('苹果观察');
  await page.reload();
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  await expect(page.getByTestId('stock-card-AAPL')).toContainText('苹果观察');
});

test('index quote and original source time survive reload when the service is unavailable', async ({ page }) => {
  const ts = Date.now() - 600000;
  let offline = false;
  await page.route('**/v1/indices', route => route.fulfill(offline ? { status: 503, body: '{}' } : {
    json: { ok: true, demo: false, quotes: [{ key: 'vix', last: 18.25, changePct: 1, ts, source: 'cache fixture' }] },
  }));
  await page.goto('/');
  await expect(page.getByTestId('index-card-vix')).toContainText('18.25');
  const key = 'market-monitor:snapshot:v1';
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null')?.snapshot.quotes[0]?.ts, key)).toBe(ts);
  offline = true;
  await page.reload();
  await expect(page.getByTestId('index-card-vix')).toContainText('18.25');
  await expect(page.getByRole('alert')).toContainText('503');
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).snapshot.quotes[0].ts, key)).toBe(ts);
});

test('US and HK watchlist, aliases, quote currency and source times survive a restart without quotes', async ({ page }) => {
  const ts = Date.now() - 600000;
  let offline = false;
  await page.route('**/v1/stocks?**', route => {
    if (offline) return route.fulfill({ status: 503, body: '{}' });
    const symbols = new URL(route.request().url()).searchParams.get('symbols').split(',');
    return route.fulfill({ json: { ok: true, demo: false, quotes: symbols.map(symbol => ({
      symbol, key: `${symbol.endsWith('.HK') ? 'HK' : 'US'}:${symbol}`, market: symbol.endsWith('.HK') ? 'HK' : 'US',
      currency: symbol.endsWith('.HK') ? 'HKD' : 'USD', name: symbol, last: symbol === 'AAPL' ? 201.25 : 420.125,
      change: 1, changePct: 0.5, ts, source: 'cache fixture',
    })) } });
  });
  await page.goto('/');
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('textbox', { name: '股票代码', exact: true }).fill('aapl');
  await page.getByRole('textbox', { name: '个股显示名称', exact: true }).fill('苹果观察');
  await page.getByRole('button', { name: '添加股票', exact: true }).click();
  await expect(page.getByTestId('stock-card-AAPL')).toContainText('201.25');
  await page.getByRole('textbox', { name: '股票代码', exact: true }).fill('700');
  await page.getByRole('button', { name: '添加股票', exact: true }).click();
  const cache = 'market-monitor:stocks:snapshot:v1';
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null')?.snapshot.quotes.length, cache)).toBe(2);
  offline = true;
  await page.reload();
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  const aapl = page.getByTestId('stock-card-AAPL'), hk = page.getByTestId('stock-card-0700.HK');
  await expect(aapl).toContainText('苹果观察'); await expect(aapl).toContainText('201.25'); await expect(aapl).toContainText('US · USD');
  await expect(hk).toContainText('420.125'); await expect(hk).toContainText('HK · HKD');
  await expect(page.getByRole('alert')).toContainText('503');
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), cache);
  expect(saved.snapshot.quotes.every(q => q.ts === ts)).toBe(true);
  expect((await page.evaluate(key => JSON.parse(localStorage.getItem(key)), PREFS)).symbols).toEqual(['AAPL', '0700.HK']);
});

test('a failed preference write does not show an unsaved addition or replace the existing watchlist', async ({ page }) => {
  await page.addInitScript(key => {
    localStorage.setItem('market-monitor:stocks:watchlist:v1', JSON.stringify(['AAPL']));
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(name, value) {
      if (name === key) throw new Error('storage unavailable');
      return original.call(this, name, value);
    };
  }, PREFS);
  await page.goto('/');
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  await expect(page.getByTestId('stock-card-AAPL')).toBeVisible();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('textbox', { name: '股票代码', exact: true }).fill('MSFT');
  await page.getByRole('button', { name: '添加股票', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('自选保存失败，本次更改未生效');
  await expect(page.getByTestId('stock-card-MSFT')).toHaveCount(0);
  await expect(page.getByTestId('stock-card-AAPL')).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), PREFS)).toBeNull();
});
