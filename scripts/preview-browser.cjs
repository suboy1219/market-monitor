const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { createMarketServer } = require('../services/market-api/dist/server');
const { fetchProvider } = require('../services/market-api/dist/providers');
const { fetchStockProvider } = require('../services/market-api/dist/stocks');
const { fetchHistoryProvider } = require('../services/market-api/dist/history');

const root = path.resolve(__dirname, '..');
const assets = {
  '/': ['apps/browser/index.html', 'text/html; charset=utf-8'],
  '/app.js': ['apps/browser/dist/app.js', 'text/javascript; charset=utf-8'],
  '/app.js.map': ['apps/browser/dist/app.js.map', 'application/json; charset=utf-8'],
  '/manifest.webmanifest': ['apps/browser/manifest.webmanifest', 'application/manifest+json'],
  '/icon.svg': ['apps/browser/icon.svg', 'image/svg+xml'],
  '/apple-touch-icon.png': ['apps/browser/apple-touch-icon.png', 'image/png'],
};

function createBrowserPreview(provider = () => fetchProvider({ ...process.env, MARKET_PROVIDER: process.env.MARKET_PROVIDER || 'demo' }),
  stockProvider = symbols => fetchStockProvider(symbols, { ...process.env, MARKET_PROVIDER: process.env.MARKET_PROVIDER || 'demo' }),
  historyProvider = request => fetchHistoryProvider(request, { ...process.env, MARKET_PROVIDER: process.env.MARKET_PROVIDER || 'demo' })) {
  const api = createMarketServer(provider, stockProvider, historyProvider);
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (pathname === '/health' || pathname.startsWith('/v1/')) {
      api.server.emit('request', req, res);
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return;
    }
    const asset = Object.hasOwn(assets, pathname) ? assets[pathname] : null;
    if (!asset) { res.writeHead(404); res.end('Not found'); return; }
    try {
      const body = await readFile(path.join(root, asset[0]));
      res.setHeader('Content-Type', asset[1]);
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(503); res.end('Preview assets unavailable. Run npm run build:browser.');
    }
  });
  return { server, close() { api.close(); server.close(); server.closeAllConnections(); } };
}

module.exports = { createBrowserPreview };
if (require.main === module) {
  (async () => {
    const esbuild = require('esbuild');
    const { options } = require('./build-browser.cjs');
    const context = await esbuild.context(options);
    await context.rebuild();
    await context.watch();
    const app = createBrowserPreview();
    const port = Number(process.env.BROWSER_PORT || 4173);
    app.server.on('error', async error => {
      console.error(error.message); app.close(); await context.dispose(); process.exitCode = 1;
    });
    app.server.listen(port, '127.0.0.1', () => {
      console.log(`App browser preview: http://127.0.0.1:${port}`);
      console.log(`Market provider: ${process.env.MARKET_PROVIDER || 'demo'} (refresh browser after source edits)`);
    });
    const stop = async () => { app.close(); await context.dispose(); };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  })().catch(error => { console.error(error.message); process.exitCode = 1; });
}
