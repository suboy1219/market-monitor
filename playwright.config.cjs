const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests/browser',
  outputDir: './output/browser-tests',
  fullyParallel: true,
  use: {
    baseURL: 'http://127.0.0.1:4174',
    channel: process.env.PLAYWRIGHT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'phone', use: { viewport: { width: 390, height: 844 } } },
    { name: 'small-phone', use: { viewport: { width: 320, height: 740 } } },
  ],
  webServer: {
    command: 'node scripts/preview-browser.cjs',
    url: 'http://127.0.0.1:4174/health',
    env: { BROWSER_PORT: '4174', MARKET_PROVIDER: 'demo' },
  },
});
