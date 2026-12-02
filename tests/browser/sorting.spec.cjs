const { test, expect } = require('@playwright/test');

const indexPrefs = 'market-monitor:preferences:v1';
const stockPrefs = 'market-monitor:stocks:preferences:v2';
async function seed(page) {
  await page.route('**/v1/indices', route => route.fulfill({ json: { ok: true, quotes: [
    { key: 'vix', last: 18.5, ts: 1730000000000, source: 'fixture' },
    { key: 'gold', last: 2000, ts: 1730000000000, source: 'fixture' },
    { key: 'dxy', last: 105, ts: 1730000000000, source: 'fixture' },
  ] } }));
  await page.route('**/v1/stocks?**', route => route.fulfill({ json: { ok: true,
    quotes: new URL(route.request().url()).searchParams.get('symbols').split(',').map(symbol => ({
      key: `${symbol.endsWith('.HK') ? 'HK' : 'US'}:${symbol}`, symbol,
      name: symbol === 'AAPL' ? 'Apple' : symbol, market: symbol.endsWith('.HK') ? 'HK' : 'US',
      currency: symbol.endsWith('.HK') ? 'HKD' : 'USD', last: 200, ts: 1730000000000, source: 'fixture',
    })),
  } }));
  await page.addInitScript(({ indexPrefs, stockPrefs }) => {
    if (!localStorage.getItem(indexPrefs)) localStorage.setItem(indexPrefs, JSON.stringify({ watchlist: [
      { key: 'vix', alias: '恐慌观察' }, { key: 'gold', alias: '' }, { key: 'dxy', alias: '' },
    ] }));
    if (!localStorage.getItem(stockPrefs)) localStorage.setItem(stockPrefs, JSON.stringify({ schemaVersion: 2, symbols: ['AAPL', '0700.HK', 'MSFT'], aliases: { AAPL: '苹果观察' } }));
  }, { indexPrefs, stockPrefs });
  await page.goto('/');
  await expect(page.getByTestId('index-price-vix')).toHaveText('18.50');
}
async function ids(page, prefix) {
  return page.getByTestId(new RegExp(`^${prefix}-card-`)).evaluateAll(nodes => nodes.map(node => node.dataset.testid.replace(/^(index|stock)-card-/, '')));
}
async function drag(page, source, target) {
  const handle = page.getByTestId(`sort-handle-${source}`);
  await handle.scrollIntoViewIfNeeded();
  const from = await handle.boundingBox(), to = await page.getByTestId(`sort-handle-${target}`).boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await page.mouse.up();
}

test('mouse drags persist index and stock order, keeping aliases and currencies', async ({ page }) => {
  await seed(page);
  const indexCacheKey = 'market-monitor:snapshot:v1';
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), indexCacheKey)).not.toBeNull();
  const indexCache = await page.evaluate(key => localStorage.getItem(key), indexCacheKey);
  await drag(page, 'vix', 'dxy');
  await expect.poll(() => ids(page, 'index')).toEqual(['gold', 'dxy', 'vix']);
  await drag(page, 'vix', 'gold');
  await expect.poll(() => ids(page, 'index')).toEqual(['vix', 'gold', 'dxy']);
  await drag(page, 'gold', 'dxy');
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)).watchlist.map(item => item.key), indexPrefs)).toEqual(['vix', 'dxy', 'gold']);
  expect(await page.evaluate(key => localStorage.getItem(key), indexCacheKey)).toBe(indexCache);
  await page.reload();
  await expect.poll(() => ids(page, 'index')).toEqual(['vix', 'dxy', 'gold']);
  await expect(page.getByTestId('index-card-vix')).toContainText('恐慌观察');
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  await expect(page.getByTestId('stock-price-AAPL')).toHaveText('200.00');
  const stockCacheKey = 'market-monitor:stocks:snapshot:v1';
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), stockCacheKey)).not.toBeNull();
  const stockCache = await page.evaluate(key => localStorage.getItem(key), stockCacheKey);
  await drag(page, 'MSFT', 'AAPL');
  await expect.poll(() => ids(page, 'stock')).toEqual(['MSFT', 'AAPL', '0700.HK']);
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)).symbols, stockPrefs)).toEqual(['MSFT', 'AAPL', '0700.HK']);
  expect(await page.evaluate(key => localStorage.getItem(key), stockCacheKey)).toBe(stockCache);
  await page.reload();
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  await expect.poll(() => ids(page, 'stock')).toEqual(['MSFT', 'AAPL', '0700.HK']);
  await expect(page.getByTestId('stock-card-AAPL')).toContainText('苹果观察');
  await expect(page.getByTestId('stock-card-0700.HK')).toContainText('HK · HKD');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('dragging at viewport edges scrolls a long list in both directions', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId(/^index-card-/)).toHaveCount(12);
  await expect(page.getByText('演示模式', { exact: false })).toBeVisible();
  const original = await ids(page, 'index');
  const scroll = page.getByTestId('market-scroll');
  let box = await page.getByTestId(`sort-handle-${original[0]}`).boundingBox();
  const x = box.x + box.width / 2;
  await page.mouse.move(x, box.y + box.height / 2); await page.mouse.down();
  await page.mouse.move(x, page.viewportSize().height - 20, { steps: 12 });
  await expect.poll(() => scroll.evaluate(node => node.scrollTop + node.clientHeight >= node.scrollHeight - 2), { timeout: 10000 }).toBe(true);
  await page.mouse.up();
  await expect.poll(() => ids(page, 'index')).toEqual([...original.slice(1), original[0]]);
  box = await page.getByTestId(`sort-handle-${original[0]}`).boundingBox();
  await page.mouse.move(x, box.y + box.height / 2); await page.mouse.down();
  await page.mouse.move(x, 20, { steps: 12 });
  await expect.poll(() => scroll.evaluate(node => node.scrollTop), { timeout: 10000 }).toBe(0);
  await page.mouse.up();
  await expect.poll(() => ids(page, 'index')).toEqual(original);
});

test('failed stock order persistence retains the old order and reports an error outside settings', async ({ page }) => {
  await seed(page);
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  await expect(page.getByTestId('stock-price-AAPL')).toHaveText('200.00');
  await page.evaluate(key => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new Error('simulated storage failure');
      return setItem.call(this, name, value);
    };
  }, stockPrefs);
  await drag(page, 'AAPL', 'MSFT');
  await expect(page.getByRole('alert')).toContainText('自选保存失败');
  expect(await ids(page, 'stock')).toEqual(['AAPL', '0700.HK', 'MSFT']);
  await page.reload();
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  await expect.poll(() => ids(page, 'stock')).toEqual(['AAPL', '0700.HK', 'MSFT']);
});

test.describe('finger sorting', () => {
  test.use({ hasTouch: true });
  test('touch drag reorders and touch cancellation leaves the saved order intact', async ({ page }) => {
    await seed(page);
    const session = await page.context().newCDPSession(page);
    const touch = async (type, x, y) => session.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y, id: 1 }] });
    const from = await page.getByTestId('sort-handle-vix').boundingBox(), to = await page.getByTestId('sort-handle-dxy').boundingBox();
    const x = from.x + from.width / 2, y = from.y + from.height / 2, endY = to.y + to.height / 2;
    await touch('touchStart', x, y);
    for (let step = 1; step <= 8; step++) await touch('touchMove', x, y + (endY - y) * step / 8);
    await touch('touchCancel');
    expect(await ids(page, 'index')).toEqual(['vix', 'gold', 'dxy']);
    await touch('touchStart', x, y);
    for (let step = 1; step <= 8; step++) await touch('touchMove', x, y + (endY - y) * step / 8);
    await touch('touchEnd');
    await expect.poll(() => ids(page, 'index')).toEqual(['gold', 'dxy', 'vix']);
    await page.reload();
    await expect.poll(() => ids(page, 'index')).toEqual(['gold', 'dxy', 'vix']);
    await session.detach();
  });
});
