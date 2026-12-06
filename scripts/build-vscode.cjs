const path = require('node:path');
const esbuild = require('esbuild');
const root = path.resolve(__dirname, '..');
const webOptions = {
  absWorkingDir: root, entryPoints: ['apps/vscode/web/index.tsx'], outfile: 'apps/vscode/dist/dashboard.js',
  bundle: true, platform: 'browser', format: 'iife', target: 'chrome120', jsx: 'automatic',
  alias: { 'react-native': 'react-native-web', '@react-native-async-storage/async-storage': path.join(root, 'apps/vscode/web/storage.ts') },
  resolveExtensions: ['.web.tsx', '.web.ts', '.web.jsx', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
  define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false' },
  minify: true,
  plugins: [{ name: 'vscode-platform-adapters', setup(build) {
    const adapters = { config: 'config.ts', marketClient: 'marketClient.ts', HomeControls: 'HomeControls.tsx', appUpdates: 'appUpdates.ts' };
    build.onResolve({ filter: /^\.\/(?:src\/)?(config|marketClient|HomeControls|appUpdates|PriceMonitor|priceAlerts\.native)$/ }, args => {
      if (!args.importer.replaceAll('\\', '/').includes('/apps/android/')) return;
      const name = args.path.split('/').at(-1);
      if (name === 'PriceMonitor') return { path: path.join(root, 'apps/android/src/PriceMonitor.native.tsx') };
      if (name === 'priceAlerts.native') return { path: path.join(root, 'apps/vscode/web/priceAlerts.ts') };
      if (adapters[name]) return { path: path.join(root, 'apps/vscode/web', adapters[name]) };
    });
  } }],
};
module.exports = { webOptions };
if (require.main === module) {
esbuild.buildSync({
  entryPoints: [path.resolve(__dirname, '../apps/vscode/src/extension.ts')],
  outfile: path.resolve(__dirname, '../apps/vscode/dist/extension.js'),
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', external: ['vscode'], sourcemap: true,
});
esbuild.buildSync({
  entryPoints: [path.join(root, 'apps/vscode/web/sidebar.ts')],
  outfile: path.join(root, 'apps/vscode/dist/sidebar.js'),
  bundle: true, platform: 'browser', format: 'iife', target: 'chrome120', minify: true,
});
esbuild.build(webOptions).catch(error => { console.error(error); process.exitCode = 1; });
}
