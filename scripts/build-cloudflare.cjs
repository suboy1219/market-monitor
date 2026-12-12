const { mkdir, copyFile, writeFile } = require('node:fs/promises');
const path = require('node:path');
const esbuild = require('esbuild');
const { options } = require('./build-browser.cjs');

async function main() {
  const root = path.resolve(__dirname, '..');
  const output = path.join(root, 'output/cloudflare/public');
  await mkdir(output, { recursive: true });
  await esbuild.build({ ...options, outfile: path.join(output, 'app.js'), minify: true, sourcemap: false,
    define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false' } });
  for (const file of ['index.html', 'manifest.webmanifest', 'icon.svg', 'apple-touch-icon.png']) {
    await copyFile(path.join(root, 'apps/browser', file), path.join(output, file));
  }
  await writeFile(path.join(output, '_headers'),
    '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n/app.js\n  Cache-Control: public, max-age=0, must-revalidate\n/index.html\n  Cache-Control: no-cache\n');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
