const { mkdir, copyFile, writeFile, readFile } = require('node:fs/promises');
const { createHash } = require('node:crypto');
const path = require('node:path');
const esbuild = require('esbuild');
const { options } = require('./build-browser.cjs');

async function main() {
  const root = path.resolve(__dirname, '..'), output = path.join(root, 'output/static-site');
  const publicDir = path.join(output, 'public/market');
  await mkdir(publicDir, { recursive: true });
  await esbuild.build({ ...options, outfile: path.join(publicDir, 'app.js'), minify: true, sourcemap: false,
    define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false' } });
  await copyFile(path.join(root, 'deploy/static-site/portal.html'), path.join(output, 'public/index.html'));
  const files = ['public/index.html', 'public/market/app.js'];
  for (const name of ['index.html', 'manifest.webmanifest', 'icon.svg', 'apple-touch-icon.png']) {
    await copyFile(path.join(root, 'apps/browser', name), path.join(publicDir, name));
    files.push('public/market/' + name);
  }
  for (const name of ['site.conf.template', 'proxy.inc', 'install.sh', 'canary.py', 'certbot-isolated.py', 'reload-nginx.sh', 'market-monitor-acme.service', 'market-monitor-acme.timer']) {
    // Shell/nginx files always use LF, including when checked out on Windows.
    const content = await readFile(path.join(root, 'deploy/static-site', name), 'utf8');
    await writeFile(path.join(output, name), content.replace(/\r\n/g, '\n'));
    files.push(name);
  }
  const sums = await Promise.all(files.map(async file => createHash('sha256').update(await readFile(path.join(output, file))).digest('hex') + '  ' + file));
  await writeFile(path.join(output, 'SHA256SUMS'), sums.join('\n') + '\n');
  console.log('Static-only deployment bundle: output/static-site (no CPG files, runtime, or credentials).');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
