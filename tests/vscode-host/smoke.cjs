const assert = require('node:assert/strict');
const vscode = require('vscode');

// Run inside an isolated desktop extension host, using the locally installed
// VS Code binary's --extensionTestsPath option. No phone build or installation.
exports.run = async () => {
  const extension = vscode.extensions.getExtension('hkle.market-monitor-vscode');
  assert.ok(extension, 'Extension manifest must be discoverable');
  await extension.activate();
  assert.equal(extension.isActive, true);
  const commands = await vscode.commands.getCommands(true);
  for (const command of ['marketMonitor.open', 'marketMonitor.refresh', 'marketMonitor.configure']) assert.ok(commands.includes(command), command);
  await vscode.commands.executeCommand('marketMonitor.open');
  await vscode.commands.executeCommand('marketMonitor.open');
  await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
  console.log('Market Monitor desktop extension-host smoke passed.');
};
