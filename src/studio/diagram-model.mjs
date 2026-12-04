import {validateMermaidSource} from '../renderer/diagram-guard.mjs';
import {diagramLabel,encodeDiagramLabel,decodeDiagramLabel} from './diagram-labels.mjs';
const LABEL=/^(?!.*%%)[\p{L}\p{M}\p{N}\p{Zs}，。！？、·（）《》〈〉“”‘’「」『』【】：；…—–_+.@%,!?/-]+$/u;
const ID=/^[A-Za-z][A-Za-z0-9_]{0,30}$/;
const end='[*]';
const safe=(v,optional=false,flow=false)=>{if(typeof v!=='string'||/[\x00-\x1f\x7f]/u.test(v))throw Error('请输入安全的单行文字');v=v.trim();if((!v&&!optional)||(v&&!(flow?diagramLabel:LABEL).test(v)))throw Error('请输入安全的单行文字；不可含 HTML 或图形指令。');return v;};
const shapeMarkers={rect:['[',']'],decision:['{','}'],round:['(',')'],stadium:['([','])'],circle:['((','))'],subroutine:['[[',']]'],database:['[(',')]']};
const flowShapeOrder=['stadium','circle','subroutine','database','rect','decision','round'];
export const sequenceStyles=[['->>','实线箭头'],['-->>','虚线箭头'],['->','实线无箭头'],['-->','虚线无箭头'],['-x','实线终止'],['--x','虚线终止'],['-)','实线异步'],['--)','虚线异步'],['<<->>','双向实线'],['<<-->>','双向虚线']];
const sequenceArrows=new Set(sequenceStyles.map(([v])=>v));
const flowArrows=new Set(['-->','---','-.->','==>']);
const clone=d=>structuredClone(d);
export function parseStructuredDiagram(source){
 const lines=source.trim().split(/\r?\n/).map(s=>s.trim());
 const first=lines.shift()||'',flow=/^(?:flowchart|graph) (TD|TB|LR|BT|RL)$/.exec(first);
 const family=flow?'flow':first==='sequenceDiagram'?'sequence':first==='stateDiagram-v2'?'state':null;
 if(!family)return null;
 const doc={family,direction:flow?.[1]||'TD',nodes:[],edges:[],accent:''};
 const readNode=(id,label=id,shape='rect',explicit=false)=>{
  if(id===end)return true;if(!ID.test(id)||!(family==='flow'?diagramLabel:LABEL).test(label))return false;
  const old=doc.nodes.find(n=>n.id===id);
  if(old){if(explicit){if(old.label!==id&&old.label!==label)return false;old.label=label;old.shape=shape;}return true;}
  doc.nodes.push({id,label,shape});return true;
 };
 const node=(value)=>{
  const m=/^([A-Za-z][A-Za-z0-9_]{0,30})(.*)$/.exec(value.trim());if(!m)return '';
  if(!m[2])return readNode(m[1])?m[1]:'';
  for(const shape of flowShapeOrder){
   const [left,right]=shapeMarkers[shape];
   if(!m[2].startsWith(left)||!m[2].endsWith(right))continue;
   const body=m[2].slice(left.length,-right.length),label=body.startsWith('"')&&body.endsWith('"')?body.slice(1,-1):body;
   const decoded=decodeDiagramLabel(label);
   if(decoded!==null)return readNode(m[1],decoded,shape,true)?m[1]:'';
  }
  return '';
 };
 for(const line of lines){
  if(!line)continue;
  const accent=/^%% qy-studio-accent: (#[\da-f]{6})$/i.exec(line);if(accent){doc.accent=accent[1];continue;}
  if(family==='flow'){
   const m=/^(.+?)\s+(-->|---|-\.->|==>)\s*(?:\|([^|]*)\|\s*)?(.+)$/.exec(line);
   if(!m){if(!node(line))return null;continue;}
   const from=node(m[1]),to=node(m[4]),label=m[3]?decodeDiagramLabel(m[3]):'';if(!from||!to||label===null)return null;
   doc.edges.push({from,to,style:m[2],label});
  }else if(family==='sequence'){
   const declared=/^(participant|actor) (\w+)(?: as (.+))?$/.exec(line);
   if(declared){if(!readNode(declared[2],declared[3]||declared[2],declared[1],true))return null;continue;}
   const m=/^(\w+)\s*(<<-->>|<<->>|-->>|->>|-->|->|--x|-x|--\)|-\))\s*(\w+)\s*:\s*(.+)$/.exec(line);
   if(!m||!readNode(m[1])||!readNode(m[3])||!LABEL.test(m[4]))return null;
   doc.edges.push({from:m[1],to:m[3],style:m[2],label:m[4]});
  }else{
   const declared=/^state "([^"]+)" as (\w+)$/.exec(line);
   if(declared){if(!readNode(declared[2],declared[1],'rect',true))return null;continue;}
   const m=/^(\[\*\]|\w+)\s*-->\s*(\[\*\]|\w+)(?:\s*:\s*(.*))?$/.exec(line);
   if(!m||!readNode(m[1])||!readNode(m[2])||m[3]&&!LABEL.test(m[3]))return null;
   doc.edges.push({from:m[1],to:m[2],style:'-->',label:m[3]||''});
  }
  if(doc.nodes.length>80||doc.edges.length>200)return null;
 }
 return doc.nodes.length?doc:null;
}
export function structuredDiagramText(input){
 const d=clone(input),family=d.family,known=new Set(),rows=[];
 if(!['flow','sequence','state'].includes(family)||!d.nodes.length||d.nodes.length>80||d.edges.length>200)throw Error('图形需包含 1–80 个节点及不超过 200 条连线');
 rows.push(family==='flow'?'flowchart '+(['TD','TB','LR','BT','RL'].includes(d.direction)?d.direction:'TD'):family==='sequence'?'sequenceDiagram':'stateDiagram-v2');
 for(const n of d.nodes){
  if(!ID.test(n.id)||known.has(n.id))throw Error('节点标识无效或重复');
  known.add(n.id);const text=safe(n.label,false,family==='flow');
  if(family==='flow'){const [a,b]=shapeMarkers[n.shape]||shapeMarkers.rect;rows.push(' '+n.id+a+'"'+encodeDiagramLabel(text)+'"'+b);}
  else if(family==='sequence')rows.push(' '+(n.shape==='actor'?'actor':'participant')+' '+n.id+' as '+text);
  else rows.push(' state "'+text+'" as '+n.id);
 }
 for(const e of d.edges){
  const allowed=id=>known.has(id)||(family==='state'&&id===end);
  if(!allowed(e.from)||!allowed(e.to))throw Error('请选择有效的连线起点和终点');
  const label=safe(e.label,family!=='sequence',family==='flow'),style=e.style;
  if(family==='flow')rows.push(' '+e.from+' '+(flowArrows.has(style)?style:'-->')+(label?'|'+encodeDiagramLabel(label)+'|':'')+' '+e.to);
  else if(family==='sequence')rows.push(' '+e.from+(sequenceArrows.has(style)?style:'->>')+e.to+': '+label);
  else rows.push(' '+e.from+' --> '+e.to+(label?': '+label:''));
 }
 if(/^#[\da-f]{6}$/i.test(d.accent))rows.push('%% qy-studio-accent: '+d.accent);
 return validateMermaidSource(rows.join('\n'));
}
