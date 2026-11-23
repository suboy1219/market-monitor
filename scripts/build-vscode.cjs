const path = require('node:path');
require('esbuild').buildSync({
  entryPoints: [path.resolve(__dirname, '../apps/vscode/src/extension.ts')],
  outfile: path.resolve(__dirname, '../apps/vscode/dist/extension.js'),
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', external: ['vscode'], sourcemap: true,
});
