import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';

export function dashboardHtml(webview: vscode.Webview, extensionUri: vscode.Uri) {
  const nonce = randomBytes(18).toString('base64');
  const script = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist', 'dashboard.js'));
  return `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src ${webview.cspSource} 'unsafe-inline'; img-src ${webview.cspSource} data:; font-src ${webview.cspSource}; connect-src 'none';">
<meta name="theme-color" content="#0b1118"><title>市场监控</title>
<style>html,body{margin:0;height:100%;padding:0}body{display:flex;justify-content:center;font-family:system-ui,sans-serif}#root{display:flex;flex:1;max-width:760px;height:100%;min-width:0}</style>
</head><body><div id="root" role="status">正在加载市场监控…</div><script nonce="${nonce}" src="${script}"></script></body></html>`;
}
