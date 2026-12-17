'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  pathForFile: (file) => webUtils.getPathForFile(file),
  pickFiles: () => ipcRenderer.invoke('pick-files'),
  getGroups: (ext) => ipcRenderer.invoke('get-groups', ext),
  openTool: (name) => ipcRenderer.invoke('open-tool', name),
  inspect: (p) => ipcRenderer.invoke('inspect', p),
  getOutDir: () => ipcRenderer.invoke('get-out-dir'),
  pickOutDir: () => ipcRenderer.invoke('pick-out-dir'),
  convert: (opts) => ipcRenderer.invoke('convert', opts),
  cancel: (id) => ipcRenderer.invoke('cancel', id),
  showInFolder: (p) => ipcRenderer.invoke('show-in-folder', p),
  appVersion: () => ipcRenderer.invoke('app-version'),
  checkUpdate: () => ipcRenderer.invoke('update-check'),
  downloadUpdate: () => ipcRenderer.invoke('update-download'),
  installUpdate: () => ipcRenderer.invoke('update-install'),
  onUpdate: (cb) => ipcRenderer.on('update-status', (_e, d) => cb(d)),
  onProgress: (cb) => ipcRenderer.on('progress', (_e, d) => cb(d)),
});
