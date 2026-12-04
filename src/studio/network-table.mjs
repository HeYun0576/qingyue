import {ChartCellError} from './studio-spec.mjs';
export const NETWORK_HEADERS={nodes:['节点ID','名称','大小'],links:['来源ID','去向ID','数值'],sankey:['来源','去向','流量']};
const aliases={
 nodes:[['节点ID','ID','编号','nodeid'],['名称','节点名称','name','label'],['大小','节点大小','size','symbolsize']],
 links:[['来源ID','来源','起点','source','sourceid','from'],['去向ID','去向','终点','target','targetid','to'],['数值','权重','value','weight']],
 sankey:[['来源','起点','source','from'],['去向','终点','target','to'],['流量','数值','value','weight']],
};
const normalize=s=>s.toLowerCase().replace(/[\s_-]+/g,'');
export function networkColumns(table,kind){
 return aliases[kind].map((names,role)=>{
  const hits=table.columns.flatMap((name,i)=>names.map(normalize).includes(normalize(name))?[i]:[]);
  const label=NETWORK_HEADERS[kind][role];
  if(hits.length>1)throw Error('表头有多列对应「'+label+'」，请只保留一列。');
  if(!hits.length&&(kind==='sankey'||role<2))throw Error('表头缺少「'+label+'」，请核对列名或下载模板。');
  return hits[0]??-1;
 });
}
export class NetworkCellError extends ChartCellError {
 constructor(table,row,column,reason,section){
  super(table,row,column,reason);this.section=section;
  this.message=(section==='nodes'?'节点表 · ':'连线表 · ')+this.message;
 }
}
const word=s=>!!s?.trim()&&s.length<=160&&!/[\x00-\x1f\x7f]/.test(s)&&!['__proto__','prototype','constructor'].includes(s.trim());
export function validateNetwork(table,kind,ids){
 const columns=networkColumns(table,kind);
 const limit=kind==='links'?1000:500;
 if(table.rows.length>limit)throw Error('当前表最多支持 '+limit+' 条记录。');
 const report=(row,col,reason)=>{
  if(kind==='sankey')throw new ChartCellError(table,row,col,reason);
  throw new NetworkCellError(table,row,col,reason,kind);
 };
 const rows=[],seen=new Set(),outgoing=new Map();
 table.rows.forEach((row,i)=>{
  const [a,b,c]=columns.map(j=>j<0?'':row[j]?.trim()??'');
  if(!word(a))report(i,columns[0],'请填写有效的单行文字');
  if(!word(b))report(i,columns[1],'请填写有效的单行文字');
  if(kind==='links'){
   if(!ids.has(a))report(i,columns[0],'未在节点表找到该 ID');
   if(!ids.has(b))report(i,columns[1],'未在节点表找到该 ID');
  }
  if(kind!=='nodes'&&a===b)report(i,columns[1],'不能与来源相同');
  const key=kind==='nodes'?a:JSON.stringify([a,b]);
  if(seen.has(key))report(i,columns[kind==='nodes'?0:1],kind==='nodes'?'与前面的节点 ID 重复':'与前面的连线重复');
  seen.add(key);
  if((kind==='sankey'||c)&&(!c||!Number.isFinite(Number(c))))report(i,columns[2],'需填写有效数字');
  if(kind==='sankey'&&Number(c)<=0)report(i,columns[2],'必须大于 0');
  if(kind==='nodes'&&c&&(Number(c)<8||Number(c)>80))report(i,columns[2],'大小须在 8–80 之间');
  if(kind==='sankey'){
   const pending=[b],visited=new Set();
   while(pending.length){
    const node=pending.pop();
    if(node===a)report(i,columns[1],'会形成循环流向');
    if(visited.has(node))continue;
    visited.add(node);pending.push(...(outgoing.get(node)??[]));
   }
   if(!outgoing.has(a))outgoing.set(a,[]);
   outgoing.get(a).push(b);
  }
  rows.push([a,b,c]);
 });
 return {columns:NETWORK_HEADERS[kind],rows};
}
