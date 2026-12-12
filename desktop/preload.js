'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getSteps: () => ipcRenderer.invoke('deploy:steps'),
  getUpdateSteps: () => ipcRenderer.invoke('update:steps'),
  getUninstallSteps: () => ipcRenderer.invoke('uninstall:steps'),
  startDeploy: (options) => ipcRenderer.invoke('deploy:start', options),
  startUpdate: (options) => ipcRenderer.invoke('update:start', options),
  startUninstall: (options) => ipcRenderer.invoke('uninstall:start', options),
  getOfficialPackage: () => ipcRenderer.invoke('site:official'),
  chooseSitePackage: () => ipcRenderer.invoke('site:choose'),
  openExternal: (url) => ipcRenderer.invoke('open:external', url),
  onLog: (callback) => {
    ipcRenderer.on('deploy:log', (event, payload) => callback(payload));
  },
  onStep: (callback) => {
    ipcRenderer.on('deploy:step', (event, payload) => callback(payload));
  },
});
