const { test, expect } = require('@playwright/test');

async function openHistory(page, name = '恐慌指数 VIX') {
  await page.goto('/');
  await page.getByRole('button', { name: `查看 ${name} 走势`, exact: true }).click();
  return page.getByTestId('history-modal');
}

async function mockChartHistory(page, { single = false } = {}) {
  await page.route('**/v1/history?**', async route => {
    const range = new URL(route.request().url()).searchParams.get('range');
    const dates = single ? ['2026-11-24'] : range === '1mo' ? ['2026-11-23', '2026-11-24'] : ['2026-11-18', '2026-11-19', '2026-11-20', '2026-11-23', '2026-11-24'];
    await route.fulfill({ json: { ok: true, schemaVersion: 1, kind: 'index', id: 'vix', range, source: 'fixture', demo: false, errors: [],
      points: dates.map((date, i) => ({ date, ts: Date.parse(`${date}T12:00:00Z`), close: 20 + i, change: i === 0 ? null : i % 2 ? 1.5 : -0.5 })) } });
  });
}

test('saved chart and list survive reload with unavailable history, without leaking into another range', async ({ page }) => {
  await mockChartHistory(page);
  let modal = await openHistory(page);
  await expect(modal.getByTestId('history-last')).toHaveText('24.00');
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).some(key => key.startsWith('market-monitor:history:v1:')))).toBe(true);
  await modal.getByRole('button', { name: '关闭走势', exact: true }).click();
  await page.route('**/v1/history?**', route => route.fulfill({ status: 503, json: { ok: false } }));
  await page.reload();
  await page.getByRole('button', { name: '查看 恐慌指数 VIX 走势', exact: true }).click();
  modal = page.getByTestId('history-modal');
  await expect(modal.getByRole('alert')).toContainText('已保留上次记录和原始日期');
  await expect(modal.getByTestId('history-last')).toHaveText('24.00');
  await expect(modal.getByText('截至 2026-11-24 · 5 条记录')).toBeVisible();
  await modal.getByRole('tab', { name: '列表', exact: true }).click();
  await expect(modal.getByTestId('history-row-2026-11-24')).toContainText('24.00');
  await modal.getByRole('radio', { name: '1月', exact: true }).check();
  await expect(modal.getByText('暂无可用历史记录')).toBeVisible();
  await expect(modal.getByTestId('history-list')).toHaveCount(0);
  await modal.getByRole('radio', { name: '6月', exact: true }).check();
  await expect(modal.getByTestId('history-row-2026-11-24')).toContainText('24.00');
});

test('chart arrows step through real dates and dragging tracks the nearest day, including outside the plot bounds', async ({ page }) => {
  await mockChartHistory(page);
  const modal = await openHistory(page);
  const selected = modal.getByTestId('history-selected-date');
  const previous = modal.getByRole('button', { name: '前一天', exact: true }), next = modal.getByRole('button', { name: '后一天', exact: true });
  await expect(selected).toHaveText('2026-11-24'); await expect(next).toBeDisabled();
  await previous.click(); await expect(selected).toHaveText('2026-11-23');
  await expect(modal.getByTestId('history-selected-price')).toHaveText('23.00');
  await expect(modal.getByTestId('history-selected-change')).toHaveText('当日 +1.50%');
  await previous.click(); await expect(selected).toHaveText('2026-11-20');
  const box = await modal.getByTestId('history-chart-interaction').boundingBox(), y = box.y + box.height * 0.65;
  await page.mouse.move(box.x + box.width * 0.34, y); await page.mouse.down();
  await expect(selected).toHaveText('2026-11-20');
  await page.mouse.move(box.x + box.width * 0.82, y, { steps: 8 });
  await expect(selected).toHaveText('2026-11-23');
  await page.mouse.move(box.x - 15, y, { steps: 8 });
  await expect(selected).toHaveText('2026-11-18'); await expect(previous).toBeDisabled();
  await expect(modal.getByTestId('history-selected-change')).toHaveText('当日 —');
  await page.mouse.move(box.x + box.width + 8, y, { steps: 12 }); await page.mouse.up();
  await expect(selected).toHaveText('2026-11-24'); await expect(next).toBeDisabled();
  await previous.click(); await previous.click(); await expect(selected).toHaveText('2026-11-20');
  await modal.getByRole('tab', { name: '列表', exact: true }).click();
  await modal.getByRole('tab', { name: '线型图', exact: true }).click();
  await expect(selected).toHaveText('2026-11-20');
  await page.route('**/v1/history?**refresh=1', route => route.fulfill({ status: 503, json: { ok: false } }));
  await modal.getByRole('button', { name: '刷新历史数据', exact: true }).click();
  await expect(modal.getByRole('alert')).toBeVisible(); await expect(selected).toHaveText('2026-11-20');
  await modal.getByRole('radio', { name: '1月', exact: true }).check();
  await expect(selected).toHaveText('2026-11-24');
  await expect(modal.getByTestId('history-chart-cursor')).toBeVisible();
});

test('a single history record displays its value with both daily arrows disabled', async ({ page }) => {
  await mockChartHistory(page, { single: true });
  const modal = await openHistory(page);
  await expect(modal.getByTestId('history-selected-date')).toHaveText('2026-11-24');
  await expect(modal.getByTestId('history-selected-price')).toHaveText('20.00');
  await expect(modal.getByRole('button', { name: '前一天', exact: true })).toBeDisabled();
  await expect(modal.getByRole('button', { name: '后一天', exact: true })).toBeDisabled();
  await expect(modal.getByTestId('history-chart-cursor')).toBeVisible();
});

test.describe('touch chart', () => {
  test.use({ hasTouch: true });
  test('finger dragging updates the selected day and arrow taps continue from that day', async ({ page }) => {
    await mockChartHistory(page);
    const modal = await openHistory(page);
    await expect(modal.getByTestId('history-chart-cursor')).toBeVisible();
    const box = await modal.getByTestId('history-chart-interaction').boundingBox();
    const session = await page.context().newCDPSession(page);
    const touch = async (type, x, y) => session.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    const y = box.y + box.height * 0.65;
    await touch('touchStart', box.x + box.width - 2, y);
    for (let step = 1; step <= 8; step++) await touch('touchMove', box.x + box.width * (1 - step / 10), y + step);
    await expect(modal.getByTestId('history-selected-date')).toHaveText('2026-11-19');
    await touch('touchEnd');
    await modal.getByRole('button', { name: '后一天', exact: true }).tap();
    await expect(modal.getByTestId('history-selected-date')).toHaveText('2026-11-20');
    await expect(modal.getByTestId('history-selected-change')).toHaveText('当日 -0.50%');
    await session.detach();
  });
});

test('trend icon opens chart, history list pages and all time ranges without overflowing the phone', async ({ page }) => {
  const modal = await openHistory(page);
  await expect(modal).toHaveAttribute('role', 'dialog');
  await expect(modal.getByText('演示模式 · 虚拟历史，非真实行情', { exact: true })).toBeVisible();
  await expect(modal.getByTestId('history-chart')).toBeVisible();
  await expect(modal.getByRole('radio', { name: '6月', exact: true })).toBeChecked();
  const box = await modal.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
  expect(box.y).toBeGreaterThanOrEqual(0); expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height);
  await modal.getByRole('tab', { name: '列表', exact: true }).click();
  await expect(modal.getByTestId('history-list').locator('[data-testid^="history-row-"]')).toHaveCount(10);
  const firstDate = await modal.getByTestId('history-list').locator('[data-testid^="history-row-"]').first().getAttribute('data-testid');
  await expect(modal.getByRole('button', { name: '历史上一页', exact: true })).toBeDisabled();
  await modal.getByRole('button', { name: '历史下一页', exact: true }).click();
  await expect(modal.getByText(/第 2\//)).toBeVisible();
  expect(await modal.getByTestId('history-list').locator('[data-testid^="history-row-"]').first().getAttribute('data-testid')).not.toBe(firstDate);
  for (const range of ['1月', '3月', '6月', '1年']) {
    await modal.getByRole('radio', { name: range, exact: true }).check();
    await expect(modal.getByRole('radio', { name: range, exact: true })).toBeChecked();
    await expect(modal.getByText(/第 1\//)).toBeVisible();
    await expect(modal.getByRole('button', { name: '刷新历史数据', exact: true })).toBeEnabled();
  }
  await modal.getByRole('tab', { name: '线型图', exact: true }).click();
  await expect(modal.getByTestId('history-chart')).toBeVisible();
  await modal.getByRole('button', { name: '关闭走势', exact: true }).click();
  await expect(modal).toHaveCount(0);
});

test('sentiment history displays point changes and stock history keeps its currency', async ({ page }) => {
  const modal = await openHistory(page, 'CNN 恐惧贪婪');
  await expect(modal.getByTestId('history-chart')).toBeVisible();
  await expect(modal.getByText(/点 · 6月/)).toBeVisible();
  await modal.getByRole('tab', { name: '列表', exact: true }).click();
  await expect(modal.getByText('分数', { exact: true })).toBeVisible();
  await expect(modal.getByTestId('history-list')).not.toContainText('%');
  await modal.getByRole('button', { name: '关闭走势', exact: true }).click();
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('textbox', { name: '股票代码', exact: true }).fill('0700.HK');
  await page.getByRole('button', { name: '添加股票', exact: true }).click();
  await page.getByRole('button', { name: '查看 0700.HK 走势', exact: true }).click();
  await expect(modal.getByTestId('history-chart')).toBeVisible();
  await expect(modal.getByText(/腾讯控股 · HKD/)).toBeVisible();
  await modal.getByRole('button', { name: '编辑 0700.HK', exact: true }).click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: '股票代码', exact: true })).toHaveValue('0700.HK');
});

test('up/down day totals cover the selected range, stay visible in the list and update when the range changes', async ({ page }) => {
  await page.route('**/v1/history?**', async route => {
    const url = new URL(route.request().url()), range = url.searchParams.get('range');
    const changes = range === '1mo' ? [1, -0.00001, 0, null] : Array.from({ length: 25 }, (_, i) => i % 2 ? -1 : 1);
    await route.fulfill({ json: { ok: true, schemaVersion: 1, kind: 'index', id: 'vix', range, source: 'fixture', demo: false, errors: [],
      points: changes.map((change, i) => { const date = `2026-11-${String(i + 1).padStart(2, '0')}`; return { date, ts: Date.parse(`${date}T00:00:00Z`), close: 20 + i / 10, change }; }) } });
  });
  const modal = await openHistory(page);
  await expect(modal.getByTestId('history-up-days')).toHaveText('上涨 13 天');
  await expect(modal.getByTestId('history-down-days')).toHaveText('下跌 12 天');
  await expect(modal.getByTestId('history-flat-days')).toHaveText('平盘 0 天');
  await modal.getByRole('tab', { name: '列表', exact: true }).click();
  await modal.getByRole('button', { name: '历史下一页', exact: true }).click();
  await expect(modal.getByTestId('history-up-days')).toHaveText('上涨 13 天');
  await modal.getByRole('radio', { name: '1月', exact: true }).check();
  await expect(modal.getByTestId('history-up-days')).toHaveText('上涨 1 天');
  await expect(modal.getByTestId('history-down-days')).toHaveText('下跌 1 天');
  await expect(modal.getByTestId('history-flat-days')).toHaveText('平盘 1 天');
  await expect(modal.getByTestId('history-day-counts')).toContainText('缺少涨跌 1 天');
  const counts = await modal.getByTestId('history-day-counts').boundingBox();
  const bounds = await modal.boundingBox();
  expect(counts.x + counts.width).toBeLessThanOrEqual(bounds.x + bounds.width);
  await page.route('**/v1/history?**refresh=1', route => route.fulfill({ status: 503, json: { ok: false } }));
  await modal.getByRole('button', { name: '刷新历史数据', exact: true }).click();
  await expect(modal.getByRole('alert')).toBeVisible();
  await expect(modal.getByTestId('history-up-days')).toHaveText('上涨 1 天');
  await expect(modal.getByTestId('history-down-days')).toHaveText('下跌 1 天');
});

test('history refresh failures preserve previous dates and values and allow retry', async ({ page }) => {
  const modal = await openHistory(page);
  await expect(modal.getByTestId('history-chart')).toBeVisible();
  const before = await modal.getByTestId('history-last').textContent();
  const chartLabel = await modal.getByTestId('history-chart').getAttribute('aria-label');
  let fail = true;
  await page.route('**/v1/history?**refresh=1', route => fail ? route.fulfill({ status: 503, json: { ok: false } }) : route.continue());
  await modal.getByRole('button', { name: '刷新历史数据', exact: true }).click();
  await expect(modal.getByRole('alert')).toContainText('已保留上次记录和原始日期');
  await expect(modal.getByTestId('history-last')).toHaveText(before);
  await expect(modal.getByTestId('history-chart')).toHaveAttribute('aria-label', chartLabel);
  fail = false;
  await modal.getByRole('button', { name: '重试历史数据', exact: true }).click();
  await expect(modal.getByRole('alert')).toHaveCount(0);
});

test('switching instruments cancels pending history and never displays the previous target', async ({ page }) => {
  await page.route('**/v1/history?kind=index&id=vix&**', async route => {
    await new Promise(resolve => setTimeout(resolve, 600));
    await route.fulfill({ status: 503, json: { ok: false } }).catch(() => {});
  });
  const modal = await openHistory(page);
  await modal.getByRole('button', { name: '关闭走势', exact: true }).click();
  await page.getByRole('button', { name: '查看 黄金期货 走势', exact: true }).click();
  await expect(modal.getByTestId('history-chart')).toBeVisible();
  await expect(modal.getByText('黄金期货 走势', { exact: true })).toBeVisible();
  await expect(modal.getByRole('alert')).toHaveCount(0);
  await expect(modal.getByText('恐慌指数 VIX 走势', { exact: true })).toHaveCount(0);
});
