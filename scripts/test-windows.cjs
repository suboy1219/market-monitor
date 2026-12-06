// Native Electron integration check; use a separate Chromium profile and AppData.
const { _electron: electron } = require('@playwright/test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
(async () => {
  const profile = path.join(root, 'output/windows-smoke', `profile-${Date.now()}`);
  await fs.mkdir(profile, { recursive: true });
  const packaged = process.argv.includes('--packaged');
  const application = await electron.launch({
    ...(packaged ? { executablePath: path.join(root, 'output/windows/win-unpacked/Market Monitor.exe') } : {}),
    args: [...(packaged ? [] : [path.join(root, 'apps/windows')]), `--user-data-dir=${profile}`],
    env: { ...process.env, APPDATA: profile },
  });
  try {
    const page = await application.firstWindow();
    const faults = []; page.on('pageerror', error => faults.push(error.message));
    await page.locator('.quote').first().waitFor();
    assert.equal(await page.locator('.quote').count(), 12);
    await page.waitForFunction(() => !document.querySelector('#refresh').disabled, undefined, { timeout: 35000 });
    const realQuotes = await page.evaluate(() => JSON.parse(localStorage.getItem('market-monitor:windows:v1')).quotes.length);
    console.log(`Real public-source quotes: ${realQuotes}/18`);
    await page.screenshot({ path: path.join(root, 'output/windows-smoke/widget-real.png') });
    // Theme changes survive refreshes/reloads and follow live OS changes only in system mode.
    await page.locator('#theme').selectOption('light');
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'light');
    await page.screenshot({ path: path.join(root, 'output/windows-smoke/widget-light.png') });
    await page.reload();
    assert.equal(await page.locator('#theme').inputValue(), 'light');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
    await page.locator('#theme').selectOption('system');
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    await page.locator('#theme').selectOption('dark');
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'dark');
    await page.reload();
    assert.equal(await page.locator('#theme').inputValue(), 'dark');
    await page.waitForFunction(() => !document.querySelector('#refresh').disabled, undefined, { timeout: 35000 });
    assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
    assert.equal(await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences().sandbox), true);
    // Exercise renderer merging with controlled source observations and failures.
    await application.evaluate(({ ipcMain }) => {
      globalThis.smokeFailure = false;
      globalThis.smokeTs = Date.now() - 60000;
      ipcMain.removeHandler('widget:quotes');
      ipcMain.handle('widget:quotes', (_event, kind, symbols) => {
        if (globalThis.smokeFailure) throw new Error('offline');
        return { quotes: kind === 'indices' ? [{ key: 'vix', last: 22.25, changePct: 1.5, change: 0.25, ts: globalThis.smokeTs, source: 'integration fixture' }] : symbols.map(symbol => ({ key: `${symbol.endsWith('.HK') ? 'HK' : 'US'}:${symbol}`, symbol, name: symbol, market: symbol.endsWith('.HK') ? 'HK' : 'US', currency: symbol.endsWith('.HK') ? 'HKD' : 'USD', last: 100, changePct: -1.25, ts: globalThis.smokeTs, source: 'integration fixture' })) };
      });
    });
    await page.evaluate(() => { const saved = JSON.parse(localStorage.getItem('market-monitor:windows:v1')); saved.quotes = []; saved.stocks = []; localStorage.setItem('market-monitor:windows:v1', JSON.stringify(saved)); });
    await page.reload();
    await page.waitForFunction(() => !document.querySelector('#refresh').disabled);
    const before = await page.evaluate(() => JSON.parse(localStorage.getItem('market-monitor:windows:v1')).quotes[0]);
    assert.equal(before.last, 22.25);
    await application.evaluate(() => { globalThis.smokeFailure = true; });
    await page.locator('#refresh').click();
    await page.waitForFunction(() => !document.querySelector('#refresh').disabled);
    const after = await page.evaluate(() => JSON.parse(localStorage.getItem('market-monitor:windows:v1')).quotes[0]);
    assert.deepEqual(after, before);
    assert.match(await page.locator('#error').innerText(), /保留原报价/);
    await application.evaluate(() => { globalThis.smokeFailure = false; globalThis.smokeTs -= 10000; });
    await page.locator('#refresh').click();
    await page.waitForFunction(() => !document.querySelector('#refresh').disabled);
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('market-monitor:windows:v1')).quotes[0]), before);
    await page.locator('#settings-toggle').click();
    await page.locator('#symbol').fill('700'); await page.locator('#stock-form button').click();
    await page.waitForFunction(() => !document.querySelector('#refresh').disabled);
    assert.match(await page.locator('#rows').innerText(), /HKD/);
    assert.match(await page.locator('#stock-list').innerText(), /0700.HK/);
    await page.reload(); await page.locator('#stocks-tab').click();
    assert.match(await page.locator('#rows').innerText(), /0700.HK/);
    // Native window geometry, collapse, expand and undock.
    const full = await application.evaluate(({ BrowserWindow, screen }) => {
      const win = BrowserWindow.getAllWindows()[0], bounds = win.getBounds(), area = screen.getDisplayMatching(bounds).workArea;
      win.setBounds({ ...bounds, x: area.x, y: area.y + 30 }); win.emit('moved'); return bounds;
    });
    await page.waitForFunction(() => document.body.classList.contains('collapsed'));
    const compact = await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
    assert.ok(Math.abs(compact.width - 36) <= 1); assert.ok(Math.abs(compact.height - 132) <= 1);
    await page.evaluate(() => window.widget.action('expand'));
    await new Promise(resolve => setTimeout(resolve, 400));
    assert.equal((await page.evaluate(() => window.widget.action('state'))).collapsed, false);
    assert.equal((await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds())).width, full.width);
    await page.evaluate(() => window.widget.action('undock'));
    assert.equal((await page.evaluate(() => window.widget.action('state'))).docked, null);
    const pinBefore = (await page.evaluate(() => window.widget.action('state'))).pinned;
    await page.locator('#pin').click();
    assert.equal(await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isAlwaysOnTop()), !pinBefore);
    assert.deepEqual(faults, []);
    console.log('PASS: native launch, dark/light/system themes and persistence, sandbox, US/HK selection persistence, failed/older source timestamps, collapse/expand/undock, pin.');
  } finally { await application.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
