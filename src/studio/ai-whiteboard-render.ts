import {prepareImage} from '../assets/images';
import {normalizeScene} from './scenes.mjs';
import {applyAiWhiteboard,encodeAiWhiteboard} from './ai-whiteboard.mjs';

export async function renderAiWhiteboardSnapshot(api:typeof import('@excalidraw/excalidraw'),data:any,assertCurrent:()=>void){
 const blob=await api.exportToBlob({elements:data.elements,appState:{...data.appState,exportBackground:true,exportEmbedScene:false,exportWithDarkMode:false},files:data.files,mimeType:'image/png',maxWidthOrHeight:1920});
 assertCurrent();
 const asset=await prepareImage(new Uint8Array(await blob.arrayBuffer()),'白板快照.png','balanced');
 assertCurrent();
 return asset;
}

export async function prepareAiWhiteboard(binding:{id:string;original:string;source:unknown},commands:unknown,assertCurrent:()=>void){
 const w=window as Window&{EXCALIDRAW_ASSET_PATH?:string};
 w.EXCALIDRAW_ASSET_PATH=new URL('./whiteboard/',document.baseURI).href;
 const api=await import('@excalidraw/excalidraw');
 assertCurrent();
 const result=applyAiWhiteboard(binding.source,commands,api.convertToExcalidrawElements);
 if(!result.detail.length)return {source:binding.original,detail:[],removals:0,disconnects:0};
 let data=result.data;
 if(result.dirtyText.size){
  const measured=new Map(api.restoreElements(data.elements,null,{refreshDimensions:true}).map(e=>[e.id,e] as const));
  const source=data.elements.map((e:any)=>{
   if(!result.dirtyText.has(e.id))return e;
   const m=measured.get(e.id);
   if(!m||m.type!=='text'||m.originalText!==e.originalText||!Number.isFinite(m.width)||!Number.isFinite(m.height))
    throw Error('不能可靠调整这个白板标签，原件未修改。');
   if(e.containerId){
    const box=data.elements.find((el:any)=>el.id===e.containerId);
    if(!box||m.height>box.height+1||m.width>box.width+1)throw Error('这段文字放不进原形状，请缩短文字。');
   }
   return {...e,text:m.text,x:m.x,y:m.y,width:m.width,height:m.height};
  });
  data=normalizeScene('whiteboard',{...data,elements:source});
 }
 const asset=await renderAiWhiteboardSnapshot(api,data,assertCurrent);
 return {source:encodeAiWhiteboard(binding,data,asset.id),asset,detail:result.detail,removals:result.removals,disconnects:result.disconnects};
}
