import {safeSvg} from '../assets/images';
import {parseStructuredDiagram,structuredDiagramText} from './diagram-model.mjs';

import {appendExtraCanvasConnection,appendExtraCanvasObject,extraCanvasStructure,parseExtraDiagram,type ExtraCanvasShape} from './diagram-extra.mjs';

export type CanvasShape=ExtraCanvasShape|'rect'|'decision'|'round'|'stadium'|'circle'|'subroutine'|'database'|'participant'|'actor'|'ellipse'|'line'|'text';
export type CanvasStructure={types:readonly (readonly [CanvasShape,string])[];connect:boolean;newLabel:string};
export function canvasStructure(kind:string,source:string):CanvasStructure|null{
 if(kind==='svg')return {types:[['rect','矩形'],['ellipse','椭圆'],['circle','圆形'],['line','直线'],['text','文字']],connect:true,newLabel:'添加形状'};
 if(kind!=='mermaid')return null;
 const d=parseStructuredDiagram(source);if(!d){const extra=parseExtraDiagram(source);return extra?extraCanvasStructure(extra):null;}
 if(d.family==='sequence')return {types:[['participant','参与者'],['actor','角色']],connect:true,newLabel:'添加参与者'};
 if(d.family==='flow')return {types:[['rect','矩形'],['decision','判断'],['round','圆角'],['stadium','端点'],['circle','圆形'],['subroutine','子流程'],['database','数据库']],connect:true,newLabel:'添加节点'};
 return {types:[['rect','状态']],connect:true,newLabel:'添加状态'};
}
export function appendCanvasObject(kind:string,source:string,shape:CanvasShape,anchor?:number){
 const allow=canvasStructure(kind,source);if(!allow?.types.some(([x])=>x===shape))throw Error('这个图形不支持添加该类型');
 if(kind==='svg'){
  const doc=new DOMParser().parseFromString(safeSvg(source),'image/svg+xml'),root=doc.documentElement;
  if(root.querySelectorAll('rect,ellipse,circle,line,text,tspan,path,polyline,polygon').length>=350)throw Error('这个矢量图的可编辑形状已达上限');
  const element=doc.createElementNS('http://www.w3.org/2000/svg',shape);
  const bounds=(root.getAttribute('viewBox')||'').trim().split(/[ ,]+/).slice(0,4).map(Number);
  const [x,y,w,h]=bounds.length===4&&bounds.every(n=>Number.isFinite(n))&&bounds[2]>0&&bounds[3]>0?bounds:[0,0,640,360];
  const anchorX=x+w*.52,anchorY=y+h*.48,width=w*.19,height=h*.15;
  const attrs:Record<string,string|number>=shape==='ellipse'?{cx:anchorX,cy:anchorY,rx:width/2,ry:height/2,fill:'#dce7ff',stroke:'#536cdf'}:
   shape==='circle'?{cx:anchorX,cy:anchorY,r:Math.min(width,height)/2,fill:'#dce7ff',stroke:'#536cdf'}:
   shape==='line'?{x1:anchorX-width/2,y1:anchorY,x2:anchorX+width/2,y2:anchorY,stroke:'#536cdf','stroke-width':Math.max(2,w/300)}:
   shape==='text'?{x:anchorX,y:anchorY,'font-size':Math.max(12,w*.03),fill:'#24364d'}:
   {x:anchorX-width/2,y:anchorY-height/2,width,height,rx:w*.018,fill:'#dce7ff',stroke:'#536cdf'};
  for(const [k,v] of Object.entries(attrs))element.setAttribute(k,String(v));
  if(shape==='text')element.textContent='新文字';
  root.append(element);return safeSvg(new XMLSerializer().serializeToString(root));
 }
 const extra=parseExtraDiagram(source);if(extra)return appendExtraCanvasObject(extra,shape as ExtraCanvasShape,anchor);
 const d=parseStructuredDiagram(source);if(!d)throw Error('没有可编辑的结构');
 let i=1;while(d.nodes.some(n=>n.id==='StudioNode'+i))i++;
 const noun=d.family==='sequence'?(shape==='actor'?'新角色':'新参与者'):d.family==='state'?'新状态':'新节点';
 let name=noun,k=2;while(d.nodes.some(n=>n.label===name))name=noun+' '+k++;
 d.nodes.push({id:'StudioNode'+i,label:name,shape});
 return structuredDiagramText(d);
}
export function appendCanvasConnection(source:string,a:number,b:number){
 const extra=parseExtraDiagram(source);if(extra)return appendExtraCanvasConnection(extra,a,b);
 const d=parseStructuredDiagram(source);if(!d||!d.nodes[a]||!d.nodes[b])throw Error('请先点选两个有效节点');
 if(a===b&&d.family==='flow')throw Error('请为流程连接选择另一个节点');
 const noun=d.family==='sequence'?'新消息':'新连线';
 let name=noun,k=2;while(d.edges.some(edge=>edge.label===name))name=noun+' '+k++;
 d.edges.push({from:d.nodes[a].id,to:d.nodes[b].id,style:d.family==='sequence'?'->>':'-->',label:name});
 return structuredDiagramText(d);
}
