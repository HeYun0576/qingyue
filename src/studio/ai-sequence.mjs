import {validateMermaidSource} from '../renderer/diagram-guard.mjs';
import {sequenceStyles} from './diagram-model.mjs';

const id='[A-Za-z][A-Za-z0-9_]{0,30}';
const arrows=new Set(sequenceStyles.map(([value])=>value));
const arrowPattern=sequenceStyles.map(([v])=>v).sort((a,b)=>b.length-a.length).map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
const message=new RegExp('^(\\s*)('+id+')(\\s*)('+arrowPattern+')([+-]?)(\\s*)('+id+')(\\s*:\\s*)(.+?)\\s*$','u');
const participant=new RegExp('^(\\s*)(participant|actor)(\\s+)('+id+')(?:\\s+as\\s+(.+?))?\\s*$','u');
const labelText=/^(?!.*%%)[\p{L}\p{M}\p{N}\p{Zs}，。！？、·（）《》〈〉“”‘’「」『』【】：；…—–_+.@%/,:!?()\-]+$/u;
const actorChoices=[['participant','参与者'],['actor','角色']];
const tidy=(s,n=110)=>s.trim().replace(/[\x00-\x1f\x7f]/gu,' ').slice(0,n);
const field=(key,label,value,choices)=>({key,label,value,...(choices?{choices}:{})});
const fail=(s)=>{throw Error(s);};

function read(source){
 validateMermaidSource(source);
 const rows=source.split('\n');
 if(rows.length>300||rows[0]?.trim()!=='sequenceDiagram')return null;
 const nodes=new Map(),objects=[],stack=[];
 let msg=0,firstAction=rows.length;
 const ensure=(key)=>{if(!nodes.has(key))nodes.set(key,{key,line:-1,name:key});return nodes.get(key);};
 for(let i=1;i<rows.length;i++){
  const row=rows[i],s=row.trim();
  if(!s||s.startsWith('%%'))continue;
  const p=participant.exec(row);
  if(p){const node=ensure(p[4]);if(node.line>=0)return null;Object.assign(node,{line:i,name:p[5]??p[4],shape:p[2],parts:p});continue;}
  firstAction=Math.min(firstAction,i);
  const branch=/^(alt|opt|loop|par|critical|break|rect|box)(?:\s+(.+))?$/u.exec(s);
  if(branch){stack.push({key:branch[1],label:tidy(branch[2]||branch[1]),line:i});continue;}
  const side=/^(else|and|option)(?:\s+(.+))?$/u.exec(s);
  if(side){const last=stack.at(-1);if(!last||!((last.key==='alt'&&side[1]==='else')||(last.key==='par'&&side[1]==='and')||(last.key==='critical'&&side[1]==='option')))return null;
   last.label=tidy(side[2]||side[1]);last.line=i;continue;}
  if(s==='end'){if(!stack.pop())return null;continue;}
  const m=message.exec(row);
  if(m){ensure(m[2]);ensure(m[7]);objects.push({id:'m'+(++msg),line:i,parts:m,context:stack.map(x=>x.label+'（图内 '+(x.line+1)+' 行）').join(' / ')});continue;}
  // Keep known sequencing directives byte-for-byte; never edit activation/notes.
  if(/^(?:Note\s|activate\s|deactivate\s|autonumber(?:\s|$))/iu.test(s))continue;
  return null;
 }
 if(stack.length||!nodes.size||nodes.size+objects.length>55)return null;
 return {rows,nodes,objects,firstAction};
}
const endpointChoices=(nodes)=>[...nodes.values()].slice(0,22).map(n=>[n.key,tidy(n.name,70)]);
export function describeAiSequence(source){
 const d=read(source);if(!d)return undefined;
 const choices=endpointChoices(d.nodes);
 const objects=[
  ...[...d.nodes.values()].filter(n=>n.line>=0).map(n=>({id:'p-'+n.key,label:tidy(n.name)+'（'+n.key+'）',fields:[field('label','显示名称',n.name),field('shape','参与者类型',n.shape,actorChoices)]})),
  ...d.objects.map(o=>({id:o.id,label:tidy(o.parts[2]+' → '+o.parts[7]+' · '+(o.context||'主流程'),155),fields:[field('label','消息文字',o.parts[9]),field('from','起点',o.parts[2],choices),field('to','终点',o.parts[7],choices),field('style','线型',o.parts[4],sequenceStyles)]})),
 ];
 return {kind:'sequence',objects,participants:choices};
}
const text=(v)=>{if(typeof v!=='string'||!labelText.test(v.trim()))fail('请输入不含 Mermaid 语法的普通单行文字');return v.trim();};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export function applyAiSequence(source,commands){
 const d=read(source);if(!d)fail('请先选中受支持的时序图。');
 const {rows,nodes,objects}=d,nodesById=new Map([...nodes.values()].filter(n=>n.line>=0).map(n=>['p-'+n.key,n])),messages=new Map(objects.map(m=>[m.id,m]));
 const after=new Map(),before=[],details=[];
 for(const cmd of commands){
  if(exact(cmd,['type','id','field','value'])&&cmd.type==='set'){
   const n=nodesById.get(cmd.id),m=messages.get(cmd.id);
   if(n){
    if(cmd.field==='label')n.name=text(cmd.value);
    else if(cmd.field==='shape'&&actorChoices.some(([v])=>v===cmd.value))n.shape=cmd.value;
    else fail('这项参与者属性不可改。');
    const parts=n.parts;
    // Preserve the stable participant ID; only update its declaration.
    rows[n.line]=parts[1]+n.shape+parts[3]+n.key+' as '+n.name;
    details.push('修改参与者 '+n.key+'：'+n.name+'（'+n.shape+'）');
   }else if(m){
    const p=m.parts;
    if(cmd.field==='label')p[9]=text(cmd.value);
    else if(cmd.field==='style'&&arrows.has(cmd.value))p[4]=cmd.value;
    else if(['from','to'].includes(cmd.field)&&!m.parts[5]&&nodes.has(cmd.value))p[cmd.field==='from'?2:7]=cmd.value;
    else fail('这项消息属性不可改，或会改变激活状态。');
    rows[m.line]=p.slice(1,10).join('');
    details.push('修改'+(m.context||'主流程')+'：'+p[2]+' '+p[4]+' '+p[7]+' · '+p[9]);
   }else fail('找不到这张时序图中的指定对象。');
  }else if(exact(cmd,['type','id','label','shape'])&&cmd.type==='addParticipant'){
   if(typeof cmd.id!=='string'||!new RegExp('^'+id+'$','u').test(cmd.id)||nodes.has(cmd.id)||!actorChoices.some(([v])=>v===cmd.shape))fail('新参与者标识或类型无效。');
   const name=text(cmd.label);
   nodes.set(cmd.id,{key:cmd.id,name,line:-1});before.push(' '+cmd.shape+' '+cmd.id+' as '+name);details.push('新增参与者 '+name);
  }else if(exact(cmd,['type','after','from','to','style','label'])&&cmd.type==='addMessage'){
   const anchor=messages.get(cmd.after);
   if(!anchor||!nodes.has(cmd.from)||!nodes.has(cmd.to)||!arrows.has(cmd.style))fail('新消息须指定本图的有效端点与插入位置。');
   const label=text(cmd.label),list=after.get(anchor.line)||[];
   list.push(anchor.parts[1]+cmd.from+cmd.style+cmd.to+': '+label);after.set(anchor.line,list);
   details.push('在'+(anchor.context||'主流程')+'新增消息「'+label+'」');
  }else fail('时序图操作不受支持。');
 }
 const out=rows.flatMap((row,i)=>[...(i===d.firstAction?before:[]),row,...(after.get(i)||[])]).concat(d.firstAction===rows.length?before:[]).join('\n');
 if(!read(out))fail('这次改动会产生不可编辑的时序图，原图未修改。');
 return {source:out,detail:details,removals:0,disconnects:0};
}
