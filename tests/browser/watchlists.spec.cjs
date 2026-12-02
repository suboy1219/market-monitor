const { test, expect } = require('@playwright/test');

async function openIndices(page) {
  await page.goto('/');
  await expect(page.getByText('演示模式', { exact: false })).toBeVisible();
  await expect(page.getByTestId(/^index-card-/)).toHaveCount(12);
  await expect(page.getByRole('tab', { name: '指数', exact: true })).toHaveAttribute('aria-selected', 'true');
}

async function openStocks(page) {
  await openIndices(page);
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  await expect(page.getByRole('tab', { name: '个股', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: '指数', exact: true })).toHaveAttribute('aria-selected', 'false');
  await expect(page.getByText('还没有关注的股票', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '设置', exact: true }).click();
}

async function editTarget(page, name) {
  await page.getByRole('button', { name: `查看 ${name} 走势`, exact: true }).click();
  await page.getByRole('button', { name: `编辑 ${name}`, exact: true }).click();
}

test('stock recommendations contain only the Magnificent Seven; manual HK additions retain their units on reload', async ({ page }) => {
  await openIndices(page);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '添加指数', exact: true }).click();
  await expect(page.getByRole('radio')).toHaveCount(9);
  await page.getByRole('radio', { name: '恒生科技指数', exact: true }).click();
  await page.getByRole('button', { name: '保存标的', exact: true }).click();
  await expect(page.getByTestId('index-card-hstech')).toContainText('5,200.00');
  await expect(page.getByTestId(/^index-card-/)).toHaveCount(13);
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  await page.getByRole('button', { name: '推荐标的 · 美股七姐妹', exact: true }).click();
  const recommendations = page.getByRole('button', { name: /^添加推荐 / });
  await expect(recommendations).toHaveCount(7);
  expect(await recommendations.allTextContents()).toEqual(expect.arrayContaining([
    expect.stringContaining('AAPL'), expect.stringContaining('MSFT'), expect.stringContaining('NVDA'),
    expect.stringContaining('TSLA'), expect.stringContaining('AMZN'), expect.stringContaining('GOOGL'), expect.stringContaining('META'),
  ]));
  await expect(page.getByRole('radio', { name: /股备选/ })).toHaveCount(0);
  await page.getByRole('textbox', { name: '股票代码', exact: true }).fill('0700.HK');
  await page.getByRole('button', { name: '添加股票', exact: true }).click();
  const card = page.getByTestId('stock-card-0700.HK');
  await expect(card).toContainText('HK · HKD'); await expect(card).toContainText('420.000');
  await page.getByRole('textbox', { name: '股票代码', exact: true }).fill('00700');
  await page.getByRole('button', { name: '添加股票', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('已在自选');
  const apple = page.getByRole('button', { name: '添加推荐 苹果 AAPL', exact: true });
  await apple.click(); await expect(apple).toBeDisabled();
  await expect(page.getByTestId('stock-card-AAPL')).toContainText('US · USD');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.reload();
  await expect(page.getByTestId('index-card-hstech')).toBeVisible();
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  await expect(card).toContainText('HK · HKD');
  await expect(recommendations).toHaveCount(0);
  await page.getByRole('button', { name: '删除 0700.HK', exact: true }).click();
  await expect(card).toHaveCount(0); await expect(page.getByTestId('stock-card-AAPL')).toBeVisible();
});

test('index aliases survive reload while canonical identity remains visible without selection controls', async ({ page }) => {
  await openIndices(page);
  await editTarget(page, '恐慌指数 VIX');
  await page.getByRole('textbox', { name: '指数显示名称', exact: true }).fill('我的恐慌');
  await page.getByRole('button', { name: '保存标的', exact: true }).click();
  await expect(page.getByRole('button', { name: '查看 我的恐慌 走势', exact: true })).toBeVisible();
  await expect(page.getByText('恐慌指数 VIX', { exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByText('只看关注', { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('演示模式', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: '查看 我的恐慌 走势', exact: true })).toBeVisible();
  await expect(page.getByText('恐慌指数 VIX', { exact: true })).toBeVisible();
  await expect(page.getByTestId(/^index-card-/)).toHaveCount(12);
});

test('an empty index list persists and catalog replacement keeps the new instrument identity', async ({ page }) => {
  await openIndices(page);
  for (let i = 0; i < 12; i++) await page.getByRole('button', { name: /^删除 / }).first().click();
  await expect(page.getByText('监控列表为空', { exact: false })).toBeVisible();
  await page.reload();
  await expect(page.getByText('监控列表为空', { exact: false })).toBeVisible();
  await expect(page.getByTestId(/^index-card-/)).toHaveCount(0);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '添加指数', exact: true }).click();
  await page.getByRole('radio', { name: '恐慌指数 VIX', exact: true }).click();
  await page.getByRole('button', { name: '保存标的', exact: true }).click();
  await editTarget(page, '恐慌指数 VIX');
  await page.getByRole('radio', { name: '黄金期货', exact: true }).click();
  await expect(page.getByRole('radio', { name: '黄金期货', exact: true })).toBeChecked();
  await expect(page.getByRole('radio', { name: '恐慌指数 VIX', exact: true })).not.toBeChecked();
  await page.getByRole('textbox', { name: '指数显示名称', exact: true }).fill('黄金观察');
  await expect(page.getByText(/纽约黄金连续期货/)).toBeVisible();
  await page.getByRole('button', { name: '保存标的', exact: true }).click();
  await expect(page.getByTestId(/^index-card-/)).toHaveCount(1);
  await expect(page.getByText('黄金期货', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: '查看 黄金观察 走势', exact: true })).toBeVisible();
  await expect(page.getByTestId(/^index-card-/)).toHaveCount(1);
});

test('stock edits reject duplicates, preserve aliases and clear the previous ticker', async ({ page }) => {
  await openStocks(page);
  const ticker = page.getByRole('textbox', { name: '股票代码', exact: true });
  const alias = page.getByRole('textbox', { name: '个股显示名称', exact: true });
  await ticker.fill('aapl');
  await alias.fill('苹果观察');
  await page.getByRole('button', { name: '添加股票', exact: true }).click();
  await expect(page.getByText('Apple', { exact: true })).toBeVisible();
  await ticker.fill('MSFT');
  await page.getByRole('button', { name: '添加股票', exact: true }).click();
  await expect(page.getByRole('button', { name: '查看 MSFT 走势', exact: true })).toBeVisible();
  await editTarget(page, 'AAPL');
  await ticker.fill('MSFT');
  await page.getByRole('button', { name: '保存股票', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('已在自选');
  await expect(page.getByRole('button', { name: '删除 AAPL', exact: true })).toBeVisible();
  await ticker.fill('NVDA');
  await alias.fill('芯片观察');
  await page.getByRole('button', { name: '保存股票', exact: true }).click();
  await expect(page.getByText('NVIDIA', { exact: true })).toBeVisible();
  await expect(page.getByText('苹果观察', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '查看 AAPL 走势', exact: true })).toHaveCount(0);
  await page.reload();
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  await expect(page.getByText('芯片观察', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^查看 .+ 走势$/ })).toHaveCount(2);
  await page.getByRole('button', { name: '删除 NVDA', exact: true }).click();
  await page.getByRole('button', { name: '删除 MSFT', exact: true }).click();
  await page.reload();
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  await expect(page.getByText('还没有关注的股票', { exact: true })).toBeVisible();
});

test('failed stock refresh retains the cached quote and its source timestamp', async ({ page }) => {
  await openStocks(page);
  await page.getByRole('button', { name: 'AAPL', exact: true }).click();
  await expect(page.getByText('Apple', { exact: true })).toBeVisible();
  const cacheKey = 'market-monitor:stocks:snapshot:v1';
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), cacheKey)).not.toBeNull();
  const before = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), cacheKey);
  await page.route('**/v1/stocks?**', route => route.fulfill({ status: 503, body: '{}' }));
  await page.getByRole('button', { name: '刷新行情', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('503');
  const after = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), cacheKey);
  expect(after.snapshot.quotes).toEqual(before.snapshot.quotes);
  await expect(page.getByText(before.snapshot.quotes[0].last.toFixed(2), { exact: true })).toBeVisible();
});

test('app settings migrate legacy endpoints without losing preferences or mixing cached quotes', async ({ page }) => {
  const ts = Date.now() - 600000;
  await page.addInitScript(({ ts }) => {
    const prefs = 'market-monitor:preferences:v1';
    if (localStorage.getItem(prefs)) return;
    const url = 'http://retired-service.invalid';
    localStorage.setItem(prefs, JSON.stringify({ url, watchlist: [{ key: 'vix', alias: '我的恐慌' }], enabled: ['vix'], cardSize: 'large' }));
    localStorage.setItem('market-monitor:snapshot:v1', JSON.stringify({ url, snapshot: {
      ok: true, quotes: [{ key: 'vix', last: 987, ts, source: 'retired source' }],
    } }));
  }, { ts });
  let available = false;
  await page.route('**/v1/indices', route => route.fulfill({
    status: available ? 200 : 503,
    json: { ok: available, quotes: [{ key: 'vix', last: 18.5, changePct: 1, ts, source: 'current source' }] },
  }));
  await page.goto('/');
  const card = page.getByTestId('index-card-vix');
  await expect(page.getByRole('alert')).toContainText('503');
  await expect(card).toContainText('我的恐慌');
  await expect(card).toContainText('—');
  await expect(card).not.toContainText('987');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(page.getByTestId('index-price-vix')).toHaveCSS('font-size', '20px');
  await expect(page.getByRole('radio', { name: /大号|小号/ })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: '行情服务地址', exact: true })).toHaveCount(0);
  await expect(page.getByText('保存并连接', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  available = true;
  await page.getByText('↻ 刷新', { exact: true }).click();
  await expect(card).toContainText('18.50');
  const cache = await page.evaluate(() => JSON.parse(localStorage.getItem('market-monitor:snapshot:v1')));
  expect(cache.url).toBe('http://127.0.0.1:4174');
  expect(cache.snapshot.quotes[0].ts).toBe(ts);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('market-monitor:preferences:v1')))).not.toHaveProperty('url');
  await page.reload();
  await expect(card).toContainText('我的恐慌');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(page.getByRole('radio', { name: /大号|小号/ })).toHaveCount(0);
  await expect(page.getByTestId('index-price-vix')).toHaveCSS('font-size', '20px');
});

test('themes follow system changes, preserve explicit choices and update editors and stock inputs', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openIndices(page);
  const app = page.getByTestId('market-app');
  await expect(app).toHaveCSS('background-color', 'rgb(244, 247, 250)');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const theme = name => page.getByRole('radio', { name, exact: true });
  await expect(theme('跟随系统')).toBeChecked();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(app).toHaveCSS('background-color', 'rgb(11, 17, 24)');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(8, 13, 19)');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0b1118');
  await theme('亮色').check();
  await expect(app).toHaveCSS('background-color', 'rgb(244, 247, 250)');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(app).toHaveCSS('background-color', 'rgb(244, 247, 250)');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(231, 237, 243)');
  await editTarget(page, '恐慌指数 VIX');
  const input = page.getByRole('textbox', { name: '指数显示名称', exact: true });
  await input.fill('保留编辑内容');
  await expect(input).toHaveCSS('color', 'rgb(20, 37, 54)');
  await theme('暗色').check();
  await expect(input).toHaveValue('保留编辑内容');
  await expect(input).toHaveCSS('color', 'rgb(236, 243, 249)');
  await expect(page.getByTestId('index-card-vix')).toHaveCSS('background-color', 'rgb(18, 29, 40)');
  await page.reload();
  await expect(app).toHaveCSS('background-color', 'rgb(11, 17, 24)');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(theme('暗色')).toBeChecked();
  await theme('跟随系统').check();
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(app).toHaveCSS('background-color', 'rgb(244, 247, 250)');
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  await expect(page.getByRole('textbox', { name: '股票代码', exact: true })).toHaveCSS('color', 'rgb(20, 37, 54)');
  await page.getByRole('button', { name: 'AAPL', exact: true }).click();
  await expect(page.getByText('Apple', { exact: true })).toBeVisible();
  await expect(page.getByTestId('stock-card-AAPL')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.getByTestId('stock-card-AAPL')).toHaveCSS('background-color', 'rgb(18, 29, 40)');
  await expect(page.getByRole('textbox', { name: '股票代码', exact: true })).toHaveCSS('color', 'rgb(236, 243, 249)');
});
