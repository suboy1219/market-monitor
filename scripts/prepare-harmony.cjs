const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const root = path.resolve(__dirname, '..');
const destination = path.join(root, 'apps/harmony/entry/src/main/ets/generated');
const options = {
  absWorkingDir: root,
  entryPoints: ['apps/harmony/src/market.ts'],
  bundle: true, platform: 'neutral', format: 'esm', target: 'es2020',
  alias: {
    '@market-monitor/core': path.join(root, 'packages/core/src/index.ts'),
    '@market-monitor/public-market': path.join(root, 'packages/public-market/src/index.ts'),
  },
  outfile: path.join(destination, 'market.js'), logLevel: 'info',
};
module.exports = { options };
if (require.main === module) {
  fs.mkdirSync(destination, { recursive: true });
  esbuild.buildSync(options);
  fs.copyFileSync(path.join(root, 'apps/harmony/dist/market.d.ts'), path.join(destination, 'market.d.ts'));
}
