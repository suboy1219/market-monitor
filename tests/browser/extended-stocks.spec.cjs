const { test, expect } = require('@playwright/test');

test('premarket price and its session survive reload and a failed refresh', async ({ page }) => {
  const ts = Date.now() - 60000;
  let offline = false;
  await page.addInitScript(() => {
    const key = 'market-monitor:stocks:preferences:v2';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ schemaVersion: 2, symbols: ['TSLA'], aliases: {} }));
  });
  await page.route('**/v1/stocks?**', route => route.fulfill(offline ? { status: 503, body: '{}' } : { json: {
    ok: true, demo: false, quotes: [{ symbol: 'TSLA', key: 'US:TSLA', name: '特斯拉', market: 'US', currency: 'USD',
      last: 376.8334, change: -33.8166, changePct: -8.235, ts, quoteSession: 'pre', source: 'Sina TSLA · 盘前' }],
  } }));
  await page.goto('/');
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  const card = page.getByTestId('stock-card-TSLA');
  await expect(card).toContainText('376.83'); await expect(card).toContainText('盘前报价');
  const key = 'market-monitor:stocks:snapshot:v1';
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null')?.snapshot.quotes[0]?.quoteSession, key)).toBe('pre');
  offline = true;
  await page.reload();
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  await expect(card).toContainText('376.83'); await expect(card).toContainText('盘前报价');
  await expect(page.getByRole('alert')).toContainText('503');
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).snapshot.quotes[0].ts, key)).toBe(ts);
});
