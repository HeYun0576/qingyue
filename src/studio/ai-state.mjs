import {validateMermaidSource} from '../renderer/diagram-guard.mjs';

const terminal='[*]',idRx=/^[A-Za-z][A-Za-z0-9_]{0,31}$/u;
const fail=message=>{throw Error(message);};
const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const id=value=>{
 if(typeof value!=='string'||!idRx.test(value)||/^(?:state|direction|note|end)$/iu.test(value))fail('状态标识应为 1–32 位字母、数字或下划线，以字母开头。');
 return value;
};
function label(value,empty=false){
 if(typeof value!=='string'||!empty&&!value.trim()||/["<>\x00-\x1f\x7f{}\[\]\\]/u.test(value))fail('状态文字须为安全的单行文本。');
 return value.trim();
}
function read(source){
 if(typeof source!=='string'||source.length>12000)fail('状态图超出编辑范围。');
 validateMermaidSource(source);
 const lines=source.trim().split('\n');
 if(!/^stateDiagram-v2\s*$/u.test(lines.shift()||''))return undefined;
 const rows=[],nodes=new Map(),edges=[];
 const node=name=>{
  if(!nodes.has(name))nodes.set(name,{name,text:name,explicit:false});
  return nodes.get(name);
 };
 for(const raw of lines){
  const line=raw.trim();if(!line)continue;
  let m;
  if((m=/^state "([^"]+)" as ([A-Za-z][A-Za-z0-9_]*)$/u.exec(line))){
   const current=node(id(m[2]));
   if(current.explicit)fail('状态图包含重复状态标识。');
   current.explicit=true;current.text=label(m[1]);rows.push({kind:'state',item:current});
  }else if((m=/^(\[\*\]|[A-Za-z][A-Za-z0-9_]*)\s+-->\s+(\[\*\]|[A-Za-z][A-Za-z0-9_]*)(?:\s*:\s*(.+))?$/u.exec(line))){
   const from=m[1]===terminal?terminal:id(m[1]),to=m[2]===terminal?terminal:id(m[2]);
   for(const value of [from,to])if(value!==terminal)node(value);
   const edge={from,to,label:label(m[3]||'',true)};
   edges.push(edge);rows.push({kind:'edge',item:edge});
  }else fail('该图使用嵌套、注释或自定义状态语法，需手工编辑。');
 }
 const doc={rows,nodes,edges};
 validate(doc);
 return doc;
}
function validate({nodes,edges}){
 if(!nodes.size||nodes.size+edges.length>55)fail('状态图至少保留一个状态，状态与连线合计最多 55 项。');
 const used=new Set();
 for(const edge of edges){
  if(edge.from===terminal&&edge.to===terminal||[edge.from,edge.to].some(x=>x!==terminal&&!nodes.has(x)))fail('迁移两端需为已有状态或起终点。');
  const key=JSON.stringify([edge.from,edge.to,edge.label]);
  if(used.has(key))fail('存在相同的状态迁移，不能重复添加。');
  used.add(key);
 }
}
const describeNode=(doc,name)=>name===terminal?'起终点':doc.nodes.get(name)?.text||name;
export function describeAiState(source){
 try{
  const doc=read(source);if(!doc)return undefined;
  const choices=[[terminal,'起终点'],...[...doc.nodes].map(([name,state])=>[name,(state.text+'（'+name+'）').slice(0,98)])];
  return {kind:'state',objects:[
   ...[...doc.nodes.values()].map(n=>({id:'s-'+n.name,label:('状态 · '+n.text+'（'+n.name+'）').slice(0,150),fields:[{key:'text',label:'状态名',value:n.text}]})),
   ...doc.edges.map((e,i)=>({id:'e'+(i+1),label:('迁移 '+(i+1)+' · '+describeNode(doc,e.from)+' → '+describeNode(doc,e.to)+' · '+e.label).slice(0,150),fields:[
    {key:'label',label:'迁移说明',value:e.label},
    ...['from','to'].map(key=>({key,label:key==='from'?'起点':'终点',value:e[key],...(choices.length<=24?{choices}:{})})),
   ]})),
  ]};
 }catch{return undefined;}
}
export function applyAiState(source,commands){
 const doc=read(source);
 if(!doc)fail('请先选中可原位编辑的平面状态图。');
 if(!Array.isArray(commands)||!commands.length||commands.length>8)fail('每轮支持 1–8 项状态图调整。');
 const edgeRefs=new Map(doc.edges.map((e,i)=>['e'+(i+1),e]));
 const stateFor=key=>typeof key==='string'&&key.startsWith('s-')?doc.nodes.get(key.slice(2)):undefined;
 const edgeFor=key=>{const e=edgeRefs.get(key);return doc.edges.includes(e)?e:undefined;};
 const endpoint=value=>{if(value===terminal||doc.nodes.has(value))return value;return fail('迁移只能连接本图已有状态。');};
 const detail=[];let removals=0,disconnects=0;
 for(const cmd of commands){
  if(exact(cmd,['type','id','field','value'])&&cmd.type==='set'){
   const n=stateFor(cmd.id),e=edgeFor(cmd.id);
   if(n&&cmd.field==='text'){
    const next=label(cmd.value);if(next===n.text)continue;
    detail.push('状态「'+n.text+'」→「'+next+'」');n.text=next;
    if(!n.explicit){n.explicit=true;doc.rows.push({kind:'state',item:n});}
   }else if(e&&['from','to','label'].includes(cmd.field)){
    const next=cmd.field==='label'?label(cmd.value,true):endpoint(cmd.value);
    if(next===e[cmd.field])continue;
    detail.push('调整「'+describeNode(doc,e.from)+' → '+describeNode(doc,e.to)+'」的'+({from:'起点',to:'终点',label:'说明'}[cmd.field]));
    e[cmd.field]=next;
   }else fail('找不到本图的状态、迁移或对应属性。');
  }else if(exact(cmd,['type','id','label'])&&cmd.type==='addState'){
   const name=id(cmd.id);if(doc.nodes.has(name))fail('状态标识已存在。');
   const n={name,text:label(cmd.label),explicit:true};doc.nodes.set(name,n);doc.rows.push({kind:'state',item:n});
   detail.push('新增状态「'+n.text+'」');
  }else if(exact(cmd,['type','from','to','label'])&&cmd.type==='addTransition'){
   const e={from:endpoint(cmd.from),to:endpoint(cmd.to),label:label(cmd.label,true)};doc.edges.push(e);doc.rows.push({kind:'edge',item:e});
   detail.push('新增迁移「'+describeNode(doc,e.from)+' → '+describeNode(doc,e.to)+'」');
  }else if(exact(cmd,['type','id'])&&cmd.type==='removeTransition'){
   const e=edgeFor(cmd.id);if(!e)fail('找不到本图指定的迁移。');
   doc.edges.splice(doc.edges.indexOf(e),1);doc.rows=doc.rows.filter(r=>r.item!==e);disconnects++;
   detail.push('移除迁移「'+describeNode(doc,e.from)+' → '+describeNode(doc,e.to)+'」');
  }else if(exact(cmd,['type','id'])&&cmd.type==='removeState'){
   const n=stateFor(cmd.id);if(!n)fail('找不到该状态；起终点不能作为状态删除。');
   if(doc.edges.some(e=>e.from===n.name||e.to===n.name))fail('状态仍被迁移引用，请先明确处理对应连线。');
   doc.nodes.delete(n.name);doc.rows=doc.rows.filter(r=>r.item!==n);removals++;
   detail.push('移除状态「'+n.text+'」');
  }else fail('本图不支持这项状态操作。');
 }
 if(!detail.length)return {source,detail,removals,disconnects};
 validate(doc);
 const updated='stateDiagram-v2\n'+doc.rows.map(({kind,item:x})=>kind==='state'?' state "'+x.text+'" as '+x.name:' '+x.from+' --> '+x.to+(x.label?' : '+x.label:'')).join('\n');
 if(!read(updated))fail('修改没有通过状态图验证，原件未改。');
 return {source:updated,detail,removals,disconnects};
}
