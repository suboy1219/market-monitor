const { test, expect } = require('@playwright/test');

for (const kind of ['index', 'stock']) {
  test(`${kind} countdown drives automatic refresh and resets after manual success or failure`, async ({ page }) => {
    const time = Date.now();
    await page.clock.install({ time: new Date(time) });
    await page.clock.pauseAt(new Date(time + 1000));
    await page.goto('/');
    await expect(page.getByTestId('index-refresh-countdown')).toHaveText('60 秒后刷新');
    if (kind === 'stock') {
      await page.getByRole('tab', { name: '个股', exact: true }).click();
      await expect(page.getByTestId('stock-refresh-countdown')).toHaveText('添加自选后自动刷新');
      await page.getByRole('button', { name: '设置', exact: true }).click();
      await page.getByRole('button', { name: 'AAPL', exact: true }).click();
      await expect(page.getByTestId('stock-price-AAPL')).not.toHaveText('—');
      await page.getByRole('button', { name: '设置', exact: true }).click();
    }
    const countdown = page.getByTestId(`${kind}-refresh-countdown`);
    const endpoint = kind === 'stock' ? '**/v1/stocks?**' : '**/v1/indices';
    const refresh = kind === 'stock' ? page.getByRole('button', { name: '刷新行情', exact: true }) : page.getByText('↻ 刷新', { exact: true });
    await expect(countdown).toHaveText('60 秒后刷新');
    await page.clock.runFor(5000);
    await expect(countdown).toHaveText('55 秒后刷新');
    await refresh.click();
    await expect(countdown).toHaveText('60 秒后刷新');
    const cachedKey = kind === 'stock' ? 'market-monitor:stocks:snapshot:v1' : 'market-monitor:snapshot:v1';
    const cached = await page.evaluate(key => localStorage.getItem(key), cachedKey);
    let requests = 0, release;
    await page.route(endpoint, async route => {
      requests++;
      await new Promise(resolve => { release = resolve; });
      await route.fulfill({ status: 503, body: '{}' });
    });
    await page.clock.runFor(59000);
    await expect(countdown).toHaveText('1 秒后刷新');
    expect(requests).toBe(0);
    await page.clock.runFor(1000);
    await expect(countdown).toHaveText('更新中…');
    await expect.poll(() => requests).toBe(1);
    await page.clock.runFor(2000);
    expect(requests).toBe(1);
    release();
    await expect(countdown).toHaveText('60 秒后刷新');
    expect(await page.evaluate(key => localStorage.getItem(key), cachedKey)).toBe(cached);
    await page.clock.runFor(3000);
    await expect(countdown).toHaveText('57 秒后刷新');
  });
}
