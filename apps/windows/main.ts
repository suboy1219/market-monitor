import { app, BrowserWindow, ipcMain, Menu, Tray, nativeImage, screen, powerMonitor } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadIndices, loadStocks } from '../vscode/src/market';
import { normalizeStockWatchlist } from '@market-monitor/core';
const { fit, dock, contains } = require('./geometry.cjs');

let win: BrowserWindow, tray: Tray, quitting = false, pinned = true;
let docking: ReturnType<typeof dock> = null, collapsed = false, outsideSince = 0;
let drag: { bounds: Electron.Rectangle; cursor: Electron.Point } | null = null, dragTimer: NodeJS.Timeout, dragDeadline: NodeJS.Timeout;
let programBounds: Electron.Rectangle | null = null, hoverTimer: NodeJS.Timeout, moveTimer: NodeJS.Timeout, saveTimer: NodeJS.Timeout;
const requests = new Map<string, AbortController>();
const entry = path.join(__dirname, 'index.html');
const prefsFile = () => path.join(app.getPath('userData'), 'window.json');
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { fs.writeFileSync(prefsFile(), JSON.stringify({ bounds: docking?.full || win.getBounds(), pinned })); } catch { /* Window placement is optional. */ }
  }, 250);
}
function state() { return { collapsed, docked: docking?.side || null, pinned }; }
function sendState() { win.webContents.send('widget:state', state()); }
function setBounds(bounds: Electron.Rectangle) {
  clearTimeout(moveTimer);
  programBounds = bounds;
  win.setBounds(bounds);
  programBounds = win.getBounds();
}
function expand() {
  if (!docking || !collapsed) return;
  collapsed = false; outsideSince = 0;
  setBounds(docking.full); sendState();
}
function collapse() {
  if (!docking || collapsed) return;
  collapsed = true; setBounds(docking.strip); sendState();
}
function restore() {
  expand(); win.show(); win.focus(); outsideSince = Date.now() + 1500;
}
function undock() {
  expand();
  const bounds = win.getBounds(), area = screen.getDisplayMatching(bounds).workArea;
  docking = null;
  setBounds(fit({ ...bounds, x: bounds.x + (bounds.x <= area.x ? 42 : -42) }, area));
  sendState(); save();
}
function setPinned(value: boolean) { pinned = value; win.setAlwaysOnTop(pinned); sendState(); save(); }
function finishDrag() {
  if (!drag) return;
  drag = null; clearInterval(dragTimer); clearTimeout(dragDeadline);
  const bounds = win.getBounds();
  docking = dock(bounds, screen.getDisplayMatching(bounds).workArea);
  if (docking) { setBounds(docking.full); collapse(); } else sendState();
  save();
}
function startDrag() {
  finishDrag(); expand(); docking = null; outsideSince = 0;
  drag = { bounds: win.getBounds(), cursor: screen.getCursorScreenPoint() };
  dragTimer = setInterval(() => {
    if (!drag) return;
    const cursor = screen.getCursorScreenPoint();
    const bounds = { ...drag.bounds, x: drag.bounds.x + cursor.x - drag.cursor.x, y: drag.bounds.y + cursor.y - drag.cursor.y };
    const current = win.getBounds();
    if (bounds.x !== current.x || bounds.y !== current.y) setBounds(bounds);
  }, 16);
  dragDeadline = setTimeout(finishDrag, 30000);
  sendState();
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) restore(); });
  app.whenReady().then(() => {
    app.setAppUserModelId('com.marketmonitor.windows');
    let prefs: any = {};
    try { prefs = JSON.parse(fs.readFileSync(prefsFile(), 'utf8')); } catch { /* First launch. */ }
    const saved = prefs.bounds && ['x', 'y', 'width', 'height'].every(key => Number.isFinite(prefs.bounds[key])) ? prefs.bounds : {};
    const area = Object.keys(saved).length ? screen.getDisplayMatching(saved).workArea : screen.getPrimaryDisplay().workArea;
    pinned = prefs.pinned !== false;
    win = new BrowserWindow({ ...fit(saved, area), frame: false, show: false, resizable: false, maximizable: false,
      title: 'Market Monitor', backgroundColor: '#10151e', alwaysOnTop: pinned,
      icon: path.join(__dirname, 'icon.png'),
      webPreferences: { preload: path.join(__dirname, 'preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false } });
    win.setMenu(null);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', event => event.preventDefault());
    win.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    win.webContents.session.setPermissionCheckHandler(() => false);
    ipcMain.handle('widget:action', (event, action: string, value?: unknown) => {
      if (event.sender !== win.webContents || event.senderFrame?.url !== pathToFileURL(entry).href) throw new Error('Invalid sender');
      if (action === 'state') return state();
      if (action === 'pin') setPinned(value === true);
      else if (action === 'hide') win.hide();
      else if (action === 'quit') app.quit();
      else if (action === 'expand') expand();
      else if (action === 'undock') undock();
      else if (action === 'drag-start') startDrag();
      else if (action === 'drag-end') finishDrag();
      return state();
    });
    ipcMain.handle('widget:quotes', async (event, kind: string, input: unknown) => {
      if (event.sender !== win.webContents || event.senderFrame?.url !== pathToFileURL(entry).href || !['indices', 'stocks'].includes(kind)) throw new Error('Invalid request');
      if (requests.has(kind)) throw new Error('行情正在更新');
      const controller = new AbortController(); requests.set(kind, controller);
      const timer = setTimeout(() => controller.abort(), 22000);
      try {
        const source = { mode: 'public' as const, apiUrl: '' };
        return kind === 'indices' ? await loadIndices(source, controller.signal) : await loadStocks(source, normalizeStockWatchlist(input), controller.signal);
      } finally { clearTimeout(timer); requests.delete(kind); }
    });
    // Windows emits moved after the native titlebar drag ends.
    win.on('moved', () => {
      if (drag) return;
      const actual = win.getBounds();
      // Windows rounds physical pixels at fractional DPI scales.
      if (programBounds && (['x', 'y', 'width', 'height'] as const).every(key => Math.abs(actual[key] - programBounds![key]) <= 1)) return;
      clearTimeout(moveTimer);
      moveTimer = setTimeout(() => {
        const bounds = win.getBounds();
        if (collapsed) return;
        docking = dock(bounds, screen.getDisplayMatching(bounds).workArea);
        outsideSince = 0;
        if (docking) { setBounds(docking.full); collapse(); } else sendState();
        save();
      }, 100);
    });
    hoverTimer = setInterval(() => {
      if (drag || !docking || !win.isVisible()) return;
      const inside = contains(win.getBounds(), screen.getCursorScreenPoint());
      if (collapsed) { if (inside) expand(); }
      else if (inside) outsideSince = 0;
      else { if (!outsideSince) outsideSince = Date.now(); if (Date.now() - outsideSince > 700) collapse(); }
    }, 120);
    screen.on('display-removed', () => { docking = null; collapsed = false; setBounds(fit(win.getBounds(), screen.getPrimaryDisplay().workArea)); sendState(); save(); });
    screen.on('display-metrics-changed', () => { if (docking) expand(); docking = null; setBounds(fit(win.getBounds(), screen.getDisplayMatching(win.getBounds()).workArea)); sendState(); save(); });
    win.on('close', event => { if (!quitting) { event.preventDefault(); win.hide(); } });
    win.on('blur', finishDrag);
    win.once('ready-to-show', () => win.show());
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 20, height: 20 }));
    tray.setToolTip('Market Monitor · 桌面行情');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '显示行情小组件', click: restore }, { label: '取消贴边收起', click: () => { undock(); restore(); } },
      { label: '切换置顶', click: () => setPinned(!pinned) }, { type: 'separator' }, { label: '退出', click: () => app.quit() },
    ]));
    tray.on('double-click', restore);
    powerMonitor.on('resume', () => win.webContents.send('widget:refresh'));
    void win.loadFile(entry);
  }).catch(error => { console.error(error); app.quit(); });
  app.on('before-quit', () => {
    quitting = true; clearInterval(hoverTimer); clearTimeout(moveTimer); clearTimeout(saveTimer);
    clearInterval(dragTimer); clearTimeout(dragDeadline);
    for (const request of requests.values()) request.abort();
    if (win && !win.isDestroyed()) { try { fs.writeFileSync(prefsFile(), JSON.stringify({ bounds: docking?.full || win.getBounds(), pinned })); } catch {} }
  });
  app.on('window-all-closed', () => app.quit());
}
