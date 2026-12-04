import {validateMermaidSource} from '../renderer/diagram-guard.mjs';
import {timelineLabel,timelinePeriod,encodeTimelineLabel,decodeTimelineLabel} from './diagram-labels.mjs';
const ID=/^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const plain=/^(?!.*%%)[\p{L}\p{M}\p{N} ._，。！？、（）《》〈〉“”‘’「」『』【】：；…—–%·@+/-]+$/u;
const color=/^%% qy-studio-accent: (#[0-9a-f]{6})$/i;
const duration=/^(?:\d{4}-\d{2}-\d{2}|\d{1,4}(?:ms|s|m|h|d|w)|after [A-Za-z]\w*(?: [A-Za-z]\w*){0,5})$/;
const mindShapes={circle:['((','))'],rect:['[',']'],round:['(',')'],hexagon:['{{','}}']};
const boxChoices=[['default','默认'],['rect','矩形'],['round','圆角'],['circle','圆形'],['hexagon','六边形']];
const visibility=['+','-','#','~',''];
const rel=['*--','o--','-->','<|--','..>','--','<|..'];
const card=['||--||','||--o{','||--|{','}o--||','}|--||','}o--o{','}|--|{'];
export const diagramSchemas={
 gantt:{
  title:['标题',[['text','标题','项目计划']]],section:['分组',[['text','分组名称','新阶段']]],
  task:['任务',[['name','任务名称','新任务'],['id','任务标识','task1'],['flag','状态','', [['','一般'],['done','已完成'],['active','进行中'],['crit','关键'],['milestone','里程碑']]],['start','开始日期或依赖','2026-12-03'],['finish','结束日期或工期','1d']]],
 },
 timeline:{
  title:['标题',[['text','标题','项目时间线']]],section:['分组',[['text','分组名称','新阶段']]],
  event:['时间点',[['period','时间 / 阶段','新阶段'],['events','事件（用 ｜ 分隔）','新事件']]],
 },
 mindmap:{
  node:['分支',[['depth','层级（中心为 0）','1'],['text','分支名称','新分支'],['shape','节点形状','default',boxChoices]]],
 },
 classDiagram:{
  block:['类',[['id','类名','NewClass']]],
  member:['成员',[['owner','归属类','NewClass'],['visibility','可见性','+',visibility.map(x=>[x,({'+':'公开','-':'私有','#':'受保护','~':'包内','':'默认'})[x]])],['type','类型（方法可空）','String'],['member','成员名称','field'],['method','成员类型','no',[['no','字段'],['yes','方法']]]]],
  relation:['关系',[['source','起点','ClassA'],['style','关系类型','-->',rel.map((n,i)=>[n,['组合','聚合','关联','继承','依赖','连接','实现'][i]])],['target','终点','ClassB'],['label','说明','']]],
 },
 erDiagram:{
  block:['实体',[['id','实体名','NEW_ENTITY']]],
  field:['实体字段',[['owner','归属实体','NEW_ENTITY'],['type','数据类型','string'],['member','字段名','name'],['key','键类型','',[['','无'],['PK','主键'],['FK','外键'],['UK','唯一键']]]]],
  relation:['关系',[['source','起点','ENTITY_A'],['style','基数','||--o{',card.map((n,i)=>[n,['一对一','一对零或多','一对一或多','零或多对一','一或多对一','零或多对零或多','一或多对一或多'][i]])],['target','终点','ENTITY_B'],['label','关系名称','包含']]],
 },
};
const row=(type,values)=>({type,values});
// Actual Mermaid event boundaries are colons in source, not either pipe.
// Retain the structural array across structuredClone; the old combined
// form remains human-editable and still accepts its spaced separator.
const displayEvents=items=>items.length>1&&items.some(s=>/[|｜]/u.test(s))?JSON.stringify(items):items.join(' ｜ ');
export function setTimelineItems(r,items){r.eventItems=items.slice();r.values.events=displayEvents(items);return r;}
export const timelineEventRow=(period,items)=>setTimelineItems(row('event',{period}),items);
export function timelineItems(r){
 const field=r.values.events,old=r.eventItems;
 if(old&&field===displayEvents(old))return old.slice();
 // A one-event field is literal text; adding another event is a structural action.
 if(old?.length===1)return [field];
 if(field.trimStart().startsWith('['))try{
  const list=JSON.parse(field);if(Array.isArray(list)&&list.length>0&&list.every(s=>typeof s==='string'))return list;
 }catch{/* ordinary editorial text */}
 return old?field.split(/\s+[|｜]\s+/u):field.split(/\s*[|｜]\s*/u);
}
function record(lines,family){
 const result={family,rows:[],accent:'',dateFormat:'YYYY-MM-DD',axisFormat:'%m-%d'};
 let block='',baseIndent=null;
 for(const raw of lines){
  const line=raw.trim();if(!line)continue;
  const c=color.exec(line);if(c){result.accent=c[1];continue;}
  let m;
  if(family==='mindmap'){
   const indent=raw.match(/^ */)[0].length;if(baseIndent===null)baseIndent=indent;
   const depth=(indent-baseIndent)/2,form=/^([A-Za-z][A-Za-z0-9_]{0,39})([^A-Za-z0-9_].*)$/.exec(line);
   let shape='default',text=line,id='';
   if(form){
    for(const [k,[a,b]] of Object.entries(mindShapes)){
     if(form[2].startsWith(a)&&form[2].endsWith(b)&&plain.test(form[2].slice(a.length,-b.length))){
      [shape,text,id]=[k,form[2].slice(a.length,-b.length),form[1]];break;
     }
    }
   }
   if(!Number.isInteger(depth)||depth<0||depth>12||!plain.test(text))return null;
   result.rows.push(row('node',{depth:String(depth),text,shape,...id?{id}:{}}));continue;
  }
  if(family==='timeline'||family==='gantt'){
   const word=/^(title|section) (.+)$/.exec(line);
   if(word){const text=family==='timeline'?decodeTimelineLabel(word[2]):word[2];if(text!==null&&(family==='timeline'?timelineLabel:plain).test(text)){result.rows.push(row(word[1],{text}));continue;}}
   if(family==='gantt'&&(m=/^(dateFormat|axisFormat) ([A-Za-z0-9%/.-]+)$/.exec(line))){result[m[1]]=m[2];continue;}
   if(family==='timeline'){
    const [period,...events]=line.split(/\s*:\s*/).map(decodeTimelineLabel);if(period===null||!timelinePeriod(period)||!events.length||events.some(x=>x===null||!timelineLabel.test(x)))return null;
    result.rows.push(timelineEventRow(period,events));continue;
   }
   m=/^([^:]+)\s*:\s*(.+)$/.exec(line);if(!m)return null;
   const [name,parts]=[m[1].trim(),m[2].split(',').map(x=>x.trim())];
   const flag=parts.length===4?parts.shift():'';
   if(!plain.test(name)||parts.length!==3||!ID.test(parts[0])||!duration.test(parts[1])||!duration.test(parts[2])||!['','done','active','crit','milestone'].includes(flag))return null;
   result.rows.push(row('task',{name,flag,id:parts[0],start:parts[1],finish:parts[2]}));continue;
  }
  if(block){
   if(line==='}'){block='';continue;}
   if(family==='classDiagram'){
    m=/^([+\-#~]?)(?:([A-Za-z]\w*) )?([A-Za-z]\w*)(\(\))?$/.exec(line);
    if(!m)return null;
    result.rows.push(row('member',{owner:block,visibility:m[1],type:m[2]||'',member:m[3],method:m[4]?'yes':'no'}));continue;
   }
   m=/^([A-Za-z]\w*) ([A-Za-z]\w*)(?: (PK|FK|UK))?$/.exec(line);
   if(!m)return null;
   result.rows.push(row('field',{owner:block,type:m[1],member:m[2],key:m[3]||''}));continue;
  }
  m=(family==='classDiagram'?/^class ([A-Za-z]\w*) \{$/:/^([A-Za-z]\w*) \{$/).exec(line);
  if(m){block=m[1];result.rows.push(row('block',{id:block}));continue;}
  m=/^(\w+)\s+(\S+)\s+(\w+)(?:\s*:\s*(.+))?$/.exec(line);
  if(!m||!(family==='classDiagram'?rel:card).includes(m[2])||m[4]&&!plain.test(m[4]))return null;
  result.rows.push(row('relation',{source:m[1],style:m[2],target:m[3],label:m[4]||''}));
 }
 return !block&&result.rows.length&&result.rows.length<=100?result:null;
}
export function parseExtraDiagram(s){
 const input=s.trim().split(/\r?\n/),family=input.shift()?.trim();
 if(!Object.hasOwn(diagramSchemas,family||''))return null;
 const doc=record(input,family);if(!doc)return null;
 try{writeExtraDiagram(doc);return doc;}catch{return null;}
}
const v=(input,fn,msg)=>{const s=String(input||'').trim();if(!fn.test(s))throw Error(msg);return s;};
const name=x=>v(x,plain,'请输入有效的单行名称或说明');
const id=x=>v(x,ID,'标识应以字母开头，只含字母、数字、下划线');
export function writeExtraDiagram(doc){
 const {family,rows}=doc;
 if(!Object.hasOwn(diagramSchemas,family)||!rows.length||rows.length>100)throw Error('结构内容应为 1–100 项');
 const out=[family];
 if(family==='gantt')out.push(' dateFormat '+v(doc.dateFormat,/^[A-Za-z0-9%/.-]+$/,'日期格式无效'),' axisFormat '+v(doc.axisFormat,/^[A-Za-z0-9%/.-]+$/,'日期格式无效'));
 if(['gantt','timeline'].includes(family)){
  const ids=new Set(rows.filter(r=>r.type==='task').map(r=>id(r.values.id)));if(family==='gantt'&&ids.size!==rows.filter(r=>r.type==='task').length)throw Error('任务标识不得重复');
  if(family==='gantt'){
   const map=new Map(rows.filter(r=>r.type==='task').map(r=>[r.values.id,r.values.start]));
   const state=new Map();
   const visit=(key)=>{if(state.get(key)===1)throw Error('任务依赖不能成环');if(state.get(key)===2)return;state.set(key,1);for(const dep of map.get(key)?.startsWith('after ')?map.get(key).slice(6).split(' '):[])if(map.has(dep))visit(dep);state.set(key,2);};
   for(const key of ids)visit(key);
  }
  for(const entry of rows){const {type,values:a}=entry;
   if(type==='section'||type==='title'){out.push(' '+type+' '+(family==='timeline'?encodeTimelineLabel(v(a.text,timelineLabel,'时间线标题或分组须是安全的单行文字')):name(a.text)));continue;}
   if(family==='timeline'&&type==='event'){
    const period=v(a.period,timelineLabel,'时间线时期须是安全的单行文字');
    if(!timelinePeriod(period))throw Error('时间线时期不能以 Mermaid 的保留指令或注释开始');
    const parts=timelineItems(entry).map(x=>encodeTimelineLabel(v(x,timelineLabel,'时间线事件须是安全的单行文字')));
    out.push(' '+encodeTimelineLabel(period)+' : '+parts.join(' : '));continue;
   }
   if(family==='gantt'&&type==='task'){
    const start=v(a.start,duration,'开始日期使用 YYYY-MM-DD，或填写 after 加前置任务标识'),finish=v(a.finish,duration,'结束时间使用 YYYY-MM-DD，或填写工期如 3d');
    if(start.startsWith('after ')&&start.slice(6).split(' ').some(x=>!ids.has(x)||x===a.id))throw Error('依赖任务不存在，或任务引用了自身');
    if(!['','done','active','crit','milestone'].includes(a.flag))throw Error('任务状态不支持');
    out.push(' '+name(a.name)+' :'+[a.flag,id(a.id),start,finish].filter(Boolean).join(', '));continue;
   }
   throw Error('该行不是当前图形支持的类型');
  }
 }else if(family==='mindmap'){
  let previous=-1;
  const originalIds=new Set(rows.map(r=>r.values.id).filter(Boolean)),generated=new Set(originalIds);
  for(const [i,{type,values:a}] of rows.entries()){
   const depth=Number(a.depth);
   if(type!=='node'||!Number.isInteger(depth)||depth!==0&&i===0||depth===0&&i>0||depth>previous+1||depth<0||depth>12)throw Error('只有第一个节点可为 0 层，子节点最多比上一行深一层');
   const label=name(a.text),shape=a.shape||(i===0?'circle':'default');previous=depth;
   if(shape!=='default'&&!Object.hasOwn(mindShapes,shape))throw Error('节点形状不支持');
   const [left,right]=mindShapes[shape]||['',''];
   const ident=a.id?id(a.id):i===0&&!originalIds.has('root')?'root':unique('StudioBranch',generated);
   if(shape!=='default')generated.add(ident);
   out.push(' '.repeat(1+depth*2)+(shape==='default'?label:ident+left+label+right));
  }
 }else{
  const blocks=rows.filter(r=>r.type==='block').map(r=>id(r.values.id)),seen=new Set(blocks);
  if(blocks.length!==seen.size)throw Error('类名或实体名不能重复');
  for(const r of rows)if((r.type==='member'||r.type==='field')&&!seen.has(r.values.owner))throw Error('请为字段选择已存在的类或实体');
  const renderBlock=block=>{
   out.push(' '+(family==='classDiagram'?'class ':'')+block+' {');
   for(const {type,values:a} of rows)if(a.owner===block){
    if(type==='member'&&family==='classDiagram'&&visibility.includes(a.visibility)&&['yes','no'].includes(a.method)){
     out.push('  '+a.visibility+(a.type?id(a.type)+' ':'')+id(a.member)+(a.method==='yes'?'()':''));continue;
    }
    if(type==='field'&&family==='erDiagram'&&['','PK','FK','UK'].includes(a.key)){
     out.push('  '+id(a.type)+' '+id(a.member)+(a.key?' '+a.key:''));continue;
    }
    throw Error('字段类型无效');
   }
   out.push(' }');
  }
  for(const {type,values:a} of rows){
   if(type==='block'){renderBlock(a.id);continue;}
   if(type!=='relation')continue;
   if(!seen.has(a.source)||!seen.has(a.target))throw Error('请选择存在的关系起点和终点');
   if(!(family==='classDiagram'?rel:card).includes(a.style))throw Error('关系类型无效');
   const label=a.label?name(a.label):'';
   out.push(' '+id(a.source)+' '+a.style+' '+id(a.target)+(label||family==='erDiagram'?' : '+(label||'关联'):''));
  }
 }
 if(/^#[0-9a-f]{6}$/i.test(doc.accent))out.push('%% qy-studio-accent: '+doc.accent);
 return validateMermaidSource(out.join('\n'));
}

// Canvas operations use row identity rather than display labels, which are
// not unique in timelines, Gantt charts, and mind maps.
export function extraCanvasStructure(d){
 switch(d.family){
  case 'gantt': return {types:[['task','任务'],['milestone','里程碑'],['section','分组']],connect:true,newLabel:'添加排期项'};
  case 'timeline': return {types:[['event','时间点'],['event-item','事件'],['section','分组']],connect:false,newLabel:'添加时间线项'};
  case 'mindmap': return {types:[['branch','分支']],connect:true,newLabel:'添加分支'};
  case 'classDiagram': return {types:[['class','类'],['field','字段'],['method','方法']],connect:true,newLabel:'添加类图元素'};
  case 'erDiagram': return {types:[['entity','实体'],['field','字段']],connect:true,newLabel:'添加实体图元素'};
  default:return null;
 }
}
const unique=(base,used)=>{let i=1;while(used.has(base+i))i++;return base+i;};
const label=(base,used)=>{if(!used.has(base))return base;let i=2;while(used.has(base+' '+i))i++;return base+' '+i;};
export function appendExtraCanvasObject(doc,shape,anchor){
 if(!extraCanvasStructure(doc)?.types.some(([s])=>s===shape))throw Error('不支持添加此元素');
 const d=structuredClone(doc),rows=d.rows,used=k=>new Set(rows.map(r=>r.values[k]));
 if(shape==='section') {
  // A new group at the end needs a first item to be visible in Mermaid.
  rows.push(row('section',{text:label('新分组',used('text'))}));
  return appendExtraCanvasObject(d,d.family==='gantt'?'task':'event');
 }
 if(d.family==='gantt'){
  const first=rows.find(r=>r.type==='task');
  if(!first&&d.dateFormat!=='YYYY-MM-DD')throw Error('请先设置可识别的起始日期');
  const start=rows[anchor]?.type==='task'?'after '+rows[anchor].values.id:first?.values.start||'2026-12-03';
  rows.push(row('task',{id:unique('task',used('id')),name:label(shape==='milestone'?'新里程碑':'新任务',used('name')),flag:shape==='milestone'?'milestone':'',start,finish:shape==='milestone'?'0d':'1d'}));
 }else if(d.family==='timeline'){
  const selected=rows[anchor]?.type==='event'?rows[anchor]:rows.findLast(r=>r.type==='event');
  if(shape==='event-item'&&selected){
   const items=timelineItems(selected);
   setTimelineItems(selected,[...items,label('新事件',new Set(items))]);
  }else rows.push(row('event',{period:label('新阶段',used('period')),events:'新事件'}));
 }else if(d.family==='mindmap'){
  const parent=rows[anchor]?.type==='node'?anchor:0,depth=Number(rows[parent]?.values.depth)+1;
  if(!Number.isInteger(depth)||depth>12)throw Error('此处不能再增加一层');
  let i=parent+1;while(i<rows.length&&Number(rows[i].values.depth)>=depth)i++;
  rows.splice(i,0,row('node',{depth:String(depth),text:label('新分支',used('text')),shape:'default'}));
 }else{
  const first=rows.find(r=>r.type==='block'),selected=rows[anchor]?.type==='block'?rows[anchor]:undefined;
  if(shape==='class'||shape==='entity'){
   const id=unique(shape==='class'?'NewClass':'NEW_ENTITY',used('id'));
   rows.push(row('block',{id}));
   if(shape==='entity')rows.push(row('field',{owner:id,type:'string',member:'id',key:'PK'}));
  }else{
   const owner=(selected||first)?.values.id;if(!owner)throw Error('请先添加一个类或实体');
   const words=new Set(rows.filter(r=>r.values.owner===owner).map(r=>r.values.member));
   rows.push(d.family==='classDiagram'?row('member',{owner,visibility:'+',type:shape==='method'?'':'String',member:unique(shape==='method'?'method':'field',words),method:shape==='method'?'yes':'no'}):row('field',{owner,type:'string',member:unique('field',words),key:''}));
  }
 }
 return writeExtraDiagram(d);
}
export function appendExtraCanvasConnection(doc,a,b){
 const d=structuredClone(doc),from=d.rows[a],to=d.rows[b];
 if(!from||!to||a===b)throw Error('请选择两个不同的图形');
 if(d.family==='gantt'&&from.type==='task'&&to.type==='task'){
  const dependencies=to.values.start.startsWith('after ')?to.values.start.slice(6).split(' '):[];
  if(dependencies.includes(from.values.id))throw Error('这两个任务已经连接');
  to.values.start='after '+[...dependencies,from.values.id].join(' ');
 }else if(d.family==='mindmap'&&from.type==='node'&&to.type==='node'){
  // Connect parent → branch, moving the full subtree, not arbitrary lines.
  const before=Number(to.values.depth),depth=Number(from.values.depth)+1;
  if(before===0)throw Error('中心节点不能移动');
  let end=b+1;while(end<d.rows.length&&Number(d.rows[end].values.depth)>before)end++;
  if(a>b&&a<end)throw Error('不能将分支连接到自己的子分支');
  const branch=d.rows.splice(b,end-b);
  const parent=d.rows.indexOf(from);let i=parent+1;while(i<d.rows.length&&Number(d.rows[i].values.depth)>=depth)i++;
  for(const item of branch)item.values.depth=String(Number(item.values.depth)+depth-before);
  d.rows.splice(i,0,...branch);
 }else if((d.family==='classDiagram'||d.family==='erDiagram')&&from.type==='block'&&to.type==='block'){
  d.rows.push(row('relation',{source:from.values.id,target:to.values.id,style:d.family==='classDiagram'?'-->':'||--o{',label:label('新关系',new Set(d.rows.map(r=>r.values.label)))}));
 }else throw Error('所选图形不能连接');
 return writeExtraDiagram(d);
}
