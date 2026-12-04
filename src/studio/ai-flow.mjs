import {parseStructuredDiagram,structuredDiagramText} from './diagram-model.mjs';
import {validateMermaidSource} from '../renderer/diagram-guard.mjs';
import {readCompactFlow} from './ai-flow-compact.mjs';
import {diagramLabel,encodeDiagramLabel,decodeDiagramLabel} from './diagram-labels.mjs';

const shapes=[['rect','矩形'],['decision','判断'],['round','圆角'],['stadium','端点'],['circle','圆形'],['subroutine','子流程'],['database','数据库']];
const styles=[['-->','箭头'],['---','直线'],['-.->','虚线'],['==>','粗箭头']];
const directions=[['TD','从上到下'],['TB','从上到下（TB）'],['LR','从左到右'],['BT','从下到上'],['RL','从右到左']];
const id=/^[A-Za-z][A-Za-z0-9_]{0,30}$/u;
const findId=s=>/^[A-Za-z][A-Za-z0-9_]{0,30}/u.exec(s.trim())?.[0];
const splitEdge=/^(\s*)(.+?)\s+(-->|---|-\.->|==>)\s*(?:\|([^|]*)\|\s*)?(.+?)\s*$/u;
const choice=(options,value)=>options.some(([k])=>value===k);
const fail=s=>{throw Error(s);};
const edgeText={test:value=>value===''||diagramLabel.test(value)};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const clip=(s,n=135)=>String(s||'').trim().slice(0,n);
const field=(key,label,value,choices)=>({key,label,value,...(choices?{choices}:{})});
function read(source){
 validateMermaidSource(source);
 const doc=parseStructuredDiagram(source);
 if(!doc)return readCompactFlow(source);
 if(doc.family!=='flow'||doc.nodes.length+doc.edges.length>51)return null;
 const rows=source.split('\n'),header=rows.findIndex(row=>/^(?:flowchart|graph)\s+(?:TD|TB|LR|BT|RL)$/u.test(row.trim()));
 if(header<0||rows.length>160)return null;
 const entries=[];let e=0;
 rows.forEach((row,i)=>{
  if(i===header||!row.trim()||row.trim().startsWith('%%')){entries.push({raw:row,index:i});return;}
  const m=splitEdge.exec(row);
  if(!m)entries.push({raw:row,index:i,left:row.trim(),indent:row.match(/^\s*/u)[0]});
  else entries.push({raw:row,index:i,key:'e'+(++e),left:m[2].trim(),right:m[5].trim(),style:m[3],label:m[4]?decodeDiagramLabel(m[4]):'',indent:m[1]});
 });
 if(e!==doc.edges.length)return readCompactFlow(source);
 return {doc,header,entries};
}
export function describeAiFlow(source){
 const readResult=read(source);if(!readResult)return undefined;
 const {doc}=readResult;
 const nodes=doc.nodes.map(n=>[n.id,clip(n.label,95)]);
 const options=nodes.length<=24?nodes:undefined;
 return {kind:'flow',objects:[
  ...(readResult.compact?[]:[{id:'layout',label:'流程布局',fields:[field('direction','阅读方向',doc.direction,directions)]}]),
  ...doc.nodes.map(n=>({id:'n-'+n.id,label:clip(n.label)+'（'+n.id+'）',fields:[field('label','节点文字',n.label),...(readResult.compact?[]:[field('shape','节点形状',n.shape,shapes)])]})),
  ...doc.edges.map((e,i)=>({id:'e'+(i+1),label:clip(e.from+' → '+e.to+' · '+e.label,156),fields:readResult.compact?[
   field('from','现有起点（只读）',e.from),field('to','现有终点（只读）',e.to),field('style','现有线型（只读）',e.style)]:[
   field('label','连线文字',e.label),field('from','起点',e.from,options),field('to','终点',e.to,options),field('style','线型',e.style,styles)]})),
 ]};
}
// Replacing labels is not a layout edit: leave every arrow, edge label,
// indentation, quotation style, node declaration order and decoration intact.
function renameOnly(parsed,commands){
 const names=new Map(),original=new Map(parsed.doc.nodes.map(n=>[n.id,n]));
 for(const {id:ref,value} of commands){
  const id=ref.slice(2);
  if(!original.has(id)||names.has(id)||!diagramLabel.test(value))fail('流程节点名称或对象无效。');
  const text=value.trim();
  structuredDiagramText({family:'flow',direction:'TD',nodes:[{id,shape:original.get(id).shape,label:text}],edges:[],accent:''});
  names.set(id,text);
 }
 const fragments=[...(parsed.fragments??[])];
 for(const entry of parsed.entries){
  if(!entry.left)continue;
  fragments.push({row:entry.index,start:entry.raw.indexOf(entry.left),raw:entry.left,id:findId(entry.left)});
  if(entry.right)fragments.push({row:entry.index,start:entry.raw.lastIndexOf(entry.right),raw:entry.right,id:findId(entry.right)});
 }
 const edits=[],detail=[];
 for(const [id,newLabel] of names){
  const node=original.get(id);
  if(node.label===newLabel)continue;
  const references=fragments.filter(f=>f.id===id),declared=references.filter(f=>f.raw!==id);
  if(!references.length)fail('无法定位原流程图的节点。');
  if(declared.length){
   for(const f of declared){
    const oldText=encodeDiagramLabel(node.label),at=f.raw.indexOf(oldText,id.length);
    if(at<0)fail('无法确认原节点标签，未修改流程。');
    edits.push({row:f.row,start:f.start+at,end:f.start+at+oldText.length,text:encodeDiagramLabel(newLabel)});
   }
  }else{
   const f=references[0];
   edits.push({row:f.row,start:f.start+id.length,end:f.start+id.length,text:'["'+encodeDiagramLabel(newLabel)+'"]'});
  }
  detail.push('「'+node.label+'」 → 「'+newLabel+'」');
 }
 const rows=parsed.entries.map(e=>e.raw);
 for(const e of edits.sort((a,b)=>b.row-a.row||b.start-a.start))rows[e.row]=rows[e.row].slice(0,e.start)+e.text+rows[e.row].slice(e.end);
 const source=rows.join('\n'),out=read(source)?.doc;
 if(!out||out.direction!==parsed.doc.direction||out.accent!==parsed.doc.accent||JSON.stringify(out.edges)!==JSON.stringify(parsed.doc.edges)||
  out.nodes.length!==original.size||out.nodes.some(n=>!original.has(n.id)||n.shape!==original.get(n.id).shape||n.label!==(names.get(n.id)??original.get(n.id).label)))fail('改名会改变流程图的其他结构，未修改。');
 return {source,detail,removals:0,disconnects:0};
}
export function applyAiFlow(source,commands){
 const parsed=read(source);if(!parsed)fail('这张图不是可安全原位编辑的基础流程图。');
 if(commands.length&&commands.every(c=>exact(c,['type','id','field','value'])&&c.type==='set'&&typeof c.id==='string'&&c.id.startsWith('n-')&&c.field==='label'))return renameOnly(parsed,commands);
 if(parsed.compact)fail('紧凑连续箭头的流程图目前只支持原位修改节点名称；没有改动形状或连线。');
 const {doc,entries,header}=parsed,nodes=new Map(doc.nodes.map(n=>[n.id,n])),changed=new Set(),added=[],detail=[];
 const nodeFor=ref=>nodes.get(typeof ref==='string'&&ref.startsWith('n-')?ref.slice(2):'');
 const label=v=>{if(typeof v!=='string'||v!==''&&!diagramLabel.test(v))fail('流程图文字无效：请输入安全的单行文字。');return v.trim();};
 let removals=0,disconnects=0;
 const nodeText=n=>structuredDiagramText({family:'flow',direction:'TD',nodes:[n],edges:[],accent:''}).split('\n')[1].trim();
 const preserve=(fragment,bucket)=>{
  const name=findId(fragment);
  if(name&&fragment!==name&&nodes.has(name))bucket.push(fragment);
 };
 const changedEdges=new Set();
 for(const cmd of commands){
  if(exact(cmd,['type','id','field','value'])&&cmd.type==='set'){
   const {id,field,value}=cmd,n=nodeFor(id),edge=entries.find(row=>row.key===id&&!row.remove);
   if(id==='layout'&&field==='direction'&&choice(directions,value)){
    if(doc.direction!==value){doc.direction=value;entries[header].raw=entries[header].raw.replace(/(TD|TB|LR|BT|RL)(\s*)$/u,(_,v,t)=>value+t);detail.push('流程方向改为 '+value);}
   }else if(n){
    if(field==='label')n.label=label(value);
    else if(field==='shape'&&choice(shapes,value))n.shape=value;
    else fail('节点属性无效。');
    nodeText(n);changed.add(n.id);detail.push('更新节点「'+n.label+'」');
   }else if(edge){
    if(field==='label'){edge.label=label(value);if(!edgeText.test(edge.label))fail('连线文字无效。');}
    else if(field==='style'&&choice(styles,value))edge.style=value;
    else if(['from','to'].includes(field)&&nodes.has(value)){
     const key=field==='from'?'left':'right',saved=[];
     preserve(edge[key],saved);edge.before=[...(edge.before||[]),...saved];edge[key]=value;
    }else fail('连线属性或端点无效。');
    changedEdges.add(edge);detail.push('调整连线 '+findId(edge.left)+' → '+findId(edge.right));
   }else fail('找不到这张流程图中的指定对象。');
  }else if(exact(cmd,['type','id','label','shape'])&&cmd.type==='addNode'){
   if(typeof cmd.id!=='string'||!id.test(cmd.id)||nodes.has(cmd.id)||nodes.size>=48||!choice(shapes,cmd.shape))fail('新节点标识或形状无效。');
   const n={id:cmd.id,label:label(cmd.label),shape:cmd.shape};nodeText(n);nodes.set(n.id,n);added.push(n.id);detail.push('新增节点「'+n.label+'」');
  }else if(exact(cmd,['type','from','to','label','style'])&&cmd.type==='addEdge'){
   if(!nodes.has(cmd.from)||!nodes.has(cmd.to)||!choice(styles,cmd.style))fail('新增连线的端点或线型无效。');
   const edge={left:cmd.from,right:cmd.to,label:label(cmd.label),style:cmd.style,indent:' '};
   if(!edgeText.test(edge.label))fail('连线文字无效。');
   entries.push(edge);changedEdges.add(edge);detail.push('连接 '+cmd.from+' → '+cmd.to);
  }else if(exact(cmd,['type','id'])&&cmd.type==='removeEdge'){
   const edge=entries.find(row=>row.key===cmd.id&&!row.remove);
   if(!edge)fail('找不到指定连线。');
   edge.remove=true;disconnects++;detail.push('移除连线 '+findId(edge.left)+' → '+findId(edge.right));
  }else if(exact(cmd,['type','id'])&&cmd.type==='removeNode'){
   const n=nodeFor(cmd.id);
   if(!n||entries.some(e=>e.right&&!e.remove&&[findId(e.left),findId(e.right)].includes(n.id)))fail('请先明确移除此节点的连线，再删除该节点。');
   nodes.delete(n.id);removals++;detail.push('删除节点「'+n.label+'」');
  }else fail('流程图操作不受支持。');
 }
 if(!detail.length)return {source,detail,removals,disconnects};
 const already=new Set(),rowText=(fragment)=>{
  const name=findId(fragment);
  if(!name||!nodes.has(name))return '';
  const explicit=fragment!==name;
  if(changed.has(name)){
   if(!already.has(name)){already.add(name);return nodeText(nodes.get(name));}
   return explicit?nodeText(nodes.get(name)):name;
  }
  return fragment;
 };
 const outputs=[];
 // Declare added nodes at the start so their shapes and labels are retained.
 for(const row of entries){
  if(row.index===header){outputs.push(row.raw,...added.filter(id=>nodes.has(id)).map(id=>' '+nodeText(nodes.get(id))));continue;}
  if(!row.left){outputs.push(row.raw);continue;}
  if(row.before)for(const fragment of row.before){const text=rowText(fragment);if(text)outputs.push(row.indent+text);}
  if(row.remove){for(const fragment of [row.left,row.right]){const saved=[];preserve(fragment,saved);for(const v of saved){const text=rowText(v);if(text)outputs.push(row.indent+text);}}continue;}
  const left=rowText(row.left);
  if(!row.right){if(left)outputs.push(left===row.left?row.raw:row.indent+left);continue;}
  const right=rowText(row.right);
  outputs.push(!changedEdges.has(row)&&left===row.left&&right===row.right?row.raw:row.indent+left+' '+row.style+(row.label?'|'+encodeDiagramLabel(row.label)+'|':'')+' '+right);
 }
 // When a removed edge was the only reference to an implicit node, retain
 // that node as a declaration. Never silently delete an unrelated object.
 const first=outputs.join('\n'),candidate=parseStructuredDiagram(first);
 if(!nodes.size)fail('不能删除最后一个流程节点。');
 const seen=new Set((candidate?.nodes||[]).map(n=>n.id)),missing=[...nodes.values()].filter(n=>!seen.has(n.id));
 const out=first+(missing.length?'\n'+missing.map(n=>' '+nodeText(n)).join('\n'):'');
 const result=read(out);
 if(!result||result.doc.nodes.length!==nodes.size||result.doc.edges.length!==entries.filter(e=>e.right&&!e.remove).length||result.doc.nodes.some(n=>!nodes.has(n.id)))fail('修改会破坏流程图结构，原图未修改。');
 return {source:out,detail,removals,disconnects};
}
