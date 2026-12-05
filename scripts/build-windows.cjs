const fs = require('node:fs/promises');
const path = require('node:path');
const esbuild = require('esbuild');
const root = path.resolve(__dirname, '..');
(async () => {
  const dir = path.join(root, 'apps/windows/dist');
  await fs.mkdir(dir, { recursive: true });
  await esbuild.build({ absWorkingDir: root, entryPoints: ['apps/windows/main.ts'], outfile: path.join(dir, 'main.cjs'), bundle: true, platform: 'node', target: 'node22', external: ['electron'], logLevel: 'info' });
  await esbuild.build({ absWorkingDir: root, entryPoints: ['apps/windows/renderer.ts'], outfile: path.join(dir, 'renderer.js'), bundle: true, platform: 'browser', target: 'chrome130', minify: true, logLevel: 'info' });
  for (const file of ['preload.cjs', 'index.html', 'widget.css']) await fs.copyFile(path.join(root, 'apps/windows', file), path.join(dir, file));
  await fs.copyFile(path.join(root, 'apps/vscode/media/icon.png'), path.join(dir, 'icon.png'));
  await fs.copyFile(path.join(root, 'THIRD-PARTY-NOTICES.md'), path.join(dir, 'THIRD-PARTY-NOTICES.md'));
})().catch(error => { console.error(error); process.exitCode = 1; });
