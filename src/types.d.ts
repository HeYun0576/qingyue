interface OpenedFile {
  path: string;
  name: string;
  content: string;
  encoding: string;
  size: number;
  modifiedAt: number;
  revision?: string;
  largeMode?: boolean;
}

interface AssociationStatus {
  registered: boolean;
  executablePath?: string;
}

interface UpdateState {
  status: 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'current' | 'error';
  supported: boolean;
  channel: 'latest' | 'lite' | 'studio';
  version: string | null;
  percent: number;
  transferred: number;
  total: number;
  message: string;
  installDirectory: string;
}

interface OfficeFileBase {
  revision?:string;
  path: string;
  name: string;
  size: number;
  modifiedAt: number;
}

interface DocxFile extends OfficeFileBase {
  html: string;
  warnings: string[];
}

interface ExcelCellData {
  value: string;
  cachedFormulaResult?: string | null;
  style: { bold: boolean; italic: boolean; align: string; fill: string; color: string };
}

interface ExcelSheetData {
  name: string;
  rowCount: number;
  columnCount: number;
  truncated: boolean;
  chartDataTruncated?: boolean;
  widths: number[];
  rows: ExcelCellData[][];
}

interface XlsxFile extends OfficeFileBase {
  sheets: ExcelSheetData[];
}

interface StudioAssetRecord { id:string; name:string; mimeType:string; size:number; createdAt:number; }
interface StudioAiProfile {
  id: string;
  name: string;
  mode: 'local' | 'cloud';
  baseUrl: string;
  model: string;
  hasKey: boolean;
  keyStorage: 'none' | 'session' | 'secure';
  keyByteLength?: number;
}
interface StudioAiProfileInput {
  id?: string;
  name: string;
  mode: StudioAiProfile['mode'];
  baseUrl: string;
  model: string;
  apiKey?: string;
  clearKey?: boolean;
}
interface StudioAiProgress {requestId:string;phase:'connecting'|'receiving'|'retrying';}
interface Window {
  qingyue: {
    takeStartupFiles(): Promise<string[]>;
    rendererReady(): Promise<string[]>;
    archiveSession(): Promise<boolean>;
    loadArchivedSession(): Promise<unknown>;
    openDialog(): Promise<string | null>;
    openChartDataDialog?(): Promise<string | null>;
    openImageDialog(): Promise<string | null>;
    studioAiListProfiles?(): Promise<StudioAiProfile[]>;
    studioAiSaveProfile?(input:StudioAiProfileInput): Promise<StudioAiProfile>;
    studioAiDeleteProfile?(id:string): Promise<boolean>;
    studioAiDiscoverModels?(input:Pick<StudioAiProfileInput,'id'|'mode'|'baseUrl'|'apiKey'>): Promise<string[]>;
    studioAiTestProfile?(id:string): Promise<{ok:true}>;
    studioAiRun?(input:{profileId:string;requestId:string}&({intent:{prompt:string};context?:never;chat?:never;meeting?:never}|{context:unknown;chat?:never;meeting?:never;intent?:never}|{chat:{prompt:string;history:{role:'user'|'assistant';content:string}[]};context?:never;meeting?:never;intent?:never}|{meeting:{prompt:string};context?:never;chat?:never;intent?:never})): Promise<unknown>;
    studioAiCancel?(requestId:string): Promise<boolean>;
    onStudioAiProgress?(callback:(progress:StudioAiProgress)=>void):()=>void;
    listStudioAssets(): Promise<StudioAssetRecord[]>;
    importStudioAsset(filePath:string): Promise<StudioAssetRecord>;
    readStudioAsset(id:string): Promise<{id:string;name:string;mimeType:string;size:number;bytes:Uint8Array}>;
    deleteStudioAsset(id:string): Promise<boolean>;
    openFolderDialog(): Promise<string | null>;
    saveAsDialog(suggestedName: string): Promise<string | null>;
    getPathForFile(file: File): Promise<string>;
    openLinkedFile?(payload:{documentPath:string;path:string}):Promise<string|null>;
    readFile(filePath: string): Promise<OpenedFile>;
    readLargeFile(filePath: string): Promise<OpenedFile>;
    writeFile(payload: { path: string; content: string; encoding: string; expectedRevision?: string }): Promise<Partial<OpenedFile>>;
    statFile(filePath: string): Promise<{ path: string; name: string; size: number; modifiedAt: number; isFile: boolean }>;
    readBinary(filePath: string): Promise<Uint8Array>;
    writeBinary(payload: { path: string; data: Uint8Array }): Promise<{ path: string; name: string; size: number }>;
    readDocumentImage(payload: { documentPath: string; reference: string }): Promise<Uint8Array>;
    attachFile(payload: { source: string; documentPath: string }): Promise<{ path: string; name: string; relative: string }>;
    readDocx(filePath: string): Promise<DocxFile>;
    writeDocx(payload: { path: string; blocks: unknown[]; expectedRevision?:string; pageLayout?: import('./studio/pagination-plan.mjs').PagePreferences; publication?: import('../electron/studio-publication.mjs').PublicationSettings }): Promise<OfficeFileBase>;
    readXlsx(filePath: string): Promise<XlsxFile>;
    writeXlsx(payload: { path: string; sourcePath: string; expectedRevision?:string; changes: Array<{ sheetName: string; row: number; column: number; value: string }> }): Promise<OfficeFileBase>;
    loadTree(root: string): Promise<{ root: string; items: Array<{ type: 'file' | 'directory'; name: string; path: string; relative: string; depth: number }>; truncated: boolean }>;
    searchFolder(payload: { root: string; query: string; matchCase: boolean }): Promise<Array<{ path: string; relative: string; line: number; column: number; preview: string; matchKind?: 'text' | 'filename' | 'office'; officeKind?: 'docx' | 'xlsx'; sheetName?: string; row?: number; cellColumn?: number }>>;
    replaceFolder(payload: { root: string; search: string; replacement: string; matchCase: boolean }): Promise<{ changed: string[]; backupRoot: string | null; skipped?: {path:string;reason:string}[] }>;
    saveSession(payload: unknown): Promise<boolean>;
    loadSession(): Promise<unknown>;
    saveHistory(payload: { identity: string; name: string; content: string }): Promise<boolean>;
    listHistory(identity: string): Promise<Array<{ timestamp: number; name: string; file: string }>>;
    readHistory(payload: { identity: string; file: string }): Promise<{ timestamp: number; name: string; content: string }>;
    exportHtml(payload: { path: string; html: string }): Promise<{ path: string; name: string }>;
    exportPdf(payload: { path: string; html: string; publication?: import('../electron/studio-publication.mjs').PublicationSettings }): Promise<{ path: string; name: string }>;
    revealFile(filePath: string): Promise<void>;
    openExternal(url: string): Promise<void>;
    setFullscreen(enabled: boolean): Promise<void>;
    getFullscreen(): Promise<boolean>;
    getStudioTray?(): Promise<{supported:boolean;enabled:boolean}>;
    setStudioTray?(enabled:boolean): Promise<{supported:boolean;enabled:boolean}>;
    quitStudio?(): Promise<void>;
    setDirty(dirty: boolean): void;
    respondToClose(allow: boolean): void;
    getAssociationStatus(): Promise<AssociationStatus>;
    registerAssociations(): Promise<AssociationStatus>;
    unregisterAssociations(): Promise<AssociationStatus>;
    openDefaultApps(): Promise<void>;
    getAppInfo(): Promise<{ version: string; packaged: boolean; executablePath: string; portable: boolean; updateCapable: boolean; updateChannel: 'latest' | 'lite' | 'studio'; installationDirectory: string; userDataDirectory: string }>;
    getUpdateState(): Promise<UpdateState>;
    checkForUpdates(): Promise<UpdateState>;
    downloadUpdate(): Promise<UpdateState>;
    installUpdate(): Promise<boolean>;
    onUpdateState(callback: (state: UpdateState) => void): () => void;
    onOpenFiles(callback: (paths: string[]) => void): () => void;
    onRequestClose(callback: () => void): () => void;
    onFullscreenChanged(callback: (enabled: boolean) => void): () => void;
  };
}

declare module 'markdown-it-front-matter';
declare module 'markdown-it-task-lists';
declare module 'simple-mind-map/index.js';
declare module 'simple-mind-map/src/plugins/Drag.js';
declare module 'simple-mind-map/src/plugins/Select.js';
declare module 'simple-mind-map/src/plugins/KeyboardNavigation.js';
declare module 'simple-mind-map/src/parse/xmind.js';

declare const __TAURI_LITE__: boolean;
