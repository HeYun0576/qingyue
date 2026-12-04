import {diagramSchemas,parseExtraDiagram,writeExtraDiagram,timelineItems,setTimelineItems} from './diagram-extra.mjs';
import {validateMermaidSource} from '../renderer/diagram-guard.mjs';
import {MAX_MERMAID_BYTES} from '../renderer/diagram-guard.mjs';

const supported=['gantt','erDiagram','classDiagram','timeline','mindmap'];
const identifier=/^[A-Za-z][\w]{0,39}$/u;
const fail=msg=>{throw Error(msg);};
const record=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>record(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const clean=(v,max=155)=>String(v??'').trim().replace(/[\x00-\x1f\x7f]/gu,' ').slice(0,max);
const primary={task:'name',title:'text',section:'text',event:'period',block:'id',field:'member',member:'member',relation:'label',node:'text'};
const day=86400000;
const unit={w:7*day,d:day,h:3600000,m:60000,s:1000,ms:1};

function date(v){
 if(!/^\d{4}-\d{2}-\d{2}$/u.test(v))return NaN;
 const n=Date.parse(v+'T00:00:00.000Z');
 return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===v?n:NaN;
}
const deps=v=>v.startsWith('after ')?v.slice(6).split(' '):[];
function validateSchedule(doc){
 if(doc.dateFormat!=='YYYY-MM-DD')fail('此甘特图使用自定义日期格式，当前请手动编辑。');
 const tasks=doc.rows.filter(r=>r.type==='task'),byId=new Map(tasks.map(r=>[r.values.id,r.values]));
 if(!tasks.length||byId.size!==tasks.length)fail('至少保留一个任务，任务标识不能重复。');
 const results=new Map(),visiting=new Set();
 const endOf=id=>{
  const task=byId.get(id);
  if(!task)fail('甘特图依赖的任务不存在：'+id);
  if(results.has(id))return results.get(id);
  if(visiting.has(id))fail('任务依赖不能成环。');
  visiting.add(id);
  const before=deps(task.start);
  if(new Set(before).size!==before.length)fail('前置任务不能重复。');
  const start=before.length?Math.max(...before.map(endOf)):date(task.start);
  if(!Number.isFinite(start))fail('任务「'+task.name+'」的开始日期不存在或格式不正确。');
  const duration=/^(\d{1,4})(ms|s|m|h|d|w)$/u.exec(task.finish);
  const end=duration?start+Number(duration[1])*unit[duration[2]]:date(task.finish);
  if(!Number.isFinite(end)||end<start)fail('任务「'+task.name+'」的结束日期必须有效且不早于开始。');
  results.set(id,end);visiting.delete(id);return end;
 };
 for(const id of byId.keys())endOf(id);
}
function validate(doc){
 if(doc.family==='gantt')validateSchedule(doc);
 if(doc.family==='mindmap'){
  let level=-1;
  const ids=new Set();
  if(!doc.rows.length)fail('思维导图至少保留中心主题。');
  for(const [i,row] of doc.rows.entries()){
   const d=Number(row.values.depth),id=row.values.id;
   if(!Number.isInteger(d)||d<0||d>12||d>level+1||(i===0)!==(d===0)||id&&ids.has(id))fail('原图含重复标识或无效层级。');
   if(id)ids.add(id);
   level=d;
  }
 }
 if(doc.family==='erDiagram'||doc.family==='classDiagram'){
  const keys=new Set(),relationships=new Set();
  for(const row of doc.rows){
   const v=row.values;
   if(row.type==='field'||row.type==='member'){
    const k=[v.owner,v.member,v.method||''].join(':');
    if(keys.has(k))fail('同一实体或类中不能有重名字段或成员。');
    keys.add(k);
   }
   if(row.type==='relation'){
    const k=[v.source,v.style,v.target,v.label||''].join(':');
    if(relationships.has(k))fail('已有相同的实体或类关系，不能重复创建。');
    relationships.add(k);
   }
  }
 }
 if(doc.family==='timeline'&&!doc.rows.some(r=>r.type==='event'))fail('时间线至少保留一个时间点。');
}
function read(source){
 validateMermaidSource(source);
 const doc=parseExtraDiagram(source);
 if(!doc||!supported.includes(doc.family)||doc.rows.length>55)return null;
 validate(doc);
 return doc;
}
function rowLabel(doc,r,i,section){
 const [type]=diagramSchemas[doc.family][r.type];
 const v=r.values;
 if(r.type==='task')return clean(type+' · '+(section?section+' / ':'')+v.name+'（'+v.id+'）');
 if(r.type==='field'||r.type==='member')return clean(type+' · '+v.owner+' / '+v.member);
 if(r.type==='relation')return clean(type+' · '+v.source+' → '+v.target+' · '+v.label+'（第 '+(i+1)+' 项）');
 return clean(type+' · '+v[primary[r.type]]+'（第 '+(i+1)+' 项）');
}
export function describeAiExtra(source){
 try{
  const doc=read(source);if(!doc)return undefined;
  const schema=diagramSchemas[doc.family],entities=doc.rows.filter(r=>r.type==='block').map(r=>[r.values.id,r.values.id]);
  let section='';
  const path=[];
  return {kind:doc.family==='mindmap'?'mindmapDiagram':doc.family,objects:doc.rows.map((r,i)=>{
   if(r.type==='section')section=r.values.text;
   if(r.type==='node'){const depth=Number(r.values.depth);path.splice(depth);path.push(clean(r.values.text,33));}
   const separate=doc.family==='timeline'&&r.type==='event'?timelineItems(r):[];
   return {id:'r'+(i+1),label:r.type==='node'?clean(path.join(' / ')+'（第 '+(i+1)+' 项）'):rowLabel(doc,r,i,section),fields:[...schema[r.type][1].filter(([key])=>r.type!=='node'||key!=='depth').map(([key,label,initial,choices])=>{
    const refer=['owner','source','target'].includes(key)&&entities.length&&entities.length<=24?entities:undefined;
    return {key,label:r.type==='node'&&key==='text'?'节点显示名称（纯文字；用户指定新名称时原位替换，无须另提供正文或公式）':label,value:r.values[key]??initial,...(choices||refer?{choices:choices||refer}:{})};
   }),...(separate.length>1&&separate.length<=12?separate.map((value,index)=>({key:'event-'+(index+1),label:'第 '+(index+1)+' 个事件（文字原样，其他事件不动）',value})):[])]};
  })};
 }catch{return undefined;}
}
function attrs(schema,rowType,values,family){
 if(!Object.hasOwn(schema,rowType)||!record(values))fail('当前图表不支持这种对象。');
 const defs=schema[rowType][1];
 if(Object.keys(values).some(k=>!defs.some(([x])=>x===k)))fail('该对象不支持指定字段。');
 const output={};
 for(const [key,caption,initial,options] of defs){
  if(!Object.hasOwn(values,key)&&!['key','label','flag','visibility','method'].includes(key))fail('新增对象缺少 '+caption+'。');
  const v=Object.hasOwn(values,key)?values[key]:initial;
  output[key]=checkValue(v,caption,options,family);
 }
 return output;
}
function checkValue(v,caption,options,family){
 if(typeof v!=='string'||v.length>MAX_MERMAID_BYTES||/[<>\x00-\x1f\x7f]/u.test(v)||options&&!options.some(([val])=>val===v.trim()))fail(caption+'格式或选项无效。');
 return v.trim();
}
export function applyAiExtra(source,commands){
 const doc=read(source);
 if(!doc)fail('这张图包含当前无法安全编辑的语法，请先手动确认。');
 if(!Array.isArray(commands)||!commands.length||commands.length>8)fail('每轮支持 1–8 项图表调整。');
 const schema=diagramSchemas[doc.family],refs=new Map(doc.rows.map((r,i)=>['r'+(i+1),r])),details=[];
 const get=id=>{const row=refs.get(id);if(!row||!doc.rows.includes(row))fail('找不到本图里的指定对象。');return row;};
 const summary=r=>clean(r.values[primary[r.type]]||r.type,100);
 let removals=0,disconnects=0;
 for(const cmd of commands){
  if(exact(cmd,['type','id','field','value'])&&cmd.type==='set'){
   const r=get(cmd.id),field=schema[r.type][1].find(([key])=>key===cmd.field);
   if(doc.family==='timeline'&&r.type==='event'&&/^event-(?:[1-9]|1[012])$/u.test(cmd.field)){
    const items=timelineItems(r),i=Number(cmd.field.slice(6))-1;
    if(items.length<2||items.length>12||i>=items.length)fail('当前时间点未提供这个事件字段。');
    const text=checkValue(cmd.value,'事件文字');if(items[i]===text)continue;
    items[i]=text;setTimelineItems(r,items);details.push('更新第 '+(i+1)+' 个事件');continue;
   }
   if(!field||r.type==='node'&&cmd.field==='depth')fail('该对象没有可修改的指定字段。');
   const value=checkValue(cmd.value,field[1],field[3],doc.family),old=r.values[cmd.field];if(old===value)continue;
   if(cmd.field==='id'&&['task','block'].includes(r.type)){
    if(!identifier.test(value)||doc.rows.some(x=>x!==r&&x.type===r.type&&x.values.id===value))fail('新标识不合法或已存在。');
    if(r.type==='task')for(const x of doc.rows)if(x.type==='task'&&deps(x.values.start).includes(old)){
     x.values.start='after '+deps(x.values.start).map(d=>d===old?value:d).join(' ');
    }
    if(r.type==='block')for(const x of doc.rows)for(const key of ['owner','source','target'])if(x.values[key]===old)x.values[key]=value;
   }
   r.values[cmd.field]=value;
   details.push(field[1]+'：「'+(old||'未设置')+'」→「'+(value||'未设置')+'」');
  }else if(doc.family==='mindmap'&&exact(cmd,['type','id','parent','label'])&&cmd.type==='addChild'){
   const parent=get(cmd.parent),depth=Number(parent.values.depth)+1;
   if(typeof cmd.id!=='string'||!/^new[1-8]$/u.test(cmd.id)||refs.has(cmd.id)||depth>12||doc.rows.length>=55)fail('分支的标识或层级无效。');
   const r={type:'node',values:{depth:String(depth),text:checkValue(cmd.label,'分支名称'),shape:'default'}};
   let pos=doc.rows.indexOf(parent)+1;
   while(pos<doc.rows.length&&Number(doc.rows[pos].values.depth)>=depth)pos++;
   doc.rows.splice(pos,0,r);refs.set(cmd.id,r);
   details.push('在「'+parent.values.text+'」下新增「'+r.values.text+'」');
  }else if(doc.family!=='mindmap'&&exact(cmd,['type','id','rowType','values','after'])&&cmd.type==='addRow'){
   if(typeof cmd.id!=='string'||!/^new[1-8]$/u.test(cmd.id)||refs.has(cmd.id))fail('新增对象标识重复或无效。');
   const v=attrs(schema,cmd.rowType,cmd.values,doc.family),r={type:cmd.rowType,values:v};
   const anchor=cmd.after===''?undefined:get(cmd.after);
   if(cmd.after!==''&&typeof cmd.after!=='string')fail('新增位置无效。');
   let pos=anchor?doc.rows.indexOf(anchor)+1:doc.rows.length;
   if(r.type==='block')pos=doc.rows.length;
   if((r.type==='task'||r.type==='event')&&anchor&&!['task','event','section'].includes(anchor.type))fail('新任务或事件应放在分组或同类对象之后。');
   doc.rows.splice(pos,0,r);refs.set(cmd.id,r);
   details.push('新增'+schema[r.type][0]+'「'+summary(r)+'」');
  }else if(exact(cmd,['type','id'])&&(cmd.type==='removeRow'||doc.family==='mindmap'&&cmd.type==='removeNode')){
   const r=get(cmd.id),i=doc.rows.indexOf(r),v=r.values;
   if(r.type==='node'&&(i===0||Number(doc.rows[i+1]?.values.depth)>Number(v.depth)))fail('此思维导图只允许删除指定叶节点，不能删除中心或整个分支。');
   if(r.type==='task'&&doc.rows.some(x=>x!==r&&x.type==='task'&&deps(x.values.start).includes(v.id)))fail('仍有任务依赖它，请先明确更改这些依赖。');
   if(r.type==='block'&&doc.rows.some(x=>x!==r&&[x.values.owner,x.values.source,x.values.target].includes(v.id)))fail('该实体或类仍有字段或关系，请先明确移除这些对象。');
   if(r.type==='section'&&['task','event'].includes(doc.rows[i+1]?.type))fail('不能直接移除有内容的分组，请先处理分组中的对象。');
   doc.rows.splice(i,1);
   r.type==='relation'?disconnects++:removals++;
   details.push('移除'+schema[r.type][0]+'「'+summary(r)+'」');
  }else fail('该操作不适用于当前图表。');
 }
 if(!details.length)return {source,detail:[],removals,disconnects};
 validate(doc);
 const next=writeExtraDiagram(doc);
 if(!read(next))fail('改动后的图形未通过结构验证，原件未修改。');
 return {source:next,detail:details,removals,disconnects};
}
