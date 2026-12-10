const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('widget', {
  setBounds: (b) => ipcRenderer.send('widget:set-bounds', b),
  quit: () => ipcRenderer.send('widget:quit'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  onSettings: (cb) => ipcRenderer.on('settings:changed', (_e, s) => cb(s)),
  // library
  listLibrary: () => ipcRenderer.invoke('library:list'),
  getSong: (id) => ipcRenderer.invoke('library:get', id),
  removeSong: (id) => ipcRenderer.invoke('library:remove', id),
  importUrl: (url) => ipcRenderer.invoke('library:import', url),
  toolsStatus: () => ipcRenderer.invoke('tools:status'),
  onImportProgress: (cb) => ipcRenderer.on('import:progress', (_e, p) => cb(p)),
});
