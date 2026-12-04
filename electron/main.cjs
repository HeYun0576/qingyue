const { app, BrowserWindow, dialog, ipcMain, shell, protocol, net, Menu, screen, Tray, safeStorage, session } = require('electron');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const iconv = require('iconv-lite');
const { isSupported, SUPPORTED_EXTENSIONS } = require('./file-types.cjs');
const workspace = require('./workspace.cjs');
const { createMediaAccess, inside } = require('./media-access.cjs');
const mediaAccess = createMediaAccess();
const {createFileAccess}=require('./file-access.cjs');
const fileAccess=createFileAccess(()=>app.getPath('userData'));
const crypto = require('node:crypto');
const { digest, writeVersioned } = require('./file-revision.cjs');
const {trustedSender,staticPrintHtml}=require('./window-security.cjs');
const { isLite, isPackagedStudio, appName: editionName, dataDirectory: editionDataDirectory, updateChannel: editionUpdateChannel } = require('./edition.cjs');
const isStudio = isPackagedStudio || (!app.isPackaged && !isLite && process.env.QINGYUE_EDITION === 'studio');
const studioAssets=isStudio?require('./studio-assets.cjs').createStudioAssetStore(()=>app.getPath('userData'),fileAccess):null;
const studioAi=isStudio?require('./studio-ai.cjs').createStudioAiTransport({getDataPath:()=>app.getPath('userData'),safeStorage,resolveRoute:require('./studio-ai-proxy.cjs').createElectronAiProxy(session)}):null;
const appName = isStudio ? '轻阅studio' : editionName;
const dataDirectory = isStudio ? 'QingYueStudio-Data' : editionDataDirectory;
const updateChannel = isStudio ? 'studio' : editionUpdateChannel;
if(isStudio && process.platform==='win32')app.setAppUserModelId('com.local.qingyue.studio');
const {
  registerFileAssociations,
  unregisterFileAssociations,
  getAssociationStatus,
} = require('./registry.cjs');

protocol.registerSchemesAsPrivileged([
  { scheme: 'qingyue-file', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

const portableDir = process.env.PORTABLE_EXECUTABLE_DIR;
const unpackedPortableDir = path.dirname(process.execPath);
const unpackedPortableMarker = path.join(unpackedPortableDir, 'QingYue-Portable.txt');
const installedUpdateConfig = app.isPackaged && fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'));
const legacyUnpackedPortable = app.isPackaged && fs.existsSync(unpackedPortableMarker) && !installedUpdateConfig;
const isPortableRuntime = Boolean(portableDir || process.env.PORTABLE_EXECUTABLE_FILE || legacyUnpackedPortable);
if (portableDir) app.setPath('userData', path.join(portableDir, dataDirectory));
else if (legacyUnpackedPortable) app.setPath('userData', path.join(unpackedPortableDir, dataDirectory));
else if (app.isPackaged) app.setPath('userData', path.join(app.getPath('appData'), dataDirectory));
else if (isStudio) {
  // Unpacked developer launches may keep settings on the local project volume.
  const devRoot=process.env.QINGYUE_STUDIO_DEV_ROOT;
  const home=devRoot&&path.isAbsolute(devRoot)?path.join(devRoot,'data'):path.join(app.getPath('userData'),'QingYueStudio-Dev');
  fs.mkdirSync(home,{recursive:true});
  app.setPath('userData',home);
}

let mainWindow;
let expectedRendererUrl='';
function handleMain(channel,handler){
 ipcMain.handle(channel,(event,...args)=>{
  if(!trustedSender(event,mainWindow,expectedRendererUrl))throw Error('仅应用主窗口可调用本地功能');
  return handler(event,...args);
 });
}
function onMain(channel,handler){
 ipcMain.on(channel,(event,...args)=>{if(trustedSender(event,mainWindow,expectedRendererUrl))handler(event,...args);});
}
let rendererReady = false;
let pendingFiles = [];
let isDirty = false;
let allowClose = false;
let officeModule;
let sessionWriteQueue = Promise.resolve();
let updaterModule;
let windowStateTimer;
let lastNormalBounds;
const studioBookIcon=path.join(__dirname,'..','build',process.platform==='win32'?'studio-icon.ico':'studio-icon.png');
const studioTray=isStudio?require('./studio-tray.cjs').createStudioTray({
  supported:process.platform==='win32',getWindow:()=>mainWindow,icon:studioBookIcon,
  createTray:icon=>new Tray(icon),buildMenu:items=>Menu.buildFromTemplate(items),
  requestQuit:()=>app.quit(),preferencesFile:()=>path.join(app.getPath('userData'),'studio-tray.json'),
}):null;
const updateState = { status: 'idle', version: null, percent: 0, transferred: 0, total: 0, message: '' };

function windowStateFile() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadWindowState() {
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(windowStateFile(), 'utf8')); } catch { /* First launch or invalid state. */ }
  const candidate = saved.bounds || {};
  const initial = {
    x: Number.isFinite(candidate.x) ? candidate.x : undefined,
    y: Number.isFinite(candidate.y) ? candidate.y : undefined,
    width: Math.max(900, Number(candidate.width) || 1440),
    height: Math.max(600, Number(candidate.height) || 900),
  };
  const display = screen.getDisplayMatching({ x: initial.x || 0, y: initial.y || 0, width: initial.width, height: initial.height });
  const area = display.workArea;
  initial.width = Math.min(initial.width, area.width);
  initial.height = Math.min(initial.height, area.height);
  if (initial.x !== undefined) initial.x = Math.min(area.x + area.width - 180, Math.max(area.x, initial.x));
  if (initial.y !== undefined) initial.y = Math.min(area.y + area.height - 120, Math.max(area.y, initial.y));
  return { bounds: initial, maximized: Boolean(saved.maximized) };
}

function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!mainWindow.isMaximized() && !mainWindow.isFullScreen()) lastNormalBounds = mainWindow.getBounds();
  const target = windowStateFile();
  const temporary = `${target}.tmp`;
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(temporary, JSON.stringify({ bounds: lastNormalBounds || mainWindow.getBounds(), maximized: mainWindow.isMaximized() }));
    fs.renameSync(temporary, target);
  } catch { try { fs.rmSync(temporary, { force: true }); } catch { /* Best effort only. */ } }
}

function scheduleWindowStateSave() {
  clearTimeout(windowStateTimer);
  windowStateTimer = setTimeout(saveWindowState, 450);
}

function canUseInstalledUpdater() {
  return !isStudio && process.platform === 'win32' && app.isPackaged && !isPortableRuntime;
}

function publicUpdateState() {
  return {
    ...updateState,
    supported: canUseInstalledUpdater(),
    channel: updateChannel,
    installDirectory: path.dirname(process.execPath),
  };
}

function publishUpdateState(patch) {
  Object.assign(updateState, patch);
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('update:state', publicUpdateState());
  return publicUpdateState();
}

function installedUpdater() {
  if (!canUseInstalledUpdater()) throw new Error('便携版不会自动覆盖自身，请下载新版便携包后替换。');
  if (updaterModule) return updaterModule;
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.disableDifferentialDownload = false;
  autoUpdater.on('checking-for-update', () => publishUpdateState({ status: 'checking', percent: 0, message: '正在检查更新…' }));
  autoUpdater.on('update-available', (info) => publishUpdateState({ status: 'available', version: info.version, percent: 0, message: `发现 ${info.version}，可增量下载` }));
  autoUpdater.on('update-not-available', () => publishUpdateState({ status: 'current', version: app.getVersion(), percent: 100, message: '当前已经是最新版本' }));
  autoUpdater.on('download-progress', (progress) => publishUpdateState({
    status: 'downloading', percent: Math.max(0, Math.min(100, progress.percent || 0)),
    transferred: progress.transferred || 0, total: progress.total || 0, message: `正在下载 ${Math.round(progress.percent || 0)}%`,
  }));
  autoUpdater.on('update-downloaded', (info) => publishUpdateState({ status: 'ready', version: info.version, percent: 100, message: '更新已下载，重启后覆盖当前安装' }));
  autoUpdater.on('error', (error) => publishUpdateState({ status: 'error', message: error?.message || String(error) }));
  updaterModule = autoUpdater;
  return updaterModule;
}

function office() {
  if (isLite) throw new Error('轻量版不包含 Office 模块，请使用完整版。');
  if (!officeModule) officeModule = require('./office.cjs');
  return officeModule;
}

function executablePath() {
  return process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
}

function extractFilePaths(argv) {
  return [...new Set(argv
    .filter((arg) => typeof arg === 'string' && !arg.startsWith('--'))
    .map((arg) => path.resolve(arg))
    .filter((candidate) => {
      try { return fs.statSync(candidate).isFile() && isSupported(candidate); } catch { return false; }
    }))];
}

async function queueFiles(paths) {
  paths=(await Promise.all(paths.map(p=>fileAccess.selectedFile(p).catch(()=>null)))).filter(Boolean);
  if (!paths.length) return;
  if (rendererReady && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app:open-files', paths);
  } else {
    pendingFiles.push(...paths);
  }
}

function decodeText(buffer) {
  if (buffer.includes(0) && !buffer.subarray(0, 2).equals(Buffer.from([0xff, 0xfe]))) {
    throw new Error('该文件看起来是二进制文件，轻阅仅支持文本类文件。');
  }
  if (buffer.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))) {
    return { content: buffer.subarray(3).toString('utf8'), encoding: 'utf8-bom' };
  }
  if (buffer.subarray(0, 2).equals(Buffer.from([0xff, 0xfe]))) {
    return { content: iconv.decode(buffer.subarray(2), 'utf16-le'), encoding: 'utf16-le' };
  }
  try {
    return { content: new TextDecoder('utf-8', { fatal: true }).decode(buffer), encoding: 'utf8' };
  } catch {
    return { content: iconv.decode(buffer, 'gb18030'), encoding: 'gb18030' };
  }
}

function encodeText(content, encoding) {
  if (encoding === 'utf8-bom') return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(content, 'utf8')]);
  if (encoding === 'utf16-le') return Buffer.concat([Buffer.from([0xff, 0xfe]), iconv.encode(content, 'utf16-le')]);
  if (encoding === 'gb18030') return iconv.encode(content, 'gb18030');
  return Buffer.from(content, 'utf8');
}

function createWindow() {
  const savedWindow = loadWindowState();
  lastNormalBounds = savedWindow.bounds;
  mainWindow = new BrowserWindow({
    ...savedWindow.bounds,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#f5f6f8',
    icon: isStudio?studioBookIcon:path.join(__dirname, '..', 'build', 'icon.png'),
    show: true,
    autoHideMenuBar: true,
    title: appName,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      ...(isStudio?{additionalArguments:['--qy-studio-ai']}:{}),
    },
  });

  Menu.setApplicationMenu(null);
  mainWindow.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  mainWindow.webContents.on('will-navigate',event=>event.preventDefault());
  mainWindow.webContents.on('will-redirect',event=>event.preventDefault());
  mainWindow.webContents.on('will-attach-webview',event=>event.preventDefault());
  const rendererUnavailable=()=>{rendererReady=false;studioTray?.cancelClose();studioAi?.cancelAll();};
  mainWindow.webContents.on('did-start-loading',rendererUnavailable);
  mainWindow.webContents.on('render-process-gone',rendererUnavailable);
  mainWindow.on('move', scheduleWindowStateSave);
  mainWindow.on('resize', scheduleWindowStateSave);
  mainWindow.once('ready-to-show', () => { if (savedWindow.maximized) mainWindow.maximize(); });
  mainWindow.on('enter-full-screen', () => mainWindow.webContents.send('window:fullscreen-changed', true));
  mainWindow.on('leave-full-screen', () => mainWindow.webContents.send('window:fullscreen-changed', false));
  mainWindow.on('close', (event) => {
    saveWindowState();
    const flush=()=>mainWindow.webContents.send('app:request-close');
    if(studioTray){studioTray.onClose(event,{allowClose,rendererReady,flush});return;}
    if (allowClose || !rendererReady) return;
    event.preventDefault();
    flush();
  });

  const devUrl=!app.isPackaged&&process.env.VITE_DEV_SERVER_URL;
  if(devUrl){
    const url=new URL(devUrl);
    if(!['http:','https:'].includes(url.protocol)||!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||url.username||url.password)throw Error('开发服务器必须位于本机');
    expectedRendererUrl=url.href;mainWindow.loadURL(expectedRendererUrl);
  }else{
    const entry=path.join(__dirname,'..',isStudio&&!app.isPackaged?'dist-studio':isLite&&!app.isPackaged?'dist-lite':'dist','index.html');
    expectedRendererUrl=pathToFileURL(entry).href;mainWindow.loadFile(entry);
  }
}

const initialFiles = extractFilePaths(process.argv);
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    void queueFiles(extractFilePaths(argv));
    if(studioTray){studioTray.show();return;}
    if (mainWindow&&!mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    await fileAccess.restore();
    protocol.handle('qingyue-file', async (request) => {
      try {
        const localPath = await mediaAccess.resolve(request.url, request.method);
        return net.fetch(pathToFileURL(localPath).toString());
      } catch {
        return new Response('Not found', { status: 404 });
      }
    });
    await queueFiles(initialFiles);
    createWindow();
    studioTray?.restore();
  });
}

app.on('before-quit',()=>studioTray?.beforeQuit());
app.on('will-quit',()=>{studioTray?.dispose();studioAi?.cancelAll();});
app.on('window-all-closed', () => app.quit());

function takePendingFiles() {
  const files = [...new Set(pendingFiles)];
  pendingFiles = [];
  return files;
}
handleMain('app:take-startup-files', () => takePendingFiles());
handleMain('app:renderer-ready', () => { rendererReady = true; return takePendingFiles(); });

handleMain('dialog:open', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '打开文本文件',
    properties: ['openFile'],
    filters: [
      { name: `${appName}支持的文件`, extensions: SUPPORTED_EXTENSIONS.filter(ext => isSupported(`file${ext}`)).map(ext => ext.slice(1)) },
      { name: '所有文件', extensions: ['*'] },
    ],
  });
  if(result.canceled||!result.filePaths[0])return null;
  const selected=await fileAccess.selectedFile(result.filePaths[0]);await mediaAccess.allowMedia(selected);return selected;

});

handleMain('dialog:open-chart-data', async () => {
  if(!isStudio)throw Error('图表导入仅在 Studio 中可用');
  const result=await dialog.showOpenDialog(mainWindow,{
    title:'导入图表数据',
    properties:['openFile'],
    filters:[{name:'图表数据（CSV、TSV、JSON、Excel）',extensions:['csv','tsv','json','xlsx']}],
  });
  if(result.canceled||!result.filePaths[0])return null;
  if(!['.csv','.tsv','.json','.xlsx'].includes(path.extname(result.filePaths[0]).toLowerCase()))throw Error('请选择 CSV、TSV、JSON 或 XLSX 文件');
  return fileAccess.selectedFile(result.filePaths[0]);
});

handleMain('dialog:open-image', async () => {
  if(!isStudio)throw Error('素材库仅在 Studio 中可用');
  const result=await dialog.showOpenDialog(mainWindow,{
    title:'选择图片素材',
    properties:['openFile'],
    filters:[{name:'图片文件',extensions:['png','jpg','jpeg','webp','gif','bmp','svg']}],
  });
  if(result.canceled||!result.filePaths[0])return null;
  const selected=await fileAccess.selectedFile(result.filePaths[0]);
  await mediaAccess.allowMedia(selected);
  return selected;
});

if(studioAi){
 handleMain('studio-ai:list-profiles',()=>studioAi.listProfiles());
 handleMain('studio-ai:save-profile',(_event,input)=>studioAi.saveProfile(input));
 handleMain('studio-ai:delete-profile',(_event,id)=>studioAi.deleteProfile(id));
 handleMain('studio-ai:discover-models',(_event,input)=>studioAi.discoverModels(input));
 handleMain('studio-ai:test-profile',(_event,id)=>studioAi.testProfile(id));
 handleMain('studio-ai:run',(event,input)=>studioAi.run(input,progress=>{
  if(trustedSender(event,mainWindow,expectedRendererUrl))event.sender.send('studio-ai:progress',progress);
 }));
 handleMain('studio-ai:cancel',(_event,id)=>studioAi.cancel(id));
}

handleMain('studio-assets:list',()=>{if(!isStudio)throw Error('素材库仅在 Studio 中可用');return studioAssets.list();});
handleMain('studio-assets:import',(_event,payload)=>{if(!isStudio)throw Error('素材库仅在 Studio 中可用');return studioAssets.importFile(payload?.path);});
handleMain('studio-assets:read',(_event,payload)=>{if(!isStudio)throw Error('素材库仅在 Studio 中可用');return studioAssets.read(payload?.id);});
handleMain('studio-assets:remove',(_event,payload)=>{if(!isStudio)throw Error('素材库仅在 Studio 中可用');return studioAssets.remove(payload?.id);});

handleMain('dialog:open-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, { title: '打开文件夹', properties: ['openDirectory'] });
  return result.canceled||!result.filePaths[0]?null:fileAccess.selectedFolder(result.filePaths[0]);
});

handleMain('dialog:save-as', async (_event, suggestedName = '未命名.md') => {
  const extension = path.extname(suggestedName).toLowerCase();
  const primaryFilter = extension === '.docx'
    ? { name: 'Word 文档', extensions: ['docx'] }
    : extension === '.xlsx'
      ? { name: 'Excel 工作簿', extensions: ['xlsx'] }
      : extension === '.pdf'
        ? { name: 'PDF 文档', extensions: ['pdf'] }
        : extension === '.html'
          ? { name: 'HTML 网页', extensions: ['html'] }
          : extension === '.rtf'
            ? { name: '富文本文档', extensions: ['rtf'] }
            : extension === '.csv'
              ? { name: 'CSV 表格', extensions: ['csv'] }
              : extension === '.md'
                ? { name: 'Markdown', extensions: ['md'] }
          : extension === '.json'
        ? { name: 'JSON', extensions: ['json'] }
        : extension === '.txt'
          ? { name: '文本文件', extensions: ['txt'] }
          : extension === '.excalidraw'
            ? { name: 'Excalidraw 白板', extensions: ['excalidraw'] }
            : ['.mindmap', '.smm'].includes(extension)
              ? { name: '轻阅思维导图', extensions: ['mindmap', 'smm'] }
              : extension === '.xmind'
                ? { name: 'XMind 思维导图', extensions: ['xmind'] }
                : ['.png', '.jpg', '.jpeg'].includes(extension)
                  ? { name: '图片', extensions: [extension.slice(1)] }
                  : { name: 'Markdown', extensions: ['md'] };
  const result = await dialog.showSaveDialog(mainWindow, {
    title: '另存为',
    defaultPath: suggestedName,
    filters: [
      primaryFilter,
      { name: '所有文件', extensions: ['*'] },
    ],
  });
  return result.canceled||!result.filePath?null:fileAccess.saveSelection(result.filePath);
});

handleMain('file:read', async (_event, input) => {
  const filePath = typeof input === 'string' ? input : input.path;
  const allowLarge = typeof input === 'object' && Boolean(input.allowLarge);
  const resolved=await fileAccess.read(filePath);
  const stats=await fsp.stat(resolved);
  if(!stats.isFile())throw Error('所选路径不是文件。');
  const limit = allowLarge && !isLite ? 256 : 32;
  if (stats.size > limit * 1024 * 1024) throw new Error(`文件超过 ${limit} MB，为避免卡顿暂不打开。`);
  const buffer = await fsp.readFile(resolved);
  if(buffer.length>limit*1024*1024)throw new Error('文件读取期间超过容量限制，请重新打开');
  const afterRead=await fsp.stat(resolved);
  if(afterRead.size!==buffer.length||afterRead.mtimeMs!==stats.mtimeMs||afterRead.ino!==stats.ino)throw new Error('文件读取期间已变化，请重试');
  const decoded=decodeText(buffer);
  await fileAccess.opened(resolved);await mediaAccess.allowDocument(resolved);
  const { splitEmbeddedAssets } = await import('./embedded-assets.mjs');
  const bodySize = /\.(md|markdown|mdown|mkd|mdx)$/i.test(resolved) ? Buffer.byteLength(splitEmbeddedAssets(decoded.content).body) : stats.size;
  return {
    path: resolved,
    name: path.basename(resolved),
    content: decoded.content,
    encoding: decoded.encoding,
    size: stats.size,
    modifiedAt: afterRead.mtimeMs,
    revision: digest(buffer),
    largeMode: bodySize > 8 * 1024 * 1024,
  };
});

handleMain('file:write', async (_event, payload) => {
  const resolved=await fileAccess.write(payload.path);
  if(typeof payload.content!=='string'||Buffer.byteLength(payload.content)>256*1024*1024)throw Error('文档保存超限');
  const result=await writeVersioned(resolved,encodeText(payload.content,payload.encoding||'utf8'),payload.expectedRevision);
  await fileAccess.written(resolved,true);await mediaAccess.allowDocument(resolved);
  return result;
});

handleMain('file:stat', async (_event, filePath) => {
  const resolved=await fileAccess.read(filePath);
  const stats=await fsp.stat(resolved);
  if(stats.isFile())await mediaAccess.allowMedia(resolved);
  return { path: resolved, name: path.basename(resolved), size: stats.size, modifiedAt: stats.mtimeMs, isFile: stats.isFile() };
});

handleMain('file:read-binary', async (_event, filePath) => {
  const resolved=await fileAccess.read(filePath);
  const stats=await fsp.stat(resolved);
  if(!stats.isFile())throw Error('所选路径不是文件。');
  if (stats.size > 64 * 1024 * 1024) throw new Error('二进制文件超过 64 MB，为避免内存溢出暂不载入编辑器。');
  return new Uint8Array(await fsp.readFile(resolved));
});

handleMain('file:write-binary', async (_event, payload) => {
  const resolved=await fileAccess.write(payload.path);
  const bytes=Buffer.from(payload.data);
  if(bytes.length>64*1024*1024)throw Error('二进制导出超过容量限制');
  const result=await writeVersioned(resolved,bytes);await fileAccess.written(resolved,false);return result;
});

handleMain('file:read-document-image', async (_event, payload) => {
  const doc=await fileAccess.read(payload.documentPath);
  const root = path.dirname(doc);
  const reference = decodeURIComponent(payload.reference);
  if (!/^[^:?#]+\.assets[\\/]/i.test(reference) || path.isAbsolute(reference)) throw new Error('仅支持迁移文档相对 .assets 图片');
  const candidate = path.resolve(root, reference);
  if (!inside(root,candidate)) throw new Error('图片资源路径不安全');
  const source = await fsp.realpath(candidate);
  const relative = path.relative(root, source);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative) || !/\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(source)) throw new Error('图片资源路径不安全');
  const stat = await fsp.stat(source);
  if (!stat.isFile() || stat.size > 6 * 1024 * 1024) throw new Error('图片超过 6 MiB 或无效');
  return new Uint8Array(await fsp.readFile(source));
});

handleMain('file:attach', async (_event, payload) => {
  const source=await fileAccess.read(payload.source);
  const documentPath=await fileAccess.read(payload.documentPath);
  await fileAccess.write(documentPath);
  const stats = await fsp.stat(source);
  if (!stats.isFile()) throw new Error('附件来源不是文件。');
  if (stats.size > 128 * 1024 * 1024) throw new Error('附件超过 128 MB，请手动复制后再插入链接。');
  const stem = path.basename(documentPath, path.extname(documentPath));
  const assetDirectory = path.join(path.dirname(documentPath), `${stem}.assets`);
  await fsp.mkdir(assetDirectory,{recursive:true});
  const realRoot=await fsp.realpath(path.dirname(documentPath)),realAssets=await fsp.realpath(assetDirectory);
  if(path.relative(path.join(realRoot,path.basename(assetDirectory)),realAssets)!==''||!(await fsp.lstat(assetDirectory)).isDirectory())throw Error('附件目录不能是链接或重定向目录');
  const extension = path.extname(source);
  const base = path.basename(source, extension).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || 'attachment';
  let destination = path.join(assetDirectory, `${base}${extension}`);
  let suffix = 2;
  while(true){
    try{await fsp.copyFile(source,destination,fs.constants.COPYFILE_EXCL);break;}
    catch(error){
      if(error.code!=='EEXIST'||suffix>10000)throw error;
      destination=path.join(assetDirectory,base+'-'+(suffix++)+extension);
    }
  }
  return { path: destination, name: path.basename(destination), relative: `${stem}.assets/${path.basename(destination)}` };
});

handleMain('office:read-docx', async (_event, filePath) => {
  const source=await fileAccess.read(filePath);return office().readDocx(source);
});

handleMain('office:write-docx', async (_event, payload) => {
  if((payload.publication!==undefined||payload.pageLayout!==undefined)&&!isStudio)throw Error('专业出版和页面排版仅在 Studio 可用');
  const target=await fileAccess.write(payload.path),result=await office().writeDocx(target,payload.blocks,payload.publication,payload.expectedRevision,payload.pageLayout);await fileAccess.written(target,true);return result;
});

handleMain('office:read-xlsx', async (_event, filePath) => {
  const source=await fileAccess.read(filePath);return office().readXlsx(source);
});

handleMain('office:write-xlsx', async (_event, payload) => {
  const source=await fileAccess.read(payload.sourcePath),target=await fileAccess.write(payload.path),result=await office().writeXlsx(target,source,payload.changes,payload.expectedRevision);await fileAccess.written(target,true);return result;
});

handleMain('workspace:tree',async(_event,root)=>workspace.walk(await fileAccess.folder(root)));
handleMain('workspace:search',async(_event,payload)=>workspace.searchFolder(
  await fileAccess.folder(payload.root), payload.query, payload.matchCase,
  isLite ? undefined : (filePath, query, matchCase, limit) => office().searchOffice(filePath, query, matchCase, limit),
));
handleMain('workspace:replace',async(_event,payload)=>workspace.replaceFolder(await fileAccess.folder(payload.root), payload.search, payload.replacement, payload.matchCase));
handleMain('session:save', (_event, payload) => {
  // A close-time flush must finish after, not race with, the debounced autosave.
  sessionWriteQueue = sessionWriteQueue.catch(() => undefined).then(() => workspace.saveSession(app.getPath('userData'), payload));
  return sessionWriteQueue;
});
async function authorizeSessionMedia(session) {
  const recovered=await fileAccess.recover(session,p=>mediaAccess.allowDocument(p));
  return recovered;
}
handleMain('session:load', async () => {
  await sessionWriteQueue.catch(()=>undefined);
  const original=await workspace.loadSession(app.getPath('userData'));const result=await authorizeSessionMedia(original);
  if(result?.fileGrantRecoveryWarning)await workspace.archiveSession(app.getPath('userData'));
  return result;
});
handleMain('session:archive', () => {
  sessionWriteQueue = sessionWriteQueue.catch(()=>undefined).then(()=>workspace.archiveSession(app.getPath('userData')));
  return sessionWriteQueue;
});
handleMain('session:archived', async () => {
  await sessionWriteQueue.catch(()=>undefined);
  return authorizeSessionMedia(await workspace.loadArchivedSession(app.getPath('userData')));
});
handleMain('history:save', async (_event, payload) => {
 try{return await workspace.saveHistory(app.getPath('userData'), payload);}
 catch(error){
  if(error?.code)throw Error('未能保存本地历史记录。正文不会因此被覆盖，请先保存文档。');
  throw error;
 }
});
handleMain('history:list', (_event, identity) => workspace.listHistory(app.getPath('userData'), identity));
handleMain('history:read', (_event, payload) => workspace.readHistory(app.getPath('userData'), payload.identity, payload.file));

handleMain('export:html', async (_event, payload) => {
  const resolved=await fileAccess.write(payload.path);
  if(typeof payload.html!=='string'||Buffer.byteLength(payload.html)>48*1024*1024)throw Error('HTML 导出超限');
  const result=await writeVersioned(resolved,Buffer.from(payload.html,'utf8'));await fileAccess.written(resolved,false);return result;
});

handleMain('export:pdf', async (_event, payload) => {
  const resolved=await fileAccess.write(payload.path);
  if(payload.publication!==undefined&&!isStudio)throw Error('专业出版仅在 Studio 可用');
  const publication=payload.publication===undefined?null:(await import('./studio-publication.mjs')).normalizePublication(payload.publication);
  const html=staticPrintHtml(payload.html,Boolean(publication));
  const temporary=path.join(app.getPath('temp'),'qingyue-export-'+crypto.randomUUID()+'.html');
  await fsp.writeFile(temporary,html,{encoding:'utf8',flag:'wx'});
  let printWindow;
  try{
    printWindow=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,javascript:false,partition:'qy-print-'+crypto.randomUUID()}});
    printWindow.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    printWindow.webContents.on('will-navigate',event=>event.preventDefault());
    printWindow.webContents.on('will-redirect',event=>event.preventDefault());
    printWindow.webContents.on('will-attach-webview',event=>event.preventDefault());
    if(publication)printWindow.webContents.session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_details,callback)=>callback({cancel:true}));
    await printWindow.loadFile(temporary);
    const printOptions=publication?(await import('./studio-publication.mjs')).pdfPublicationOptions(publication):{printBackground:true,pageSize:'A4',margins:{top:.5,bottom:.5,left:.55,right:.55}};
    const buffer = await printWindow.webContents.printToPDF(printOptions);
    await writeVersioned(resolved,buffer);await fileAccess.written(resolved,false);
  } finally {
    if(printWindow&&!printWindow.isDestroyed())printWindow.destroy();
    await fsp.unlink(temporary).catch(() => undefined);
  }
  return { path: resolved, name: path.basename(resolved) };
});

handleMain('file:reveal',async(_event,filePath)=>shell.showItemInFolder(await fileAccess.read(filePath)));
// The raw drop-grant channel is not exposed to the renderer. The preload only
// calls it for a genuine native File with a nonempty webUtils path.
handleMain('file:grant-drop',async(_event,filePath)=>{
 const selected=await fileAccess.selectedFile(filePath);await mediaAccess.allowMedia(selected);return selected;
});
handleMain('file:open-linked',async(_event,payload)=>{
 await fileAccess.read(payload.documentPath);
 const candidate=payload.path;
 if(typeof candidate!=='string'||!path.isAbsolute(candidate)||!isSupported(candidate))throw Error('不支持的链接文件');
 const selected=await fileAccess.linkedFile(candidate,async actual=>{
  if(!isSupported(actual))throw Error('不支持的链接文件');
  const result=await dialog.showMessageBox(mainWindow,{type:'question',buttons:['打开文件','取消'],defaultId:1,cancelId:1,message:'允许打开链接指向的本地文件？',detail:actual});
  return result.response===0;
 });
 if(selected!==null&&!isSupported(selected))throw Error('不支持的链接文件');
 return selected;
});
handleMain('shell:open-external', (_event, url) => {
  if (/^(https?:|mailto:)/i.test(url)) return shell.openExternal(url);
  return false;
});
handleMain('window:set-fullscreen', (_event, enabled) => mainWindow.setFullScreen(Boolean(enabled)));
handleMain('window:get-fullscreen', () => mainWindow.isFullScreen());
handleMain('studio-tray:state',()=>studioTray?.state()??{supported:false,enabled:false});
handleMain('studio-tray:update',(_event,value)=>{
  if(!studioTray)throw Error('仅 Studio 支持系统托盘设置');
  return studioTray.update(value);
});
handleMain('studio-tray:quit',()=>{
  if(!studioTray?.state().supported)throw Error('当前版本不支持系统托盘');
  setImmediate(()=>studioTray.quit());
});
onMain('app:set-dirty', (_event, dirty) => { isDirty = Boolean(dirty); });
onMain('app:close-response', (_event, allow) => {
  if (allow) {
    allowClose = true;
    mainWindow.close();
  }else studioTray?.cancelClose();
});
handleMain('registry:status', () => isStudio ? {registered:false} : getAssociationStatus(executablePath()));
handleMain('registry:register', async () => {
  if(isStudio)throw new Error('Studio 预览版暂不注册文件关联');
  if (!app.isPackaged) throw new Error('请先生成便携版或安装版，再注册文件关联。');
  return registerFileAssociations(executablePath());
});
handleMain('registry:unregister', () => {if(isStudio)throw new Error('Studio 开发版不操作文件关联');return unregisterFileAssociations(executablePath());});
handleMain('registry:open-default-apps', () => shell.openExternal('ms-settings:defaultapps'));
handleMain('update:state', () => publicUpdateState());
handleMain('update:check', async () => {
  const updater = installedUpdater();
  publishUpdateState({ status: 'checking', percent: 0, message: '正在检查更新…' });
  await updater.checkForUpdates();
  return publicUpdateState();
});
handleMain('update:download', async () => {
  const updater = installedUpdater();
  publishUpdateState({ status: 'downloading', percent: 0, message: '正在准备增量下载…' });
  await updater.downloadUpdate();
  return publicUpdateState();
});
handleMain('update:install', () => {
  if (updateState.status !== 'ready') throw new Error('更新尚未下载完成。');
  allowClose = true;
  installedUpdater().quitAndInstall(false, true);
  return true;
});
handleMain('app:info', () => ({
  version: app.getVersion(),
  packaged: app.isPackaged,
  executablePath: executablePath(),
  portable: isPortableRuntime,
  updateCapable: canUseInstalledUpdater(),
  updateChannel,
  installationDirectory: path.dirname(process.execPath),
  userDataDirectory: app.getPath('userData'),
}));

module.exports = { extractFilePaths, decodeText, encodeText };
