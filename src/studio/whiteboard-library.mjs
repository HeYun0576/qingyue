import {normalizeScene} from './scenes.mjs';

export const WHITEBOARD_LIBRARY_KEY='qingyue-studio-whiteboard-library-v1';
export const MAX_WHITEBOARD_LIBRARY_BYTES=2*1024*1024;
export const MAX_WHITEBOARD_LIBRARY_ITEMS=100;
const MAX_ELEMENTS=5000;
const utf8=new TextEncoder();
const forbiddenIds=new Set(['__proto__','prototype','constructor']);
const valid=(condition,message)=>{if(!condition)throw new Error(message);};
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);

function normalizeItems(items){
 valid(Array.isArray(items)&&items.length<=MAX_WHITEBOARD_LIBRARY_ITEMS,'白板自定义素材库最多支持 100 项');
 const ids=new Set();let elementCount=0;
 return items.map((item,index)=>{
  const label='第 '+(index+1)+' 项白板素材';
  valid(object(item),label+'格式无效');
  valid(typeof item.id==='string'&&item.id.length>0&&item.id.length<=128&&!/[\x00-\x1f\x7f]/.test(item.id)&&!forbiddenIds.has(item.id)&&!ids.has(item.id),label+'编号无效或重复');
  ids.add(item.id);
  valid(item.status==='published'||item.status==='unpublished',label+'状态无效');
  valid(Number.isSafeInteger(item.created)&&item.created>=0,label+'创建时间无效');
  valid(item.name===undefined||typeof item.name==='string'&&item.name.length<=200,label+'名称无效或超过 200 字符');
  valid(item.error===undefined||typeof item.error==='string'&&item.error.length<=1024,label+'状态说明无效');
  valid(Array.isArray(item.elements)&&item.elements.length>0&&item.elements.length<=500&&item.elements.every(element=>element&&!element.isDeleted),label+'须包含 1–500 个可见矢量元素');
  elementCount+=item.elements.length;
  valid(elementCount<=MAX_ELEMENTS,'白板自定义素材库最多支持 5000 个元素');
  // Match the supported offline scene fields without rebuilding Excalidraw
  // elements: ids, grouping, binding data, ordering and geometry are retained.
  const scene=normalizeScene('whiteboard',{elements:item.elements,appState:{},files:{}},{maxWhiteboardBytes:MAX_WHITEBOARD_LIBRARY_BYTES});
  return {id:item.id,status:item.status,created:item.created,
   ...(item.name===undefined?{}:{name:item.name}),
   ...(item.error===undefined?{}:{error:item.error}),elements:scene.elements};
 });
}

function encode(items){
 const normalized=normalizeItems(items),raw=JSON.stringify({version:1,items:normalized});
 valid(utf8.encode(raw).length<=MAX_WHITEBOARD_LIBRARY_BYTES,'白板自定义素材库超过 2 MiB，请减少素材或拆分复杂图形');
 return {items:normalized,raw};
}

function read(storage){
 let raw;
 try{raw=storage.getItem(WHITEBOARD_LIBRARY_KEY);}
 catch{throw new Error('无法读取白板自定义素材库；请检查本机存储权限。');}
 if(raw===null)return {items:[],raw:null};
 try{
  valid(typeof raw==='string'&&utf8.encode(raw).length<=MAX_WHITEBOARD_LIBRARY_BYTES,'存储内容超过 2 MiB');
  const data=JSON.parse(raw);
  valid(object(data)&&data.version===1,'不支持的素材库版本');
  return {items:normalizeItems(data.items),raw};
 }catch(error){
  throw new Error('白板自定义素材库损坏或不受支持，原数据未修改；请先备份后修复。'+(error instanceof Error?error.message:String(error)));
 }
}

export function loadWhiteboardLibrary(storage){return read(storage).items;}

export function saveWhiteboardLibrary(storage,items){
 // Validate the stored value first. An initialization callback must never
 // overwrite a corrupt or newer-version library with an empty array.
 const previous=read(storage),next=encode(items);
 if(previous.raw===next.raw||previous.raw===null&&next.items.length===0)return next.items;
 try{storage.setItem(WHITEBOARD_LIBRARY_KEY,next.raw);}
 catch{throw new Error('白板自定义素材未保存：本机存储空间不足或不可写，已有素材未修改。');}
 return next.items;
}

export function clearWhiteboardLibrary(storage){return saveWhiteboardLibrary(storage,[]);}
