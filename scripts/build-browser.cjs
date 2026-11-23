const path = require('node:path');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');
const options = {
  absWorkingDir: root,
  entryPoints: ['apps/browser/index.tsx'],
  outfile: 'apps/browser/dist/app.js',
  bundle: true,
  platform: 'browser',
  format: 'iife',
  jsx: 'automatic',
  alias: { 'react-native': 'react-native-web' },
  resolveExtensions: ['.web.tsx', '.web.ts', '.web.jsx', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
  define: { 'process.env.NODE_ENV': '"development"', __DEV__: 'true' },
  sourcemap: true,
  logLevel: 'info',
};

module.exports = { options };
if (require.main === module) esbuild.build(options).catch(() => { process.exitCode = 1; });
