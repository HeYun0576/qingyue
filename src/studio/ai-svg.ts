import {safeSvg} from '../assets/images';
import {addSvgLayoutLink, refreshSvgConnections, svgCanConnect, svgCanLayout, svgCanvasItems, svgLayoutAnchor, svgLayoutNodeId, svgPreviewMove, withMountedSvg} from './svg-layout';
import type {StudioAiDiagram} from './ai-operations.mjs';

const serialize=(e:Element)=>new XMLSerializer().serializeToString(e);
const ns='http://www.w3.org/2000/svg';
const nodeId=/^[a-z][a-z0-9-]{0,48}$/i;
const round=(n:number)=>Math.round(n*10)/10;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const fail=(s:string):never=>{throw Error(s);};
const parse=(s:string)=>new DOMParser().parseFromString(s,'image/svg+xml').documentElement as unknown as SVGSVGElement;
const labelNodes=(e:Element)=>e.localName==='text'?[e]:Array.from(e.children).filter(c=>c.localName==='text');
const simpleLabel=(el?:Element)=>Boolean(el?.firstChild&&el.childNodes.length===1&&el.firstChild.nodeType===3);
// Imported diagrams commonly use a plain top-level <g> for a shape plus
// its labels. These groups have no Studio connector metadata: expose their
// direct, simple labels, but do not infer movable/removable graph objects.
const importedLabelGroup=(el:Element)=>el.localName==='g'&&!el.hasAttribute('data-studio-group')&&
 Array.from(el.children).every(child=>['text','rect','ellipse','circle','path','line','polygon','polyline'].includes(child.localName))&&
 labelNodes(el).length>0&&labelNodes(el).length<=4&&labelNodes(el).every(simpleLabel);
const area=(r:SVGSVGElement):[number,number,number,number]=>{
 const [x,y,w,h,...extra]=(r.getAttribute('viewBox')||'').trim().split(/[ ,]+/u).map(Number);
 if(extra.length||![x,y,w,h].every(n=>Number.isFinite(n)&&Math.abs(n)<=20000)||w<40||h<40)fail('这张图没有可用的画布坐标。');
 return [x,y,w,h];
};
function read(source:string){
 if(source.length>60000||/<!DOCTYPE|<!ENTITY|<\?/i.test(source))fail('这张 SVG 超出 AI 编辑范围。');
 const original=parse(source),root=parse(safeSvg(source));
 if(root.namespaceURI!==ns||serialize(original)!==serialize(root))fail('这张 SVG 包含 AI 不可安全改写的结构。');
 const box=area(root);
 const all=svgCanvasItems(root);
 const items=Array.from(root.children).filter(e=>(all.includes(e as SVGGraphicsElement)||importedLabelGroup(e))&&svgCanLayout(e,root)&&!e.hasAttribute('data-studio-from')) as SVGGraphicsElement[];
 if(!items.length||items.length>64||all.length>260)fail('这张 SVG 的对象数超出 AI 编辑范围。');
 const ids=new Map<string,Element>();
 for(const el of root.querySelectorAll('[data-studio-node]')){
  const id=el.getAttribute('data-studio-node')!;
  if(!nodeId.test(id)||ids.has(id)||!svgCanConnect(el,root))fail('图中存在重复或无效节点标识。');
  ids.set(id,el);
 }
 const pairs=new Set<string>();
 for(const el of root.querySelectorAll('[data-studio-from],[data-studio-to]')){
  const a=el.getAttribute('data-studio-from')||'',b=el.getAttribute('data-studio-to')||'';
  if(el.parentNode!==root||el.localName!=='path'||!ids.has(a)||!ids.has(b)||a===b||pairs.has(a+'>'+b))fail('图中存在无法安全更新的连接。');
  pairs.add(a+'>'+b);
 }
 return {root,box,items};
}
const ref=(i:number)=>'n'+(i+1);
export function describeAiSvg(source:string):StudioAiDiagram|undefined{
 try{
  const {root,box,items}=read(source);
  return withMountedSvg(root,live=>{
   const objects=items.map((el,i)=>{
    const copy=live.children[Array.from(root.children).indexOf(el)] as SVGGraphicsElement;
    const b=svgLayoutAnchor(copy,live);
    return {id:ref(i),kind:importedLabelGroup(el)?'label-group':el.localName,labels:labelNodes(el).slice(0,4).map(t=>t.textContent??''),connect:!importedLabelGroup(el)&&svgCanConnect(el,root),...(b?{bounds:[round(b.x),round(b.y),round(b.rx*2),round(b.ry*2)] as [number,number,number,number]}:{})};
   });
   const byId=new Map(items.map((el,i)=>[el.getAttribute('data-studio-node'),ref(i)]));
   const links=Array.from(root.querySelectorAll('[data-studio-from]')).flatMap(el=>{
    const a=byId.get(el.getAttribute('data-studio-from')),b=byId.get(el.getAttribute('data-studio-to'));
    return a&&b?[[a,b] as [string,string]]:[];
   });
   if(links.length>80)return undefined;
   return {box,objects,links};
  });
 }catch{return undefined;}
}
const signatures:Record<string,string[]>={add:['id','label','x','y'],rename:['id','label','index'],move:['id','dx','dy'],connect:['from','to'],disconnect:['from','to'],remove:['id']};
const own=(v:object,key:string)=>Object.hasOwn(v,key);
const safeLabel=(v:unknown)=>{
 if(typeof v!=='string'||!v.trim()||v.length>60000||/[<>\x00-\x1f\x7f\u2028\u2029]/u.test(v))return fail('节点文字无效或超过 SVG 整图预算。');
 return v.trim();
};
const number=(v:unknown,max=20000)=>{
 if(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>max)return fail('图形坐标超出范围。');
 return v;
};
function attrs(el:Element,items:Record<string,string|number>){for(const [k,v] of Object.entries(items))el.setAttribute(k,String(v));}
export function applyAiSvg(source:string,commands:unknown){
 if(!Array.isArray(commands)||!commands.length||commands.length>8)throw Error('每轮支持 1–8 项图形调整。');
 const {root,box:[x,y,w,h],items}=read(source);
 const byRef=new Map<string,SVGGraphicsElement>(items.map((el,i)=>[ref(i),el]));
 const originalPaths=new Map(Array.from(root.querySelectorAll('path[data-studio-from]')).map(e=>[e.getAttribute('data-studio-from')+'>'+e.getAttribute('data-studio-to'),e.getAttribute('d')||'']));
 const touched=new Set<string>(),moveIndices=new Set<SVGGraphicsElement>(),detail:string[]=[];
 let removals=0,disconnects=0;
 const get=(key:unknown)=>{
  const el=typeof key==='string'?byRef.get(key):undefined;
  if(!el||el.parentNode!==root)return fail('找不到本图中的目标对象。');
  return el;
 };
 const mark=(el:Element)=>{for(const n of [el,...el.querySelectorAll('[data-studio-node]')]){const id=n.getAttribute('data-studio-node');if(id)touched.add(id);}};
 const name=(el:Element)=>labelNodes(el)[0]?.textContent?.trim().slice(0,60)||el.localName;
 const create=(tag:string)=>root.ownerDocument.createElementNS(ns,tag);
 for(const cmd of commands){
  if(!object(cmd)||typeof cmd.type!=='string'||!own(signatures,cmd.type))return fail('不支持这项图形操作。');
  const type=cmd.type,fields=signatures[type];
  if(Object.keys(cmd).length!==fields.length+1||fields.some(key=>!own(cmd,key)))return fail('图形操作参数不完整或包含未授权字段。');
  if(type==='add'){
   if(typeof cmd.id!=='string'||!/^new[1-8]$/.test(cmd.id)||byRef.has(cmd.id)||byRef.size>=40)return fail('新节点标识重复或图中对象已满。');
   const label=safeLabel(cmd.label),cx=number(cmd.x),cy=number(cmd.y);
   const width=Math.max(36,[...label].reduce((sum,c)=>sum+(/^[\x20-\x7e]$/.test(c)?7:13),0)+18);
   if(cx-width/2<x||cx+width/2>x+w||cy-16<y||cy+16>y+h)return fail('新节点超出画布，请选择画布内的位置。');
   const group=create('g'),rect=create('rect'),text=create('text');
   group.setAttribute('data-studio-group','1');svgLayoutNodeId(group);
   attrs(rect,{x:round(cx-width/2),y:round(cy-16),width,height:32,rx:7,fill:'#eff4fc',stroke:'#4678d3','stroke-width':1.5});
   attrs(text,{x:round(cx),y:round(cy+4.5),'font-size':13,'font-family':'sans-serif','text-anchor':'middle',fill:'#24364d'});
   text.textContent=label;group.append(rect,text);root.append(group);
   byRef.set(cmd.id,group as SVGGraphicsElement);detail.push('添加节点「'+label+'」');
  }else if(type==='rename'){
   if(typeof cmd.index!=='number'||!Number.isInteger(cmd.index)||cmd.index<0||cmd.index>=4)return fail('请指定要改的文字序号。');
   const el=get(cmd.id),target=labelNodes(el)[cmd.index],label=safeLabel(cmd.label);
   if(!simpleLabel(target))return fail('这行文字有复杂排版，请在图形编辑器中手动调整。');
   const before=target.textContent;
   if(before!==label){target.textContent=label;detail.push('「'+(before||'').slice(0,60)+'」改为「'+label+'」');}
  }else if(type==='move'){
   const el=get(cmd.id),dx=number(cmd.dx,w),dy=number(cmd.dy,h);
   if(importedLabelGroup(el))fail('导入的普通 SVG 组仅允许改文字，不移动原有形状。');
   if(dx||dy){mark(el);moveIndices.add(el);svgPreviewMove(el,dx,dy,el.getAttribute('transform'));detail.push('移动「'+name(el)+'」('+dx+', '+dy+')');}
  }else if(type==='remove'){
   const el=get(cmd.id),ids=new Set([el,...el.querySelectorAll('[data-studio-node]')].map(e=>e.getAttribute('data-studio-node')).filter(Boolean));
   if(importedLabelGroup(el))fail('导入的普通 SVG 组仅允许改文字，不移除原有形状。');
   detail.push('删除对象「'+name(el)+'」及相关连线');removals++;
   for(const e of root.querySelectorAll('[data-studio-from]'))if(ids.has(e.getAttribute('data-studio-from'))||ids.has(e.getAttribute('data-studio-to')))e.remove();
   el.remove();
  }else{
   const a=get(cmd.from),b=get(cmd.to);
   if(a===b||importedLabelGroup(a)||importedLabelGroup(b)||!svgCanConnect(a,root)||!svgCanConnect(b,root))return fail('请选择两个可连接的独立图形。');
   if(type==='connect')addSvgLayoutLink(root,a,b);
   else{
    const first=a.getAttribute('data-studio-node'),second=b.getAttribute('data-studio-node');
    const path=first&&second?Array.from(root.querySelectorAll('[data-studio-from]')).find(e=>e.getAttribute('data-studio-from')===first&&e.getAttribute('data-studio-to')===second):undefined;
    if(!path)return fail('没有找到指定方向的连线。');
    path.remove();disconnects++;
   }
   detail.push((type==='connect'?'连接':'移除连线')+'「'+name(a)+'」→「'+name(b)+'」');
  }
 }
 if(!detail.length)return {source,detail,removals,disconnects};
 // Renaming never authorizes Studio to regenerate connector geometry.
 // Imported elbows can be intentionally routed around other nodes. Their
 // layout metadata is not a byte-for-byte recipe for the saved path.
 if(commands.every(c=>c.type==='rename')){
  const out=safeSvg(serialize(root));
  if(out.length>60000)fail('修改后的图超出大小限制。');
  return {source:out,detail,removals,disconnects};
 }
 const paths=Array.from(root.querySelectorAll('path[data-studio-from]'));
 if(paths.length>80)fail('图中连线数超出上限。');
 const pathCount=paths.length;
 const out=withMountedSvg(root,live=>{
  for(const el of moveIndices){
   if(el.parentNode!==root)continue;
   const b=svgLayoutAnchor(live.children[Array.from(root.children).indexOf(el)] as SVGGraphicsElement,live);
   if(!b||b.x-b.rx<x-1||b.x+b.rx>x+w+1||b.y-b.ry<y-1||b.y+b.ry>y+h+1)fail('移动会把对象移出画布，原图未修改。');
  }
  refreshSvgConnections(live);
  const links=Array.from(live.querySelectorAll('path[data-studio-from]'));
  if(links.length!==pathCount)fail('无法保持图中的连线，原图未修改。');
  for(const edge of links){
   const a=edge.getAttribute('data-studio-from')!,b=edge.getAttribute('data-studio-to')!,existing=originalPaths.get(a+'>'+b);
   if(existing&&!touched.has(a)&&!touched.has(b))edge.setAttribute('d',existing);
  }
  return safeSvg(serialize(live));
 });
 if(out.length>60000)fail('修改后的图超出大小限制。');
 return {source:out,detail,removals,disconnects};
}
