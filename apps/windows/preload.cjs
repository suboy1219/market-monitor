const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('widget', {
  action: (action, value) => ipcRenderer.invoke('widget:action', action, value),
  quotes: (kind, symbols) => ipcRenderer.invoke('widget:quotes', kind, symbols),
  onState: callback => { ipcRenderer.on('widget:state', (_event, state) => callback(state)); },
  onRefresh: callback => { ipcRenderer.on('widget:refresh', () => callback()); },
});
