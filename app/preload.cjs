const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mg', {
  start: () => ipcRenderer.invoke('start'),
  chunk: (c) => ipcRenderer.invoke('chunk', c),
  transcript: () => ipcRenderer.invoke('transcript'),
  typed: (t) => ipcRenderer.invoke('typed', t),
  list: () => ipcRenderer.invoke('list'),
  open: (id) => ipcRenderer.invoke('open', id),
  title: (t) => ipcRenderer.invoke('title', t),
  chooseFolder: () => ipcRenderer.invoke('chooseFolder'),
  remove: (id) => ipcRenderer.invoke('delete', id),
  folder: () => ipcRenderer.invoke('folder'),
  settings: () => ipcRenderer.invoke('settings'),
  saveSettings: (s) => ipcRenderer.invoke('saveSettings', s),
  notes: (t) => ipcRenderer.invoke('notes', t),
});
