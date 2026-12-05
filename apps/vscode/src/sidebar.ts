import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';

export interface SidebarRow {
  id: string;
  statusBar: boolean;
  name: string;
  detail: string;
  price: string;
  unit: string;
  change: string;
  tone: 'up' | 'down' | 'flat';
  age: string;
  stale: boolean;
  source: string;
  timestamp?: number;
  description: string;
}

export interface SidebarState {
  indices: SidebarRow[];
  stocks: SidebarRow[];
  demo: boolean;
  error: string;
  selectionError: string;
  refreshing: boolean;
}

export function sidebarHtml(webview: vscode.Webview, extensionUri: vscode.Uri) {
  const nonce = randomBytes(18).toString('base64');
  const script = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist', 'sidebar.js'));
  return `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src ${webview.cspSource} 'unsafe-inline'; img-src ${webview.cspSource} data:; connect-src 'none';">
<title>市场概览</title><style>
html{color-scheme:light dark;height:100%}
body{--up:#b8364b;--down:#147660;--up-bg:rgba(184,54,75,.09);--down-bg:rgba(20,118,96,.09);--accent:#147660;--warning:#986413;--line:color-mix(in srgb,var(--vscode-foreground,#253145) 10%,transparent);--muted:var(--vscode-descriptionForeground,#657083);--surface:color-mix(in srgb,var(--vscode-editor-background,#fff) 70%,var(--vscode-sideBar-background,#f5f7fa))}
body.vscode-dark,body.vscode-high-contrast{--up:#ff8d9e;--down:#70ddbd;--up-bg:rgba(255,141,158,.11);--down-bg:rgba(112,221,189,.11);--accent:#70ddbd;--warning:#e6b96c}
*{box-sizing:border-box}body{margin:0;padding:0;background:var(--vscode-sideBar-background,#f5f7fa);color:var(--vscode-foreground,#253145);font-family:var(--vscode-font-family,system-ui,sans-serif);font-size:12px;-webkit-font-smoothing:antialiased}button{font:inherit;color:inherit;cursor:pointer}button:focus-visible{outline:2px solid var(--vscode-focusBorder,#168b72);outline-offset:3px}button:disabled{cursor:wait}svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0}[hidden]{display:none!important}
.shell{padding:20px 14px 0;max-width:680px;margin:0 auto}.masthead{display:flex;gap:10px;align-items:center}.brand{display:grid;place-items:center;width:34px;height:34px;background:var(--down-bg);color:var(--accent);border:1px solid color-mix(in srgb,var(--accent) 20%,transparent);border-radius:10px}.brand svg{width:21px;height:21px}.heading{flex:1;min-width:0}.eyebrow{font-size:9px;letter-spacing:1.7px;color:var(--muted);font-weight:600}.heading h1{font-size:18px;letter-spacing:.3px;margin:4px 0 0;font-weight:650}.icon-button{display:grid;place-items:center;width:30px;height:30px;padding:0;border:1px solid var(--line);background:transparent;border-radius:8px;color:var(--muted)}.icon-button:hover{background:var(--vscode-toolbar-hoverBackground,rgba(127,127,127,.1));color:var(--vscode-foreground)}.icon-button[aria-busy="true"] svg{animation:spin 1.2s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}
.cadence{margin:15px 0 17px;display:flex;gap:6px;align-items:center;color:var(--muted);font-size:10px;line-height:1.6}.cadence svg{width:12px;height:12px}.cadence .divider{opacity:.45;margin:0 2px}.tabs{display:flex;gap:4px;border:1px solid var(--line);background:color-mix(in srgb,var(--vscode-foreground,#253145) 4%,transparent);border-radius:9px;padding:3px}.tab{flex:1;display:flex;gap:7px;align-items:center;justify-content:center;min-height:30px;background:transparent;border:1px solid transparent;border-radius:6px;color:var(--muted);font-weight:500}.tab[aria-selected="true"]{background:var(--surface);color:var(--vscode-foreground,#253145);border-color:var(--line);box-shadow:0 1px 3px #00000007}.count{font-size:10px;font-variant-numeric:tabular-nums;opacity:.7}.section-head{display:flex;justify-content:space-between;align-items:center;margin:19px 2px 9px;gap:8px}.section-head h2{font-size:11px;letter-spacing:.5px;font-weight:600;margin:0}.section-head span{font-size:10px;color:var(--muted)}
.quotes{background:var(--surface);border:1px solid var(--line);border-radius:11px;overflow:hidden}.quote{display:block;text-align:left;width:100%;border:0;background:transparent;padding:13px 12px 11px}.quote+.quote{border-top:1px solid var(--line)}.quote:hover{background:var(--vscode-list-hoverBackground,rgba(127,127,127,.06))}.quote:focus-visible{outline-offset:-3px}.quote-main{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}.identity{min-width:0;flex:1;padding-top:1px}.name{display:block;font-size:12px;font-weight:600;line-height:1.5;overflow-wrap:anywhere}.detail{display:block;margin-top:3px;color:var(--muted);font-size:9px;line-height:1.5;letter-spacing:.2px;overflow-wrap:anywhere}.numbers{text-align:right;flex-shrink:0}.price-line{display:flex;align-items:baseline;justify-content:flex-end;gap:4px}.price{font-size:17px;line-height:1.3;letter-spacing:-.5px;font-weight:600;font-family:var(--vscode-editor-font-family,ui-monospace,monospace);font-variant-numeric:tabular-nums}.unit{color:var(--muted);font-size:9px}.change{display:inline-flex;align-items:center;justify-content:center;gap:3px;font-size:10px;font-weight:600;line-height:1.4;margin-top:5px;min-width:67px;padding:2px 5px;border-radius:4px;font-variant-numeric:tabular-nums;color:var(--muted);background:color-mix(in srgb,var(--muted) 7%,transparent)}.change.up{color:var(--up);background:var(--up-bg)}.change.down{color:var(--down);background:var(--down-bg)}.change svg{width:10px;height:10px}.quote-meta{display:flex;gap:5px;align-items:center;color:var(--muted);font-size:9px;margin-top:6px;line-height:1.4}.quote-meta.stale{color:var(--warning)}.dot{display:inline-block;width:4px;height:4px;border-radius:50%;background:currentColor;flex-shrink:0}.source{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:50%}.age{white-space:nowrap;margin-left:auto}
.notice{margin:12px 0 0;padding:9px 10px;line-height:1.65;border:1px solid color-mix(in srgb,var(--warning) 30%,transparent);border-radius:7px;background:color-mix(in srgb,var(--warning) 7%,transparent);color:var(--warning);font-size:10px;overflow-wrap:anywhere}.empty{padding:30px 16px;text-align:center;color:var(--muted);line-height:1.9;font-size:11px}.empty strong{display:block;font-weight:500;color:var(--vscode-foreground,#253145);margin-bottom:5px}.footer{position:sticky;bottom:0;background:var(--vscode-sideBar-background,#f5f7fa);padding:12px 0 14px}.open-panel{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--surface);font-size:11px;font-weight:500}.open-panel:hover{border-color:var(--accent);color:var(--accent)}.open-label{display:flex;align-items:center;gap:7px}.footnote{text-align:center;color:var(--muted);font-size:9px;margin:9px 0 0;line-height:1.5}
@media(max-width:270px){.shell{padding:14px 10px 0}.quote{padding:11px 9px}.quote-main{flex-wrap:wrap}.identity{flex-basis:100%}.numbers{display:flex;width:100%;justify-content:space-between;align-items:center}.change{margin-top:0}.source{max-width:42%}.price{font-size:16px}.cadence{font-size:9px;flex-wrap:wrap}}
@media(prefers-reduced-motion:reduce){.icon-button[aria-busy="true"] svg{animation:none}}
body.vscode-high-contrast .quotes,body.vscode-high-contrast-light .quotes,body.vscode-high-contrast button,body.vscode-high-contrast-light button{border-color:var(--vscode-contrastBorder,currentColor)}
body{height:100%;overflow:hidden}
.shell{height:100%;min-height:300px;display:flex;flex-direction:column;width:100%}
.masthead,.cadence,.tabs,.section-head,.footer{flex-shrink:0}
#quotes-panel{display:flex;flex-direction:column;flex:1;min-height:70px}
.quotes{overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:var(--vscode-scrollbarSlider-background,#8792a44d) transparent}
.footer{position:static}
.quote{display:flex;align-items:flex-start;gap:8px;padding:0}.quote-body{display:block;flex:1;min-width:0;text-align:left;border:0;background:transparent;padding:13px 12px 11px 0}.status-choice{display:flex;align-items:center;justify-content:center;flex-shrink:0;min-width:30px;min-height:40px;margin:5px 0 0 4px;cursor:pointer}.status-choice input{width:14px;height:14px;margin:0;accent-color:var(--accent);cursor:pointer}.status-choice input:focus-visible{outline:2px solid var(--vscode-focusBorder,#168b72);outline-offset:3px}.selection-hint{margin:0 2px 8px;color:var(--muted);font-size:10px;line-height:1.6}
.notice{max-height:100px;overflow-y:auto;flex-shrink:0}
@media(max-height:340px){body{overflow-y:auto}.shell{height:340px}}
</style></head><body><main class="shell">
<header class="masthead"><div class="brand" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 17 10 11l4 3 6-8M14 6h6v6"/></svg></div><div class="heading"><div class="eyebrow">MARKET WATCH</div><h1>市场概览</h1></div><button class="icon-button" id="refresh" aria-label="刷新行情" title="刷新行情"><svg viewBox="0 0 24 24"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 11-2l3 3M4 16l3 3a7 7 0 0 0 11-2"/></svg></button></header>
<div class="cadence"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></svg><span id="cadence">每 60 秒自动刷新</span><span class="divider">/</span><span>时间以行情源为准</span></div>
<div class="tabs" role="tablist" aria-label="行情分类"><button id="indices-tab" class="tab" role="tab" aria-selected="true" aria-controls="quotes-panel">指数<span class="count" id="indices-count">—</span></button><button id="stocks-tab" class="tab" role="tab" aria-selected="false" aria-controls="quotes-panel" tabindex="-1">个股<span class="count" id="stocks-count">—</span></button></div>
<div id="notice" class="notice" role="status" hidden></div>
<section id="quotes-panel" role="tabpanel" aria-labelledby="indices-tab"><div class="section-head"><h2>我的关注</h2><span id="summary">读取自选中</span></div><p class="selection-hint">勾选标的，在 VS Code 状态栏显示</p><div class="quotes" id="quotes"><div class="empty">正在加载行情…</div></div></section>
<footer class="footer"><button class="open-panel" id="open"><span class="open-label"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M9 10h12"/></svg>打开完整监控面板</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5"/></svg></button><p class="footnote">历史走势 · 价格提醒 · 自选管理</p></footer>
</main><script nonce="${nonce}" src="${script}"></script></body></html>`;
}
