const { spawnSync } = require('node:child_process');
const result = spawnSync(process.execPath, [require.resolve('electron-builder/cli.js'), '--config', 'apps/windows/electron-builder.cjs', '--win', 'portable', '--x64'], {
  stdio: 'inherit', env: { ...process.env, ELECTRON_BUILDER_COMPRESSION_LEVEL: process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL || '3' },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
