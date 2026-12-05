module.exports = {
  appId: 'com.marketmonitor.windows', productName: 'Market Monitor',
  directories: { app: 'apps/windows', output: 'output/windows' },
  files: ['dist/**/*', 'package.json'], asar: true,
  compression: 'normal',
  electronVersion: require('../../package.json').devDependencies.electron,
  win: { target: [{ target: 'portable', arch: ['x64'] }], icon: 'apps/vscode/media/icon.png', signExecutable: false },
  portable: { artifactName: 'Market-Monitor-${version}-win-x64.exe' },
};
