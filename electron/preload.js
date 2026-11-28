'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const call = (ch, ...args) => ipcRenderer.invoke(ch, ...args);

contextBridge.exposeInMainWorld('madar', {
  loadState: () => call('state:load'),
  saveState: json => call('state:save', json),
  stateMtime: () => call('state:mtime'),
  getBlob: key => call('blob:get', key),
  setBlob: (key, bytes, type) => call('blob:set', key, bytes, type),
  delBlob: key => call('blob:del', key),
  folderInfo: () => call('folder:info'),
  chooseFolder: suggested => call('folder:choose', suggested),
  revealFolder: () => call('folder:reveal'),
  pickFile: opts => call('file:pick', opts),
  saveFile: opts => call('file:save', opts),
  saveToDrive: opts => call('file:saveToDrive', opts),
  openFile: p => call('file:open', p),
  revealFile: p => call('file:reveal', p),
  fileExists: p => call('file:exists', p),
  ask: opts => call('ask', opts),
  changed: () => ipcRenderer.send('state:changed'),
  focusTick: s => ipcRenderer.send('focus:tick', s),
  apple: process.platform === 'darwin' ? { sync: items => call('apple:sync', items), clear: () => call('apple:clear') } : null,
  oauth: { listen: () => call('oauth:listen'), wait: () => call('oauth:wait') },
  secret: { get: k => call('secret:get', k), set: (k, v) => call('secret:set', k, v) },
  update: { get: () => call('update:get'), check: () => call('update:check'), install: () => call('update:install'), on: cb => ipcRenderer.on('update:state', (_e, st) => cb(st)) },
});
