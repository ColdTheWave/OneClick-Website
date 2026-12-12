'use strict';

const path = require('node:path');
const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');

const deployer = require('./src/deployer');
const sitepackage = require('./src/sitepackage');

let mainWindow = null;
let operating = false;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 900,
    minWidth: 940,
    minHeight: 660,
    backgroundColor: '#f2ede4',
    title: '一键建站',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

async function runOperation(event, task) {
  if (operating) throw new Error('已有任务正在进行，请等待完成后再试');
  operating = true;

  const sender = event.sender;
  const emit = (channel, payload) => {
    if (!sender.isDestroyed()) sender.send(channel, payload);
  };

  try {
    return await task({
      log: (line, level) => emit('deploy:log', { line, level }),
      step: (id, status) => emit('deploy:step', { id, status }),
    });
  } finally {
    operating = false;
  }
}

ipcMain.handle('deploy:steps', () => deployer.STEPS);
ipcMain.handle('update:steps', () => deployer.UPDATE_STEPS);
ipcMain.handle('uninstall:steps', () => deployer.UNINSTALL_STEPS);

ipcMain.handle('deploy:start', (event, options) =>
  runOperation(event, (hooks) => deployer.deploy(options, hooks))
);

ipcMain.handle('update:start', (event, options) =>
  runOperation(event, (hooks) => deployer.update(options, hooks))
);

ipcMain.handle('uninstall:start', (event, options) =>
  runOperation(event, (hooks) => deployer.uninstall(options, hooks))
);

ipcMain.handle('site:official', () => {
  const info = sitepackage.inspectOfficial();
  return {
    path: info.path,
    id: info.manifest.id,
    name: info.manifest.name,
    label: sitepackage.displayName(info.manifest),
    version: info.manifest.version,
    official: true,
  };
});

ipcMain.handle('site:choose', async () => {
  if (operating) return { error: '已有任务正在进行，请等待完成后再试' };

  const options = {
    title: '选择网站包',
    properties: ['openFile'],
    filters: [{ name: '网站包', extensions: ['gz', 'tgz'] }],
  };
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options);
  if (result.canceled || !result.filePaths.length) return null;

  const filePath = result.filePaths[0];
  try {
    const info = sitepackage.readArchive(filePath);
    return {
      path: filePath,
      id: info.manifest.id,
      name: info.manifest.name,
      label: sitepackage.displayName(info.manifest),
      version: info.manifest.version,
      official: info.manifest.id === 'webby-official',
    };
  } catch (error) {
    return { error: error.message };
  }
});

ipcMain.handle('open:external', (event, url) => {
  const target = String(url || '');
  if (!/^https?:\/\//i.test(target)) throw new Error('只支持打开 http/https 链接');
  return shell.openExternal(target);
});
