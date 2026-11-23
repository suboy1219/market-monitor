const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const destination = path.join(root, 'apps/wechat/miniprogram/shared');
fs.mkdirSync(destination, { recursive: true });
fs.copyFileSync(path.join(root, 'packages/core/dist/index.js'), path.join(destination, 'index.js'));
fs.copyFileSync(path.join(root, 'packages/core/dist/stocks.js'), path.join(destination, 'stocks.js'));
fs.copyFileSync(path.join(root, 'packages/core/dist/watchlists.js'), path.join(destination, 'watchlists.js'));
console.log('WeChat shared core synced.');
