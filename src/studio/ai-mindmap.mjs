import {MINDMAP_LAYOUTS,normalizePlainMindMap} from '../creative/mindmap-data.mjs';
import {mindMapSnapshot} from './studio-spec.mjs';
import {encodeScene} from './scenes.mjs';

const fail=(message)=>{throw Error(message);};
const clean=(v,n=110)=>String(v||'').replace(/[\x00-\x1f\x7f]/gu,' ').trim().slice(0,n);
const text=(v)=>{
 if(typeof v!=='string'||!v.trim()||/[<>\x00-\x1f\x7f]/u.test(v)||/\b(?:https?|file|javascript|data|blob):/iu.test(v))fail('请输入安全的普通节点文字。');
 return v.trim();
};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function read(source){
 const tree=normalizePlainMindMap(source),nodes=[];
 const visit=(node,parent,path,ancestors=[])=>{
  if(nodes.length>=48)fail('这张导图节点较多，当前 AI 无法安全改写。');
  const names=[...ancestors,clean(node.data.text,22)],item={id:'n'+(nodes.length+1),node,parent,path,names};nodes.push(item);
  (node.children||[]).forEach((child,i)=>visit(child,node,path+'/'+(i+1),names));
 };
 visit(tree,null,'中心');
 return {tree,nodes};
}
export function describeAiMindMap(source){
 try{
  const {tree,nodes}=read(source);
  return {kind:'mindmap',objects:[
   {id:'layout',label:'全图布局',fields:[{key:'value',label:'布局',value:tree.layout||'mindMap',choices:MINDMAP_LAYOUTS}]},
   ...nodes.map(({id,node,path,names})=>({id,label:clean(path+' · '+names.slice(-5).join(' / '),150),fields:[
    {key:'label',label:'节点文字',value:node.data.text},
    {key:'color',label:'文字颜色',value:clean(node.data.color,12),type:'color'},
    {key:'fill',label:'背景颜色',value:clean(node.data.fillColor,12),type:'color'},
   ]})),
  ]};
 }catch{return undefined;}
}
export function applyAiMindMap(binding,commands){
 if(!Array.isArray(commands)||!commands.length||commands.length>8)fail('每轮支持 1–8 项导图调整。');
 const {tree,nodes}=read(binding.source),refs=new Map(nodes.map(x=>[x.id,x])),details=[];
 const reachable=(node)=>{const visit=n=>n===node||(n.children||[]).some(visit);return visit(tree);};
 const get=id=>{const x=refs.get(id);if(!x||!reachable(x.node))fail('找不到这张导图中的指定节点。');return x;};
 let removed=0;
 for(const cmd of commands){
  if(exact(cmd,['type','id','field','value'])&&cmd.type==='set'){
   if(cmd.id==='layout'&&cmd.field==='value'){
    const valid=MINDMAP_LAYOUTS.find(([id])=>id===cmd.value);
    if(!valid)fail('此布局不可用。');
    if(tree.layout!==cmd.value){tree.layout=cmd.value;details.push('布局改为「'+valid[1]+'」');}
   }else{
    const {node}=get(cmd.id),before=node.data.text;
    if(cmd.field==='label'){
     const value=text(cmd.value);if(value===before)continue;
     node.data.text=value;details.push('「'+clean(before)+'」改为「'+value+'」');
    }else{
     if(!['color','fill'].includes(cmd.field)||typeof cmd.value!=='string'||!/^#[a-f0-9]{6}$/i.test(cmd.value))fail('此导图节点属性或颜色无效。');
     const key=cmd.field==='color'?'color':'fillColor';
     if(node.data[key]!==cmd.value){node.data[key]=cmd.value;details.push('设置「'+clean(before)+'」'+(key==='color'?'文字':'背景')+'颜色 '+cmd.value);}
    }
   }
  }else if(exact(cmd,['type','id','parent','label'])&&cmd.type==='addChild'){
   const {node:parent}=get(cmd.parent);
   if(typeof cmd.id!=='string'||!/^new[1-8]$/.test(cmd.id)||refs.has(cmd.id)||refs.size>=48)fail('新节点标识无效、重复或数量超限。');
   const name=text(cmd.label),node={data:{text:name},children:[]};
   (parent.children??=[]).push(node);refs.set(cmd.id,{node,parent});details.push('在「'+clean(parent.data.text)+'」下新增「'+name+'」');
  }else if(exact(cmd,['type','id','parent'])&&cmd.type==='moveNode'){
   const {node,parent}=get(cmd.id),target=get(cmd.parent).node;
   const contains=(n)=>n===target||(n.children||[]).some(contains);
   if(!parent||contains(node))fail('不能移动中心主题，或把节点移进自身的分支。');
   if(target===parent)continue;
   parent.children.splice(parent.children.indexOf(node),1);(target.children??=[]).push(node);refs.get(cmd.id).parent=target;
   details.push('将「'+clean(node.data.text)+'」移到「'+clean(target.data.text)+'」下');
  }else if(exact(cmd,['type','id'])&&cmd.type==='removeNode'){
   const {node,parent}=get(cmd.id);
   if(!parent||node.children?.length)fail('只能删除末级主题，不能直接删除中心或整个分支。');
   parent.children.splice(parent.children.indexOf(node),1);removed++;details.push('删除末级节点「'+clean(node.data.text)+'」');
  }else fail('不支持此导图操作。');
 }
 if(!details.length)return {source:binding.original,detail:[],removals:0,disconnects:0};
 const candidate=normalizePlainMindMap(tree),snapshot=mindMapSnapshot(candidate).markdown;
 return {source:encodeScene('mindmap',binding.id,candidate,snapshot).snippet,detail:details,removals:removed,disconnects:0};
}
