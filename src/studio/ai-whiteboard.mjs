import {encodeScene,normalizeScene} from './scenes.mjs';

const shapeTypes=[['rectangle','矩形'],['ellipse','椭圆'],['diamond','菱形']];
const shape=e=>shapeTypes.some(([type])=>type===e.type);
const fail=msg=>{throw Error(msg);};
const clean=(s,n=120)=>String(s||'').replace(/[\x00-\x1f\x7f]/gu,' ').trim().slice(0,n);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const hex=/^#[a-f0-9]{6}$/i;
const text=v=>{
 if(typeof v!=='string'||!v.trim()||/[<>\x00-\x1f\x7f]/u.test(v))fail('请输入安全的普通单行文字。');
 return v.trim();
};
const coordinate=v=>{
 if((typeof v!=='number'&&typeof v!=='string')||v===''||!Number.isFinite(Number(v))||Math.abs(Number(v))>6000)
  fail('白板位置应是 -6000 至 6000 之间的数字。');
 return Number(v);
};
const field=(key,label,value,type)=>({key,label,value:String(value??''),...(type?{type}:{})});
const standalone=e=>!e.locked&&!e.frameId&&!e.groupIds?.length&&!e.angle;
const simpleArrow=e=>e.type==='arrow'&&!e.elbowed&&!e.angle&&e.points?.length===2&&!e.frameId&&!e.groupIds?.length;
const canMove=e=>standalone(e)&&(shape(e)||e.type==='text'&&!e.containerId);
const groupsFor=elements=>{
 const byId=new Map();
 for(const el of elements)for(const id of el.groupIds??[]){
  if(typeof id!=='string')continue;
  if(!byId.has(id))byId.set(id,[]);byId.get(id).push(el);
 }
 const groups=[...byId].filter(([groupId,items])=>items.length>=2&&items.every(el=>
  !el.locked&&!el.frameId&&el.type!=='frame'&&el.groupIds?.length===1&&el.groupIds[0]===groupId&&
  (!el.containerId||items.some(x=>x.id===el.containerId))&&
  !elements.some(t=>t.type==='text'&&t.containerId===el.id&&!items.includes(t))
 ));
 return new Map(groups.slice(0,Math.max(0,54-elements.length)).map(([groupId,items],i)=>['group-'+(i+1),{groupId,items}]));
};
const groupNames=(items,elements)=>items.filter(e=>shape(e)||e.type==='text'&&!e.containerId).map(e=>clean((e.type==='text'?e:elements.find(t=>t.type==='text'&&t.containerId===e.id))?.text||e.type,32));

function read(input){
 const scene=normalizeScene('whiteboard',input),elements=scene.elements;
 if(elements.length>52)fail('这张白板超出当前 AI 编辑对象上限。');
 const nodes=new Map(elements.map((e,i)=>['w'+(i+1),e]));
 return {...scene,nodes,groups:groupsFor(elements)};
}
export function describeAiWhiteboard(input){
 try{
  const s=read(input),idByEl=new Map([...s.nodes].map(([id,e])=>[e.id,id]));
  const objects=[{id:'canvas',label:'白板画布',fields:[field('background','画布背景色',s.appState.viewBackgroundColor,'color')]}];
  for(const [id,{items}] of s.groups)objects.push({id,label:clean('编组 · '+(groupNames(items,s.elements).join(' / ')||'无标题'),155),fields:[field('count','对象数量',items.length,'number')]});
  for(const [id,e] of s.nodes){
   if(!shape(e)&&!['text','arrow'].includes(e.type))continue;
   const label=(e.type==='text'?e:s.elements.find(t=>t.type==='text'&&t.containerId===e.id))?.text;
   const connect=e.type==='arrow'?' · '+(idByEl.get(e.startBinding?.elementId)||'未绑定')+' → '+(idByEl.get(e.endBinding?.elementId)||'未绑定'):'';
   const name=({rectangle:'矩形',ellipse:'椭圆',diamond:'菱形',arrow:'箭头',text:'文字'})[e.type];
   const fields=[field('stroke','线条或文字颜色',e.strokeColor,'color')];
   if(shape(e))fields.push(field('fill','填充色',e.backgroundColor,'color'));
   if(e.type==='text')fields.push(field('label','文字',e.originalText??label));
   if(canMove(e)){
    fields.push(field('x','横向坐标',Math.round(e.x),'number'),field('y','纵向坐标',Math.round(e.y),'number'));
   }
   objects.push({id,label:clean(name+' '+(label||'')+connect+(e.groupIds?.length?'（已编组）':'')+(canMove(e)?' · '+Math.round(e.width)+'×'+Math.round(e.height):'')+(e.locked?'（已锁定）':''),150),fields});
  }
  return {kind:'whiteboard',objects};
 }catch{return undefined;}
}
function bump(e){e.version=(Number.isSafeInteger(e.version)?e.version:0)+1;e.versionNonce=Math.floor(Math.random()*2**30);e.updated=Date.now();}
function edge(a,b){
 const ac=[a.x+a.width/2,a.y+a.height/2],bc=[b.x+b.width/2,b.y+b.height/2];
 const dx=bc[0]-ac[0],dy=bc[1]-ac[1],len=Math.hypot(dx,dy);
 if([a,b].some(e=>e.width<=0||e.height<=0)||len<4)fail('两个形状位置重叠，无法建立清楚的箭头。');
 const normalize=(e)=>{
  const x=Math.abs(dx)/(e.width/2),y=Math.abs(dy)/(e.height/2);
  return (e.type==='ellipse'?Math.hypot(x,y):e.type==='diamond'?x+y:Math.max(x,y));
 };
 const sa=1/normalize(a)+6/len,sb=1/normalize(b)+6/len;
 if(sa+sb>=1)fail('两个形状距离太近，无法保留箭头间距。');
 return [ac[0]+dx*sa,ac[1]+dy*sa,bc[0]-dx*sb,bc[1]-dy*sb];
}
function route(e,p){
 const [x,y,ex,ey]=p;Object.assign(e,{x,y,width:Math.abs(ex-x),height:Math.abs(ey-y),points:[[0,0],[ex-x,ey-y]],lastCommittedPoint:null});
}
export function applyAiWhiteboard(input,commands,convert){
 if(!Array.isArray(commands)||!commands.length||commands.length>8)fail('每轮支持 1–8 项白板修改。');
 const s=read(input),details=[],dirtyText=new Set();
 const elements=s.elements,refs=s.nodes,groups=s.groups;
 const get=id=>{
  const e=refs.get(id);
  if(!e||!elements.includes(e)||e.locked||!shape(e)&&!['text','arrow'].includes(e.type))fail('找不到可编辑的白板对象，或对象已锁定。');
  return e;
 };
 const find=x=>elements.find(e=>e.id===x);
 const label=e=>clean((e.type==='text'?e:elements.find(t=>t.type==='text'&&t.containerId===e.id))?.text||e.type);
 const groupOf=e=>e.groupIds?.length===1?[...groups.values()].find(g=>g.groupId===e.groupIds[0]):undefined;
 const getGroup=ref=>{
  const g=groups.get(ref);
  if(!g||g.items.some(el=>!elements.includes(el)||el.groupIds?.length!==1||el.groupIds[0]!==g.groupId||el.locked))
   fail('找不到可整体编辑的编组；嵌套、锁定或框架内编组请手动调整。');
  return g;
 };
 const bindable=e=>shape(e)&&!e.angle&&!e.frameId&&(!e.groupIds?.length||!!groupOf(e));
 const bound=e=>elements.filter(a=>a.type==='arrow'&&(a.startBinding?.elementId===e.id||a.endBinding?.elementId===e.id));
 const resizeArrow=e=>{
  const a=find(e.startBinding?.elementId),b=find(e.endBinding?.elementId);
  if(!simpleArrow(e)||e.locked||!a||!b||!shape(a)||!shape(b)||a.angle||b.angle)fail('该形状连接了复杂箭头，请用白板手动移动。');
  route(e,edge(a,b));bump(e);
 };
 const addRef=(ref,newElements)=>{
  if(typeof ref!=='string'||!/^new[1-8]$/.test(ref)||refs.has(ref)||!newElements.length||elements.length+newElements.length>52)fail('新对象标识重复或白板对象数超限。');
  if(newElements.some(e=>find(e.id)))fail('新对象标识冲突。');
  elements.push(...newElements);refs.set(ref,newElements[0]);return newElements[0];
 };
 let removals=0,disconnects=0;
 for(const cmd of commands){
  if(exact(cmd,['type','id','field','value'])&&cmd.type==='set'){
   if(cmd.id==='canvas'&&cmd.field==='background'){
    if(typeof cmd.value!=='string'||!hex.test(cmd.value))fail('请输入六位十六进制颜色。');
    if(s.appState.viewBackgroundColor!==cmd.value){s.appState.viewBackgroundColor=cmd.value;details.push('白板背景改为 '+cmd.value);}
    continue;
   }
   const e=get(cmd.id),name=label(e);
   if(cmd.field==='label'){
    const t=e.type==='text'?e:elements.find(el=>el.type==='text'&&el.containerId===e.id);
    if(!t||t.locked)fail('这个白板对象没有可编辑文字。');
    const next=text(cmd.value);
    if(t.originalText===next&&t.text===next)continue;
    t.text=next;t.originalText=next;dirtyText.add(t.id);bump(t);details.push('「'+name+'」改为「'+next+'」');
   }else if(cmd.field==='x'||cmd.field==='y'){
    if(!canMove(e))fail('组合、框架内或旋转对象请手动移动。');
    const value=coordinate(cmd.value),delta=value-e[cmd.field];if(!delta)continue;
    e[cmd.field]=value;bump(e);
    for(const t of elements.filter(t=>t.type==='text'&&t.containerId===e.id)){if(t.locked)fail('附属标签已锁定。');t[cmd.field]+=delta;bump(t);}
    for(const arrow of bound(e))resizeArrow(arrow);
    details.push('调整「'+name+'」的位置');
   }else if(cmd.field==='stroke'||cmd.field==='fill'&&shape(e)){
    if(typeof cmd.value!=='string'||!hex.test(cmd.value))fail('请输入六位十六进制颜色。');
    const key=cmd.field==='stroke'?'strokeColor':'backgroundColor';if(e[key]===cmd.value)continue;
    e[key]=cmd.value;if(key==='backgroundColor')e.fillStyle='solid';bump(e);
    details.push('设置「'+name+'」'+(key==='strokeColor'?'线条或文字':'填充')+'颜色 '+cmd.value);
   }else fail('不支持修改这个属性。');
  }else if(exact(cmd,['type','id','shape','label','x','y'])&&cmd.type==='addShape'){
   if(!shapeTypes.some(([type])=>type===cmd.shape))fail('新增形状须为矩形、椭圆或菱形。');
   const name=text(cmd.label),x=coordinate(cmd.x),y=coordinate(cmd.y);
   const objects=convert([{type:cmd.shape,x,y,width:Math.max(124,Math.min(280,name.length*14+34)),height:68,strokeColor:'#4678d3',backgroundColor:'#e7effb',fillStyle:'solid',roughness:0,label:{text:name,fontSize:17}}]);
   addRef(cmd.id,objects);details.push('新增「'+name+'」');
  }else if(exact(cmd,['type','id','ids'])&&cmd.type==='group'){
   if(typeof cmd.id!=='string'||!/^newgroup[1-8]$/.test(cmd.id)||groups.has(cmd.id)||!Array.isArray(cmd.ids)||cmd.ids.length<2||
      cmd.ids.length>10||new Set(cmd.ids).size!==cmd.ids.length)fail('请用两个到十个不同的可编组对象。');
   const selected=cmd.ids.map(get);
   if(selected.some(e=>!standalone(e)||!shape(e)&&!(e.type==='text'&&!e.containerId)))fail('只能把同层、未分组且未锁定的形状或独立文字编组。');
   const ids=new Set(selected.map(e=>e.id));
   for(const e of elements)if(e.type==='arrow'&&ids.has(e.startBinding?.elementId)&&ids.has(e.endBinding?.elementId))ids.add(e.id);
   const items=elements.filter(e=>ids.has(e.id)||e.type==='text'&&ids.has(e.containerId));
   if(items.some(e=>e.locked||e.frameId||e.groupIds?.length)||groups.size>=Math.max(0,54-elements.length))fail('编组内含已锁定或已编组的对象，或已到数量上限。');
   const groupId='qy-group-'+crypto.randomUUID();
   for(const el of items){el.groupIds=[groupId];bump(el);}
   groups.set(cmd.id,{groupId,items});
   details.push('编组「'+groupNames(items,elements).join(' / ')+'」');
  }else if(exact(cmd,['type','id'])&&cmd.type==='ungroup'){
   const g=getGroup(cmd.id),name=groupNames(g.items,elements).join(' / ');
   for(const el of g.items){el.groupIds=[];bump(el);}
   groups.delete(cmd.id);details.push('取消编组「'+name+'」，保留各对象与原有连线');
  }else if(exact(cmd,['type','id','dx','dy'])&&cmd.type==='moveGroup'){
   const g=getGroup(cmd.id),dx=coordinate(cmd.dx),dy=coordinate(cmd.dy);
   if(!dx&&!dy)continue;
   const ids=new Set(g.items.map(e=>e.id));
   const outside=elements.filter(e=>e.type==='arrow'&&!ids.has(e.id)&&(ids.has(e.startBinding?.elementId)||ids.has(e.endBinding?.elementId)));
   for(const el of g.items){el.x=coordinate(el.x+dx);el.y=coordinate(el.y+dy);bump(el);}
   for(const arrow of outside)resizeArrow(arrow);
   details.push('整体移动「'+groupNames(g.items,elements).join(' / ')+'」：'+dx+'，'+dy+(outside.length?'；同步更新 '+outside.length+' 条跨组箭头':''));
  }else if(exact(cmd,['type','id','from','to'])&&cmd.type==='connect'){
   const a=get(cmd.from),b=get(cmd.to);
   if(!bindable(a)||!bindable(b)||a===b||bound(a).some(e=>e.startBinding?.elementId===a.id&&e.endBinding?.elementId===b.id))fail('只支持在两个未旋转、未锁定的不同简单形状之间新增一条箭头。');
   const p=edge(a,b),[x,y,ex,ey]=p;
   const [item]=convert([{type:'arrow',x,y,width:Math.abs(ex-x),height:Math.abs(ey-y),points:[[0,0],[ex-x,ey-y]],strokeColor:'#64748b',strokeWidth:2,roughness:0,endArrowhead:'arrow'}]);
   route(item,p);
   item.startBinding={elementId:a.id,focus:0,gap:6};item.endBinding={elementId:b.id,focus:0,gap:6};
   addRef(cmd.id,[item]);
   const group=groupOf(a);
   if(group&&group===groupOf(b)){item.groupIds=[group.groupId];group.items.push(item);}
   for(const target of [a,b]){target.boundElements=[...(target.boundElements||[]),{id:item.id,type:'arrow'}];bump(target);}
   details.push('连线「'+label(a)+'」→「'+label(b)+'」');
  }else if(exact(cmd,['type','id'])&&cmd.type==='removeArrow'){
   const arrow=get(cmd.id);
   if(!simpleArrow(arrow)||arrow.boundElements?.length)fail('复杂连线请在白板中手动编辑。');
   for(const e of elements)if(e.boundElements?.some(b=>b.id===arrow.id)){e.boundElements=e.boundElements.filter(b=>b.id!==arrow.id);bump(e);}
   elements.splice(elements.indexOf(arrow),1);disconnects++;details.push('移除白板连线');
  }else if(exact(cmd,['type','id'])&&cmd.type==='removeElement'){
   const e=get(cmd.id);
   if(!standalone(e)||e.type==='arrow'||e.containerId||e.boundElements?.length||bound(e).length||elements.some(t=>t.containerId===e.id)||elements.length===1)fail('不能直接删除带标签/连线、分组或最后一个对象；请手动编辑。');
   elements.splice(elements.indexOf(e),1);removals++;details.push('删除对象「'+label(e)+'」');
  }else fail('不支持此白板操作。');
 }
 return {data:normalizeScene('whiteboard',s),detail:details,dirtyText,removals,disconnects};
}
export function encodeAiWhiteboard(binding,data,id){return encodeScene('whiteboard',binding.id,data,'![白板快照]['+id+']').snippet;}
