// Studio-only source binding. Standard Markdown reference definitions are invisible
// in reading mode even when HTML is disabled. They never point at a network URL.
// The snapshot and the reference definition are in the same Markdown document and
// are replaced together in one editor transaction.
import {mindMapSnapshot} from './studio-spec.mjs';
const PREFIX='qy-studio-scene-';
const RECORD=/^\[(qy-studio-scene-[a-f0-9]{32})\]: #qy-studio-scene-v1-([A-Za-z0-9_-]+)$/;
const ID=/^qy-studio-scene-[a-f0-9]{32}$/;
const IMAGE=/^!\[白板快照\]\[qy-image-[a-f0-9]{64}\]$/;
const MAX_RECORD=192*1024,MAX_ENCODED=Math.ceil(MAX_RECORD/3)*4,MAX_DOCUMENT=1024*1024,MAX_SCENES=8;
const utf8=new TextEncoder(), decoder=new TextDecoder('utf-8',{fatal:true});
const normal=s=>s.replace(/\r\n?/g,'\n');
const valid=(condition,message)=>{if(!condition)throw Error(message);};
const plainObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const forbidden=new Set(['__proto__','prototype','constructor']);
const empty=v=>v==null||v===false||v===''||Array.isArray(v)&&v.length===0||plainObject(v)&&Object.keys(v).length===0;
const remote=/\b(?:https?:|file:|javascript:|vbscript:|data:|blob:)|url\s*\(|@import|<\s*\/?\s*(?:script|iframe|object|embed|img|svg|link|style)\b/i;
function cloneJson(input){
  const json=JSON.stringify(input);
  valid(typeof json==='string'&&utf8.encode(json).length<=MAX_RECORD,'可编辑场景超过 192 KiB，请拆分，或仅插入展示快照');
  return JSON.parse(json);
}
function validateTree(value,{mindmap=false}={}){
  let count=0;
  function walk(v,depth,key=''){
    valid(++count<=55000&&depth<=64,'场景结构过深或过于复杂');
    if(v===null||typeof v==='boolean')return;
    if(typeof v==='number'){valid(Number.isFinite(v)&&Math.abs(v)<=1e15,'场景数值无效');return;}
    if(typeof v==='string'){
      valid(v.length<=32768&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v),'场景文字超限或含控制字符');
      // Text on Excalidraw's canvas is plain text. Mind-map extensions may
      // interpret markup; do not restore HTML or encoded markup in v1.
      if(mindmap){valid(!/[<>]|&(?:#\d+|#x[\da-f]+|lt|gt);/i.test(v)&&!remote.test(v),'导图包含 HTML、外部资源或不支持的富文本');}
      else if(!['text','originalText'].includes(key))valid(!remote.test(v),'白板包含外部资源或不安全的样式');
      return;
    }
    valid(Array.isArray(v)||plainObject(v),'场景数据类型无效');
    if(Array.isArray(v)){valid(v.length<=10000,'场景数组超限');for(const item of v)walk(item,depth+1,key);return;}
    for(const [k,item] of Object.entries(v)){
      valid(!forbidden.has(k)&&k.length<=128,'场景包含不允许的字段');
      if(/^(?:href|src|url|link|links|hyperlink|hyperlinkTitle|image|imageTitle|imageSize|imageUrl|attachment|attachments|note|notes|icon|icons|richText|html|customData|embed|embeddable|iframe|dataURL)$/i.test(k))
        valid(empty(item),'场景包含不支持的外链、媒体、富文本或扩展数据：'+k);
      walk(item,depth+1,k);
    }
  }
  walk(value,0);
}
function pngFile(id,file){
  valid(plainObject(file)&&file.id===id&&file.mimeType==='image/png','可编辑白板暂仅支持内嵌 PNG 图片');
  const m=typeof file.dataURL==='string'&&/^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(file.dataURL);
  valid(m&&m[1].length%4===0&&m[1].length<=MAX_ENCODED,'内嵌 PNG 格式或大小无效');
  const bytes=atob(m[1].slice(0,48));
  const u=i=>bytes.charCodeAt(i),n=i=>u(i)*16777216+u(i+1)*65536+u(i+2)*256+u(i+3);
  valid(bytes.length>=24&&[137,80,78,71,13,10,26,10].every((x,i)=>u(i)===x)&&bytes.slice(12,16)==='IHDR','PNG 文件头无效');
  const width=n(16),height=n(20);valid(width>0&&height>0&&width<=4096&&height<=4096&&width*height<=8000000,'白板 PNG 像素超限');
  return {id,mimeType:'image/png',dataURL:file.dataURL,created:Number.isFinite(file.created)?file.created:0,...(Number.isFinite(file.lastRetrieved)?{lastRetrieved:file.lastRetrieved}:{})};
}

const mapTextFields=new Set(['uid','text','fontFamily','fontWeight','fontStyle','textDecoration','textAlign','shape','lineStyle','lineDasharray','borderDasharray','color','fillColor','borderColor','lineColor','gradientStyle','startColor','endColor','gradientDir','nodeType','dir']);
const mapNumberFields=new Set(['fontSize','borderWidth','borderRadius','lineWidth','paddingX','paddingY','customTextWidth','customLeft','customTop','imgWidth','imgHeight','marginX','marginY']);
const mapBoolFields=new Set(['expand','isActive','richText','resetRichText','isRoot','gradient','isGeneralization','needUpdate']);
const mapUnsupported=new Set(['image','imageTitle','imageSize','icon','icons','hyperlink','hyperlinkTitle','note','tag','generalization','attachment','attachments','associativeLineTargets','associativeLineTargetControlOffsets','associativeLinePoint','associativeLineText','customData']);
function validateMindMapData(data){
  for(const [key,value] of Object.entries(data)){
    if(mapUnsupported.has(key)){valid(empty(value),'导图含不支持的扩展属性：'+key);continue;}
    if(mapBoolFields.has(key)){valid(value==null||typeof value==='boolean','导图布尔属性无效：'+key);if(key==='richText')valid(!value,'富文本导图暂不支持可编辑封装');continue;}
    if(mapNumberFields.has(key)){valid(value==null||typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=100000,'导图数值属性无效：'+key);continue;}
    if(mapTextFields.has(key)){
      if(key==='text')continue;
      if(key==='dir'){valid(value==null||value==='left'||value==='right','导图节点方向无效');continue;}
      // CSS-bearing values must be plain safe property tokens, never a CSS
      // declaration, URL, function with arbitrary text, or escaped sequence.
      if(value==null)continue;
      if(typeof value==='number'&&['fontWeight','lineDasharray','borderDasharray'].includes(key)){valid(Number.isFinite(value),'导图样式数值无效');continue;}
      valid(typeof value==='string'&&value.length<=256&&!/[\\;:{}<>@]/.test(value)&&!remote.test(value)&&!value.includes('//'),'导图样式属性无效：'+key);
      if(/[()]/.test(value))valid(/^rgba?\(\s*[\d.,%\s]+\)$/i.test(value),'导图样式函数无效：'+key);
      continue;
    }
    valid(empty(value),'导图包含未知属性：'+key+'；请仅插入快照');
  }
}

export function normalizeScene(kind,input){
  // Select explicitly supported source fields before JSON cloning. App state
  // may contain live collaborators, tool instances, and other runtime data.
  if(kind==='whiteboard'){
    valid(plainObject(input)&&Array.isArray(input.elements),'白板场景无效');
    const state=input.appState||{},appState={viewBackgroundColor:typeof state.viewBackgroundColor==='string'?state.viewBackgroundColor:'#ffffff'};
    for(const key of ['gridSize','gridStep','gridModeEnabled'])if(state[key]!==undefined)appState[key]=state[key];
    const elements=cloneJson(input.elements.filter(e=>!e?.isDeleted));
    valid(elements.length>0&&elements.length<=500,'白板须包含 1–500 个可见元素');
    const types=new Set(['rectangle','ellipse','diamond','arrow','line','freedraw','text','image','frame']);
    const ids=new Set(),files=Object.create(null),fileIds=new Set();
    for(const element of elements){
      valid(plainObject(element)&&types.has(element.type)&&typeof element.id==='string'&&element.id.length>0&&element.id.length<=128&&!forbidden.has(element.id)&&!ids.has(element.id),'白板包含不支持的元素或重复 ID');
      ids.add(element.id);
      for(const key of ['x','y','width','height','angle'])valid(Number.isFinite(element[key])&&Math.abs(element[key])<=1e7,'白板元素坐标或尺寸无效');
      if(element.points!==undefined)valid(Array.isArray(element.points)&&element.points.length<=5000,'白板路径点数超限');
      if(element.type==='image'){valid(typeof element.fileId==='string'&&element.fileId.length<=128&&!forbidden.has(element.fileId),'白板图片 ID 无效');fileIds.add(element.fileId);}
    }
    validateTree(elements);validateTree(appState);
    for(const id of fileIds){valid(Object.hasOwn(input.files||{},id),'白板缺少内嵌图片');files[id]=pngFile(id,input.files[id]);}
    return cloneJson({type:'excalidraw',version:2,source:'qingyue',elements,appState,files});
  }
  if(kind==='mindmap'){
    const root=cloneJson(input?.root||input);
    let count=0;
    function visit(node,depth){
      valid(plainObject(node)&&plainObject(node.data)&&depth<=50&&++count<=500,'导图须为最多 500 节点、50 层的树');
      // simple-mind-map 0.14.0-fix.3 getData() adds a version at the
      // root and may copy the transient inserting flag for new nodes.
      for(const [key,value] of Object.entries(node)){
        if(key==='data'||key==='children')continue;
        if(key==='smmVersion'&&depth===0){valid(typeof value==='string'&&/^\d+\.\d+\.\d+(?:-[a-z0-9.-]{1,32})?$/i.test(value),'导图库版本标记无效');delete node[key];continue;}
        if(key==='inserting'){valid(typeof value==='boolean','导图编辑状态无效');delete node[key];continue;}
        throw Error('导图存在不支持的节点扩展：'+key+'；请仅插入快照');
      }
      valid(typeof node.data.text==='string'&&node.data.text.length<=4000,'导图节点文字无效');
      validateMindMapData(node.data);
      valid(node.children===undefined||Array.isArray(node.children),'导图子节点无效');
      for(const child of node.children||[])visit(child,depth+1);
    }
    visit(root,0);validateTree(root,{mindmap:true});return root;
  }
  throw Error('未知可编辑场景类型');
}
function encode(text){
  const bytes=utf8.encode(text);valid(bytes.length<=MAX_RECORD,'可编辑场景超过 192 KiB，请拆分，或仅插入快照');
  let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function decode(payload){
  valid(payload.length>0&&payload.length<=MAX_ENCODED,'场景数据超限');
  const base64=payload.replace(/-/g,'+').replace(/_/g,'/');
  const binary=atob(base64+'='.repeat((4-base64.length%4)%4));
  valid(binary.length<=MAX_RECORD,'场景数据超限');
  return JSON.parse(decoder.decode(Uint8Array.from(binary,c=>c.charCodeAt(0))));
}
export function sceneId(){return PREFIX+crypto.randomUUID().replace(/-/g,'');}

// The full distribution registers RichText globally and converts every plain
// node to richText:true during construction. Use only the reviewed plain-text
// editor plugins for bound scenes. Constructor reads pluginList synchronously;
// restore the original static list in finally, including constructor failures.
// The instance's destroy() safely checks which registered plugins actually exist.
export function createPlainMindMap(MindMap,options){
  const all=MindMap.pluginList;
  valid(Array.isArray(all)&&all.some(p=>p.instanceName==='richText'),'导图引擎插件结构已变化，无法安全启动可编辑模式');
  const allowed=new Set(['drag','select','keyboardNavigation']);
  try{
    MindMap.pluginList=all.filter(plugin=>allowed.has(plugin.instanceName));
    return new MindMap(options);
  }finally{MindMap.pluginList=all;}
}

export function encodeScene(kind,id,input,snapshot){
  valid(ID.test(id),'场景标识无效');
  valid(typeof snapshot==='string'&&snapshot===normal(snapshot)&&snapshot.length<=MAX_RECORD,'展示快照格式无效或超限');
  const source=normalizeScene(kind,input);
  if(kind==='whiteboard')valid(IMAGE.test(snapshot),'白板必须绑定已内嵌的标准图片引用');
  if(kind==='mindmap')valid(mindMapSnapshot(source).markdown===snapshot,'导图快照与源场景不一致');
  const payload=encode(JSON.stringify({version:1,kind,source,snapshot}));
  return {id,kind,source,snapshot,definition:'['+id+']: #qy-studio-scene-v1-'+payload,snippet:snapshot+'\n\n['+id+']: #qy-studio-scene-v1-'+payload};
}
// Find only definitions that are outside all rendered Markdown tokens and
// immediately follow one closed top-level snapshot. Definitions in fenced
// examples or arbitrary links can never launch the creative editor.
export function sceneCandidates(source,tokens){
  source=normal(source);if(source.length>MAX_DOCUMENT||!source.includes('['+PREFIX))return [];
  const lines=source.split('\n'),result=[],top=tokens.filter(t=>t.level===0&&t.map&&(t.type==='fence'||t.type==='paragraph_open'));
  const byEnd=new Map(top.map(t=>[t.map[1],t]));
  for(let line=0;line<lines.length;line++){
    if(!lines[line].startsWith('['+PREFIX))continue;
    const match=RECORD.exec(lines[line]);if(!match)continue;
    // Reject definitions that are part of a mapped block (e.g. a code fence).
    if(tokens.some(t=>t.map&&t.map[0]<=line&&line<t.map[1]))continue;
    if(line<2||lines[line-1].trim()!=='')continue;
    const token=byEnd.get(line-1);
    if(!token)continue;
    const start=token.map[0],snapshot=lines.slice(start,line-1).join('\n');
    const kind=token.type==='paragraph_open'&&IMAGE.test(snapshot)?'whiteboard':token.type==='fence'&&token.info?.trim()==='graph'?'mindmap':null;
    if(!kind)continue;
    result.push({id:match[1],payload:match[2],kind,startLine:start+1,endLine:line+1,snapshot,original:lines.slice(start,line+1).join('\n')});
  }
  return result;
}
export function sceneBindings(source,tokens){
  const candidates=sceneCandidates(source,tokens),counts=new Map();
  for(const item of candidates)counts.set(item.id,(counts.get(item.id)||0)+1);
  if(candidates.length>MAX_SCENES)return [];
  const bindings=[];
  for(const item of candidates){
    if(counts.get(item.id)!==1)continue;
    try{
      const record=decode(item.payload);
      valid(plainObject(record)&&record.version===1&&record.kind===item.kind&&record.snapshot===item.snapshot,'快照绑定已变化');
      const data=normalizeScene(record.kind,record.source);
      if(item.kind==='mindmap')valid(mindMapSnapshot(data).markdown===item.snapshot,'源导图与展示快照不一致');
      bindings.push({...item,source:data});
    }catch{/* Invalid scenes remain ordinary readable snapshots; never auto-load. */}
  }
  return bindings;
}
// Called after the normal arrangeDocument append validation or during a
// precise replacement. Other existing bindings must remain intact.
export function verifySceneWrite(before,after,parse,id,oldBinding){
  valid(utf8.encode(after).length<=MAX_DOCUMENT,'含源场景的正文超过 1 MiB，请拆分或仅插入快照');
  const previous=sceneBindings(before,parse(before)),next=sceneBindings(after,parse(after));
  const candidates=sceneCandidates(after,parse(after));
  valid(candidates.length<=MAX_SCENES,'每篇文档最多 8 个可编辑创作场景');
  valid(next.some(b=>b.id===id),'快照与源场景绑定校验失败，未修改原文');
  for(const binding of previous){
    if(binding.id===id&&oldBinding)continue;
    valid(next.some(b=>b.id===binding.id&&b.original===binding.original),'操作会破坏其他创作场景，已取消');
  }
  valid(next.length===previous.length+(oldBinding?0:1),'可编辑场景数量发生意外变化');
  return next.find(b=>b.id===id);
}
