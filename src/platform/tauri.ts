// Same typed frontend contract as the Electron preload; no Node or shell exposed.
type NativeEvent<T>={payload:T};
type TauriApi={core:{invoke<T>(cmd:string,args?:Record<string,unknown>):Promise<T>};event:{listen<T>(name:string,callback:(e:NativeEvent<T>)=>void):Promise<()=>void>}};
declare global { interface Window {__TAURI__?:TauriApi; qingyueNative?:{drop(handler:(paths:string[],x:number,y:number)=>void):void;importLegacy():Promise<boolean>;reportReady(opened:boolean):Promise<void>;reportFailure():Promise<void>;readLocalImage(path:string):Promise<string>;cleanupAssociations():Promise<{removed:number}>;reportFirstDocument(opened:boolean):Promise<void>};} }
export async function installTauriBridge(){
  const tauri=window.__TAURI__;if(!tauri)throw new Error('Tauri Runtime 未初始化');
  const call=<T>(op:string,payload:unknown=null)=>tauri.core.invoke<T>('qingyue_command',{op,payload}).catch(error=>{throw new Error(String(error));});
  const listeners:Promise<unknown>[]=[];
  const event=<T>(name:string,callback:(value:T)=>void)=>{
    let disposed=false,remove:(()=>void)|undefined;
    const pending=tauri.event.listen<T>(name,e=>callback(e.payload)).then(fn=>{remove=fn;if(disposed)fn();});
    listeners.push(pending);return ()=>{disposed=true;remove?.();};
  };
  const binary=async (op:string,payload:unknown)=>Uint8Array.from(atob(await call<string>(op,payload)),c=>c.charCodeAt(0));
  const encodeBinary=(bytes:Uint8Array)=>{const parts:string[]=[];for(let i=0;i<bytes.length;i+=0x8000)parts.push(String.fromCharCode(...bytes.subarray(i,i+0x8000)));return btoa(parts.join(''));};
  const unsupported=()=>Promise.reject(new Error('Lite 不包含 Office 功能'));
  const studioUnsupported=()=>Promise.reject(new Error('素材库仅在 Studio 中可用'));
  const api:Window['qingyue']={
    takeStartupFiles:async()=>{await Promise.all(listeners);return call('startup_files');},
    rendererReady:()=>call('renderer_ready'),
    archiveSession:()=>call('archive_session'),loadArchivedSession:()=>call('load_archived_session'),
    openDialog:()=>call('open_dialog'),openFolderDialog:()=>call('folder_dialog'),saveAsDialog:name=>call('save_dialog',name),
    openImageDialog:studioUnsupported,listStudioAssets:studioUnsupported,importStudioAsset:studioUnsupported,
    readStudioAsset:studioUnsupported,deleteStudioAsset:studioUnsupported,
    getPathForFile:async()=>'',readFile:path=>call('read_file',path),readLargeFile:path=>call('read_file',path),
    writeFile:p=>call('write_file',p),statFile:path=>call('stat_file',path),readBinary:path=>binary('read_binary',path),
    writeBinary:p=>call('write_binary',{path:p.path,data:encodeBinary(p.data)}),
    attachFile:p=>call('attach_file',p),readDocumentImage:p=>binary('read_document_image',p),
    readDocx:unsupported,writeDocx:unsupported,readXlsx:unsupported,writeXlsx:unsupported,
    loadTree:root=>call('load_tree',root),searchFolder:p=>call('search_folder',p),replaceFolder:p=>call('replace_folder',p),
    saveSession:p=>call('save_session',p),loadSession:()=>call('load_session'),
    saveHistory:p=>call('save_history',p),listHistory:p=>call('list_history',p),readHistory:p=>call('read_history',p),
    exportHtml:p=>call('export_html',p),exportPdf:p=>call('export_pdf',p),
    revealFile:p=>call('reveal_file',p),openExternal:p=>call('open_external',p),
    setFullscreen:p=>call('set_fullscreen',p),getFullscreen:()=>call('get_fullscreen'),
    setDirty:p=>{void call('set_dirty',p).catch(console.error);},respondToClose:p=>{void call('close_response',p).catch(console.error);},
    getAssociationStatus:()=>call('association_status'),registerAssociations:()=>call('association_register'),unregisterAssociations:()=>call('association_unregister'),openDefaultApps:()=>call('default_apps'),
    getAppInfo:()=>call('app_info'),getUpdateState:()=>call('update_state'),checkForUpdates:()=>call('update_state'),downloadUpdate:()=>call('update_state'),installUpdate:()=>Promise.resolve(false),
    onUpdateState:callback=>event('qy-update',callback),onOpenFiles:callback=>event('qy-open-files',callback),
    onRequestClose:callback=>event('qy-close-request',()=>callback()),onFullscreenChanged:callback=>event('qy-fullscreen',callback),
  };
  window.qingyue=api;
  window.qingyueNative={drop(handler){event<{paths:string[];x:number;y:number}>('qy-drop',p=>handler(p.paths,p.x,p.y));},importLegacy:()=>call('import_legacy'),reportReady:opened=>call('frontend_ready',opened),reportFailure:()=>call('frontend_failed'),readLocalImage:path=>call('read_local_image',path),cleanupAssociations:()=>call('association_cleanup'),reportFirstDocument:opened=>call('frontend_first_document',opened)};
}
