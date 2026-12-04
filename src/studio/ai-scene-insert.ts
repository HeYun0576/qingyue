import {mindMapSnapshot} from './studio-spec.mjs';
import {encodeScene,normalizeScene,sceneId} from './scenes.mjs';
import {createWhiteboardAssetElements,WHITEBOARD_ASSETS} from './whiteboard-assets.mjs';
import {MINDMAP_LAYOUTS} from '../creative/mindmap-data.mjs';
import {renderAiWhiteboardSnapshot} from './ai-whiteboard-render';

export function studioAiBuiltinScenes(){
 return [
  ...WHITEBOARD_ASSETS.map(a=>({id:'editable-board-'+a.id,title:a.name,kind:'whiteboard' as const})),
  ...MINDMAP_LAYOUTS.map(([id,title])=>({id:'editable-map-'+id,title,kind:'mindmap' as const})),
 ];
}
export async function prepareAiBuiltinScene(ref:{id:string;title:string;kind:'whiteboard'|'mindmap'},mindMapStarter:(layout:string)=>unknown,assertCurrent:()=>void){
 const id=sceneId();
 if(ref.kind==='mindmap'){
  const selected=MINDMAP_LAYOUTS.find(([key,title])=>ref.id==='editable-map-'+key&&ref.title===title);
  if(!selected)throw Error('未找到这个内置导图布局。');
  const data=normalizeScene('mindmap',mindMapStarter(selected[0]));
  const snapshot=mindMapSnapshot(data).markdown;
  assertCurrent();
  return {id,source:encodeScene('mindmap',id,data,snapshot).snippet};
 }
 const selected=WHITEBOARD_ASSETS.find(x=>ref.id==='editable-board-'+x.id&&ref.title===x.name);
 if(!selected)throw Error('未找到这个内置白板素材。');
 const {api,assertReady}=await loadWhiteboardForAi(assertCurrent);
 const elements=createWhiteboardAssetElements(selected.id,api.convertToExcalidrawElements);
 const data=normalizeScene('whiteboard',{elements,appState:{viewBackgroundColor:'#ffffff'},files:{}});
 const asset=await renderAiWhiteboardSnapshot(api,data,assertReady);
 return {id,source:encodeScene('whiteboard',id,data,'![白板快照]['+asset.id+']').snippet,asset};
}
async function loadWhiteboardForAi(assertCurrent:()=>void){
 const w=window as Window&{EXCALIDRAW_ASSET_PATH?:string};
 w.EXCALIDRAW_ASSET_PATH=new URL('./whiteboard/',document.baseURI).href;
 const api=await import('@excalidraw/excalidraw');
 assertCurrent();return {api,assertReady:assertCurrent};
}
