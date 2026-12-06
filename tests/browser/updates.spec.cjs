const { test, expect } = require('@playwright/test');
const { version } = require('../../package.json');
const api = 'https://api.github.com/repos/suboy1219/market-monitor/releases**';
const release = (tag_name, extra = {}) => ({ tag_name, draft: false, prerelease: false, ...extra });

test('settings checks the current platform, opens its release and GitHub help, and survives tab changes', async ({ page }) => {
  let requests = 0;
  await page.route(api, route => { requests++; return route.fulfill({ json: [
    release('android-v99.0.0'), release('vscode-v99.0.0'), release('browser-v0.1.9'),
    release('browser-v0.1.10'), release('browser-v9.0.0', { prerelease: true }),
  ] }); });
  const links = [];
  await page.addInitScript(() => { window.open = url => { window.openedLinks = [...(window.openedLinks || []), url]; return null; }; });
  await page.goto('/');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const about = page.getByTestId('about-settings');
  await expect(about).toContainText(`当前版本 ${version} · 浏览器预览`);
  await expect(about).toContainText('发现新版本 0.1.10');
  await about.getByRole('button', { name: '前往 GitHub 更新 0.1.10', exact: true }).click();
  await about.getByRole('button', { name: '帮助（GitHub 项目主页）', exact: true }).click();
  links.push(...await page.evaluate(() => window.openedLinks));
  expect(links).toEqual(['https://github.com/suboy1219/market-monitor/releases/tag/browser-v0.1.10', 'https://github.com/suboy1219/market-monitor']);
  await page.getByRole('tab', { name: '个股', exact: true }).click();
  await expect(about).toContainText('发现新版本 0.1.10');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  expect(requests).toBe(1);
  await about.getByRole('button', { name: '检查更新', exact: true }).click();
  await expect.poll(() => requests).toBe(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await about.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `output/updates-${test.info().project.name}.png` });
});

test('failed checks allow retry and distinguish no release from already current', async ({ page }) => {
  let attempt = 0;
  await page.route(api, route => {
    attempt++;
    return route.fulfill(attempt === 1 ? { status: 403, json: {} } : { json: attempt === 2 ? [] : [release(`browser-v${version}`)] });
  });
  await page.goto('/');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const about = page.getByTestId('about-settings');
  await expect(about).toContainText('GitHub 请求受限');
  await expect(about).not.toContainText('当前已是最新版本');
  await about.getByRole('button', { name: '检查更新', exact: true }).click();
  await expect(about).toContainText('暂无当前平台的正式发布版本');
  await about.getByRole('button', { name: '检查更新', exact: true }).click();
  await expect(about).toContainText('当前已是最新版本');
  await expect(about.getByRole('button', { name: /前往 GitHub 更新/ })).toHaveCount(0);
});
