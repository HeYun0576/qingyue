const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('qingyue', {
  ...(process.argv.includes('--qy-studio-ai') ? {
    studioAiListProfiles: () => ipcRenderer.invoke('studio-ai:list-profiles'),
    studioAiSaveProfile: input => ipcRenderer.invoke('studio-ai:save-profile', input),
    studioAiDeleteProfile: id => ipcRenderer.invoke('studio-ai:delete-profile', id),
    studioAiDiscoverModels: input => ipcRenderer.invoke('studio-ai:discover-models', input),
    studioAiTestProfile: id => ipcRenderer.invoke('studio-ai:test-profile', id),
    studioAiRun: input => ipcRenderer.invoke('studio-ai:run', input),
    studioAiCancel: id => ipcRenderer.invoke('studio-ai:cancel', id),
    onStudioAiProgress: callback => {
      const listener = (_event, progress) => callback(progress);
      ipcRenderer.on('studio-ai:progress', listener);
      return () => ipcRenderer.removeListener('studio-ai:progress', listener);
    },
  } : {}),

  takeStartupFiles: () => ipcRenderer.invoke('app:take-startup-files'),
  rendererReady: () => ipcRenderer.invoke('app:renderer-ready'),
  archiveSession: () => ipcRenderer.invoke('session:archive'),
  loadArchivedSession: () => ipcRenderer.invoke('session:archived'),
  openDialog: () => ipcRenderer.invoke('dialog:open'),
  openChartDataDialog: () => ipcRenderer.invoke('dialog:open-chart-data'),
  openImageDialog: () => ipcRenderer.invoke('dialog:open-image'),
  listStudioAssets: () => ipcRenderer.invoke('studio-assets:list'),
  importStudioAsset: (filePath) => ipcRenderer.invoke('studio-assets:import', { path: filePath }),
  readStudioAsset: (id) => ipcRenderer.invoke('studio-assets:read', { id }),
  deleteStudioAsset: (id) => ipcRenderer.invoke('studio-assets:remove', { id }),
  openFolderDialog: () => ipcRenderer.invoke('dialog:open-folder'),
  saveAsDialog: (suggestedName) => ipcRenderer.invoke('dialog:save-as', suggestedName),
  getPathForFile:async file=>{const selected=webUtils.getPathForFile(file);return selected?ipcRenderer.invoke('file:grant-drop',selected):'';},
  openLinkedFile:payload=>ipcRenderer.invoke('file:open-linked',payload),
  readFile: (filePath) => ipcRenderer.invoke('file:read', filePath),
  readLargeFile: (filePath) => ipcRenderer.invoke('file:read', { path: filePath, allowLarge: true }),
  writeFile: (payload) => ipcRenderer.invoke('file:write', payload),
  statFile: (filePath) => ipcRenderer.invoke('file:stat', filePath),
  readBinary: (filePath) => ipcRenderer.invoke('file:read-binary', filePath),
  writeBinary: (payload) => ipcRenderer.invoke('file:write-binary', payload),
  attachFile: (payload) => ipcRenderer.invoke('file:attach', payload),
  readDocumentImage: (payload) => ipcRenderer.invoke('file:read-document-image', payload),
  readDocx: (filePath) => ipcRenderer.invoke('office:read-docx', filePath),
  writeDocx: (payload) => ipcRenderer.invoke('office:write-docx', payload),
  readXlsx: (filePath) => ipcRenderer.invoke('office:read-xlsx', filePath),
  writeXlsx: (payload) => ipcRenderer.invoke('office:write-xlsx', payload),
  loadTree: (root) => ipcRenderer.invoke('workspace:tree', root),
  searchFolder: (payload) => ipcRenderer.invoke('workspace:search', payload),
  replaceFolder: (payload) => ipcRenderer.invoke('workspace:replace', payload),
  saveSession: (payload) => ipcRenderer.invoke('session:save', payload),
  loadSession: () => ipcRenderer.invoke('session:load'),
  saveHistory: (payload) => ipcRenderer.invoke('history:save', payload),
  listHistory: (identity) => ipcRenderer.invoke('history:list', identity),
  readHistory: (payload) => ipcRenderer.invoke('history:read', payload),
  exportHtml: (payload) => ipcRenderer.invoke('export:html', payload),
  exportPdf: (payload) => ipcRenderer.invoke('export:pdf', payload),
  revealFile: (filePath) => ipcRenderer.invoke('file:reveal', filePath),
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  setFullscreen: (enabled) => ipcRenderer.invoke('window:set-fullscreen', enabled),
  getFullscreen: () => ipcRenderer.invoke('window:get-fullscreen'),
  getStudioTray: () => ipcRenderer.invoke('studio-tray:state'),
  setStudioTray: enabled => ipcRenderer.invoke('studio-tray:update',enabled),
  quitStudio: () => ipcRenderer.invoke('studio-tray:quit'),
  setDirty: (dirty) => ipcRenderer.send('app:set-dirty', dirty),
  respondToClose: (allow) => ipcRenderer.send('app:close-response', allow),
  getAssociationStatus: () => ipcRenderer.invoke('registry:status'),
  registerAssociations: () => ipcRenderer.invoke('registry:register'),
  unregisterAssociations: () => ipcRenderer.invoke('registry:unregister'),
  openDefaultApps: () => ipcRenderer.invoke('registry:open-default-apps'),
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  getUpdateState: () => ipcRenderer.invoke('update:state'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('update:state', listener);
    return () => ipcRenderer.removeListener('update:state', listener);
  },
  onOpenFiles: (callback) => {
    const listener = (_event, paths) => callback(paths);
    ipcRenderer.on('app:open-files', listener);
    return () => ipcRenderer.removeListener('app:open-files', listener);
  },
  onRequestClose: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('app:request-close', listener);
    return () => ipcRenderer.removeListener('app:request-close', listener);
  },
  onFullscreenChanged: (callback) => {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on('window:fullscreen-changed', listener);
    return () => ipcRenderer.removeListener('window:fullscreen-changed', listener);
  },
});
