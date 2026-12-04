import {chartOption,parseRichJson} from '../renderer/rich-spec.mjs';
import {assertAiDataValueIntent} from './ai-data-intent.mjs';

const fail=message=>{throw Error(message);};
const obj=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const list=v=>Array.isArray(v)?v:v==null?[]:[v];
const number=v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e15;
const allowedKeys=(v,keys)=>obj(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const tidy=(v,max=155)=>String(v??'').replace(/[\x00-\x1f\x7f]/gu,' ').trim().slice(0,max);
const lab=v=>{
 if(typeof v!=='string'||!v.trim()||v.length>60000||/[<>\x00-\x1f\x7f]/u.test(v))fail('新名称须为安全的非空单行文字。');
 return v.trim();
};
const approvalRule=/(?:新增|增加|添加|加(?:一个|一条|一行|一列|上|个|条|行|列)|插入|补充|补一|\badd\b|\bappend\b)/iu;
const noAddRule=/(?:不要|别|不必|无需|禁止|不能).{0,5}(?:新增|增加|添加|插入)|\b(?:do not|don't) add\b/iu;
const dataNumber=/(?<![\da-z_.#])[-+]?(?:\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?|\.\d+)(?:[eE][-+]?\d+)?(?![\da-z_.])/giu;
const otherAction=/(?:删除|删掉|移除|清除|重排|重命名|(?:标题|字号|字体|颜色|配色|边距|透明度|图例|线宽|高度|宽度).{0,8}(?:改|设|调整|换)|(?:改|设|调整|换).{0,8}(?:标题|字号|字体|颜色|配色|边距|透明度|图例|线宽|高度|宽度)|\b(?:remove|delete|rename)\b|\b(?:title|font size|color|width|height)\b.{0,12}\b(?:to|as)\b)/iu;
const getNumberSet=text=>{
 const input=String(text||'').normalize('NFKC')
  .replace(/(?:#(?:[a-f0-9]{3,8})(?![a-f0-9])|\b(?:rgba?|hsla?)\([^)]*\)|\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b)/giu,' ')
  .replace(/(?:第\s*\d+\s*(?:个|项|行|列|条|期|周|月)?|(?<![\d.])\d{1,2}\s*(?:月|日|周|季度)(?![\d.]))/gu,' ')
  .replace(dataNumber,token=>token.replaceAll(',',''));
 const result=new Set();
 let addsData=false;
 for(const clause of input.split(/[;。!?\n]|,(?=\s*[^+\d(.\s-])|(?:同时|然后|并且|并|再)(?=\s*(?:把|将|改|设|调整|删除|移除|新增|添加))/u)){
  const addition=approvalRule.exec(clause),other=otherAction.exec(clause);
  if(other&&(!addition||other.index<addition.index)){addsData=false;continue;}
  if(addition)addsData=true;
  if(!addsData)continue;
  let fragment=clause.slice(addition?addition.index+addition[0].length:0,other?.index);
  if(addition)fragment=fragment.replace(/^\s*\d+\s*(?:个|条|行|列|项|组|张)/u,' ');
  for(const match of fragment.matchAll(dataNumber)){
   const value=Number(match[0]);if(number(value))result.add(value);
  }
  if(other)addsData=false;
 }
 return result;
};
const field=(key,label,value,type)=>({key,label:tidy(label,80),value:String(value??''),...(type?{type}:{})});
const printName=(value)=>typeof value==='string'?value:obj(value)&&typeof value.value==='string'?value.value:undefined;
const pointValue=point=>obj(point)?point.value:point;
const families=new Set(['tree','treemap','sunburst']);
const hasIndexedConfig=(d,s)=>Boolean(d.dataset||d.dataZoom||d.timeline||d.calendar||s.some(x=>x.encode||x.datasetIndex!==undefined||x.coordinateSystem!==undefined||x.markPoint||x.markLine||x.markArea||x.dataGroupId));
function discover(source){
 if(typeof source!=='string'||source.length>60000)return null;
 const d=parseRichJson(source),s=list(d.series);
 if(!s.length||s.length>8||s.some(x=>!obj(x)||!Array.isArray(x.data))||hasIndexedConfig(d,s))return null;
 chartOption(source,'echarts');
 const x=obj(d.xAxis)?d.xAxis:undefined,y=obj(d.yAxis)?d.yAxis:undefined;
 const axis=x?.type==='category'&&y?.type==='value'?x:y?.type==='category'&&x?.type==='value'?y:undefined;
 if(!d.visualMap&&axis&&Array.isArray(axis.data)&&axis.data.length>0&&axis.data.length<=24&&axis.data.every(t=>typeof printName(t)==='string')&&s.every(r=>
   ['line','bar'].includes(r.type)&&!r.silent&&!r.stack?.startsWith('waterfall')&&!String(r.name||'').includes('累积占比')&&
   !r.xAxisIndex&&!r.yAxisIndex&&r.data.length===axis.data.length&&r.data.every(p=>number(pointValue(p))))){
  const rows=axis.data.map((label,i)=>({label,values:s.map(z=>z.data[i])}));
  return {family:'categories',d,s,axis,rows};
 }
 if(s.length!==1)return null;
 const [series]=s;
 if(!d.visualMap&&['pie','funnel'].includes(series.type)&&series.data.length>0&&series.data.length<=40&&series.data.every(p=>obj(p)&&typeof p.name==='string'&&number(p.value)&&p.value>=0)){
  return {family:'named',d,s,series};
 }
 if(!d.visualMap&&families.has(series.type)&&series.data.length){
  const nodes=[];
  const visit=(pool,parent,path=[],level=0)=>{
   if(!Array.isArray(pool)||level>10)return false;
   for(const [i,p] of pool.entries()){
    if(!obj(p)||typeof p.name!=='string'||nodes.length>=44)return false;
    if(p.value!==undefined&&(!number(p.value)||p.value<0))return false;
    if(series.type!=='tree'&&p.value===undefined&&!p.children?.length)return false;
    const row={p,pool,parent,path:[...path,i+1]};nodes.push(row);
    if(p.children!==undefined&&!visit(p.children,row,row.path,level+1))return false;
   }
   return true;
  };
  if(visit(series.data,null))return {family:'hierarchy',d,s,series,nodes};
 }
 if(series.type==='heatmap'&&x?.type==='category'&&y?.type==='category'&&[x,y].every(a=>Array.isArray(a.data)&&a.data.length>0&&a.data.length<=14&&a.data.every(t=>typeof printName(t)==='string'))){
  if(series.data.length!==x.data.length*y.data.length)return null;
  const cells=new Map();
  for(const p of series.data){
   const v=pointValue(p);
   if(!Array.isArray(v)||v.length!==3||!Number.isInteger(v[0])||v[0]<0||v[0]>=x.data.length||!Number.isInteger(v[1])||v[1]<0||v[1]>=y.data.length||!number(v[2])||cells.has(v[0]+','+v[1]))return null;
   cells.set(v[0]+','+v[1],p);
  }
  const cols=x.data.map(label=>({label})),rows=y.data.map(label=>({label}));
  const keyed=new Map(cols.map((col,i)=>[col,new Map(rows.map((row,j)=>[row,cells.get(i+','+j)]))]));
  return {family:'heatmap',d,s,series,x,y,cols,rows,keyed};
 }
 return null;
}
export function describeDataStructure(kind,source){
 if(kind!=='echarts')return undefined;
 const m=discover(source);if(!m)return undefined;
 const rows=[];
 if(m.family==='categories'){
  for(const [i,s] of m.s.entries())rows.push({id:'seriesref-'+(i+1),label:tidy('系列 '+(i+1)+' · '+(s.name||'无名称')),fields:[field('name','系列名',s.name||'无名称')]});
  for(const [i,row] of m.rows.entries())rows.push({id:'category-'+(i+1),label:tidy('分类 '+(i+1)+' · '+printName(row.label)),fields:[field('name','分类名称',printName(row.label)),...row.values.map((v,k)=>field('series-'+(k+1),m.s[k].name||'系列 '+(k+1),pointValue(v),'number'))]});
 }
 if(m.family==='named')for(const [i,p] of m.series.data.entries())rows.push({id:'slice-'+(i+1),label:tidy('第 '+(i+1)+' 项 · '+p.name),fields:[field('name','名称',p.name),field('value','数值',p.value,'number')]});
 if(m.family==='hierarchy')for(const [i,{p,path,parent}] of m.nodes.entries()){
  const names=[];for(let cursor=parent;cursor;cursor=cursor.parent)names.unshift(tidy(cursor.p.name,24));
  names.push(tidy(p.name,40));
  rows.push({id:'branch-'+(i+1),label:tidy(path.join('.')+' · '+names.join(' / ')),fields:[field('name','节点名称',p.name),field('children','直接子节点数（只读）',p.children?.length||0,'number'),...(p.value===undefined?[]:[field('value',p.children?.length?'汇总值（只读）':'当前值',p.value,'number')])]});
 }
 if(m.family==='heatmap'){
  for(const [items,type] of [[m.cols,'列'],[m.rows,'行']])for(const [i,row] of items.entries())
   rows.push({id:(type==='列'?'heatcol-':'heatrow-')+(i+1),label:tidy(type+' '+(i+1)+' · '+printName(row.label)),fields:[field('name',type+'名称',printName(row.label)),
    ...(type==='行'?m.cols.map((col,j)=>field('heatcol-'+(j+1),printName(col.label),pointValue(m.keyed.get(col).get(row))[2],'number')):[])]});
 }
 return {name:m.family,objects:rows};
}
// The structural projection and the point inspector describe overlapping
// objects using different stable IDs. A field exposed on either projection
// must be writable through that very ID, without trusting model-computed paths.
export function applyDataStructureField(kind,source,cmd,prompt=''){
 const match=typeof cmd?.id==='string'&&/^(category|seriesref|slice|branch|heatcol|heatrow)-([1-9]\d*)$/u.exec(cmd.id);
 if(!match)return undefined;
 if(kind!=='echarts'||!allowedKeys(cmd,['type','id','field','value'])||cmd.type!=='set')fail('图表结构属性指令无效。');
 const m=discover(source),group=match[1],i=Number(match[2])-1;
 if(!m)fail('找不到安全可写的图表结构。');
 const projected=describeDataStructure(kind,source)?.objects.find(o=>o.id===cmd.id);
 const descriptor=projected?.fields.find(f=>f.key===cmd.field);
 if(!descriptor)fail('此节点未提供指定属性。');
 const prop=cmd.field;
 const renaming=prop==='name';
 const value=renaming?lab(cmd.value):String(cmd.value).trim();
 if(!renaming&&(!value||!number(Number(value))))fail('节点数值无效。');
 if(prop==='children')fail('直接子节点数由分支结构决定；请明确要求新增或移除节点。');
 if(String(descriptor.value)===String(value))return {source,detail:[],removals:0,disconnects:0};
 if(!renaming)assertAiDataValueIntent(kind,'value','number',String(descriptor.value),value,prompt);
 const num=Number(value),unique=(names)=>{if(names.some((n,j)=>j!==i&&n===value))fail('新名称与已有项目重复。');};
 const renameLegend=(oldName)=>{
  for(const legend of list(m.d.legend)){
   if(Array.isArray(legend?.data))legend.data=legend.data.map(l=>l===oldName?value:obj(l)&&l.name===oldName?{...l,name:value}:l);
   if(obj(legend?.selected)&&Object.hasOwn(legend.selected,oldName)){
    if(Object.hasOwn(legend.selected,value))fail('图例中已有新名称的设置，无法无损合并。');
    Object.defineProperty(legend.selected,value,{value:legend.selected[oldName],writable:true,configurable:true,enumerable:true});delete legend.selected[oldName];
   }
  }
 };
 if(group==='category'&&m.family==='categories'){
  if(renaming){
   unique(m.axis.data.map(printName));const prior=m.axis.data[i];if(obj(prior))prior.value=value;else m.axis.data[i]=value;
  }else{
   const slot=/^series-([1-9]\d*)$/u.exec(prop),series=slot&&m.s[Number(slot[1])-1];
   if(!series)fail('分类数值没有对应系列。');
   if(obj(series.data[i]))series.data[i].value=num;else series.data[i]=num;
  }
 }else if(group==='seriesref'&&renaming&&m.family==='categories'){
  unique(m.s.map(s=>s.name));if(m.s[i].name){
   if(m.s.filter(s=>s.name===m.s[i].name).length!==1)fail('已有同名系列，无法无损区分其图例设置。');
   renameLegend(m.s[i].name);
  }m.s[i].name=value;
 }else if(group==='slice'&&m.family==='named'){
  const p=m.series.data[i];
  if(renaming){unique(m.series.data.map(x=>x.name));if(m.series.data.filter(x=>x.name===p.name).length!==1)fail('存在同名图例，不能安全重命名。');renameLegend(p.name);p.name=value;}
  else{if(num<0)fail('切片数值不能为负数。');p.value=num;}
 }else if(group==='branch'&&m.family==='hierarchy'){
  if(renaming)return applyDataStructure(kind,source,[{type:'renameBranch',id:cmd.id,label:value}],prompt);
  const node=m.nodes[i];
  if(node.p.children?.length||num<0)fail('只能设置叶节点的非负数值。');
  for(let parent=node.parent;parent;parent=parent.parent)if(parent.p.value!==undefined)fail('父分支已有固定汇总值，不能自动改变分支数值。');
  node.p.value=num;
 }else if(['heatcol','heatrow'].includes(group)&&m.family==='heatmap'&&renaming){
  const axis=group==='heatcol'?m.x:m.y;unique(axis.data.map(printName));if(obj(axis.data[i]))axis.data[i].value=value;else axis.data[i]=value;
 }else if(group==='heatrow'&&m.family==='heatmap'&&/^heatcol-[1-9]\d*$/u.test(prop)){
  const col=m.cols[Number(prop.slice(8))-1];if(!col)fail('找不到指定热力列。');
  const p=m.keyed.get(col).get(m.rows[i]);pointValue(p)[2]=num;
 }else fail('这个结构对象没有对应的写入操作。');
 const next=JSON.stringify(m.d,null,2);
 if(!discover(next))fail('修改后的对象无法安全重开，原图未改。');
 return {source:next,detail:[projected.label+' · '+descriptor.label+'：'+descriptor.value+' → '+value],removals:0,disconnects:0};
}
export function applyDataStructure(kind,source,commands,prompt=''){
 if(kind!=='echarts')fail('当前只支持原生 ECharts 数据结构改动。');
 const m=discover(source);if(!m)fail('图表含数据源、派生系列或复杂映射，暂不能安全增删结构。');
 if(!Array.isArray(commands)||!commands.length||commands.length>8)fail('每轮支持 1–8 项数据结构操作。');
 const mentioned=getNumberSet(prompt),details=[];
 let removals=0;
 const sourceValue=(v,positive=false)=>{
  if(!number(v)||(positive&&v<0))fail('此处需要有效的'+(positive?'非负':'')+'数字。');
  if(!mentioned.has(v))fail('新数据未在本轮指令中明确给出。请先列出对应数值，Studio 不会补造。');
  return v;
 };
 const mustAdd=()=>{
  if(!approvalRule.test(prompt)||noAddRule.test(prompt))fail('请先明确要求新增图表数据。');
 };
 const uniqueName=(pool,name,find)=>{if(pool.some(p=>find(p)===name))fail('新名称与已有项目重复，请使用不同名称。');};
 const categoryRefs=new Map((m.rows||[]).map((row,i)=>['category-'+(i+1),row]));
 const sliceRefs=new Map((m.family==='named'?m.series.data:[]).map((p,i)=>['slice-'+(i+1),p]));
 const branchRefs=new Map((m.nodes||[]).map((node,i)=>['branch-'+(i+1),node]));
 const heatRefs=new Map(m.family==='heatmap'?[...m.cols.map((v,i)=>['heatcol-'+(i+1),v]),...m.rows.map((v,i)=>['heatrow-'+(i+1),v])]:[]);
 for(const cmd of commands){
  if(m.family==='categories'&&allowedKeys(cmd,['type','label','values'])&&cmd.type==='addCategory'){
   mustAdd();const name=lab(cmd.label);
   uniqueName(m.rows,name,x=>printName(x.label));
   if(!obj(cmd.values)||m.rows.length>=24||Object.keys(cmd.values).length!==m.s.length)fail('新增分类需要给所有系列各填写一个数值。');
   const values=m.s.map((_,i)=>{
    const key='seriesref-'+(i+1);
    if(!Object.hasOwn(cmd.values,key))fail('缺少「系列 '+(i+1)+'」的明确数值。');
    return sourceValue(cmd.values[key]);
   });
   m.rows.push({label:name,values});
   details.push('新增分类「'+name+'」：'+m.s.map((s,i)=>(s.name||'系列 '+(i+1))+' '+values[i]).join('；'));
  }else if(m.family==='categories'&&allowedKeys(cmd,['type','id'])&&cmd.type==='removeCategory'){
   const row=categoryRefs.get(cmd.id),index=m.rows.indexOf(row);
   if(index<0||m.rows.length<2)fail('找不到指定分类，或不能删除最后一项。');
   m.rows.splice(index,1);removals++;details.push('移除分类「'+printName(row.label)+'」及 '+m.s.length+' 个系列的对应数据');
  }else if(m.family==='named'&&allowedKeys(cmd,['type','label','value'])&&cmd.type==='addSlice'){
   mustAdd();const name=lab(cmd.label);uniqueName(m.series.data,name,p=>p.name);
   if(m.series.data.length>=40)fail('分类已到上限。');
   const value=sourceValue(cmd.value,true);m.series.data.push({name,value});details.push('新增「'+name+'」：'+value);
   for(const legend of list(m.d.legend))if(Array.isArray(legend?.data))legend.data.push(name);
  }else if(m.family==='named'&&allowedKeys(cmd,['type','id'])&&cmd.type==='removeSlice'){
   const p=sliceRefs.get(cmd.id),i=m.series.data.indexOf(p);
   if(i<0||m.series.data.length<2)fail('找不到指定项，或不能删除最后一项。');
   m.series.data.splice(i,1);removals++;details.push('删除「'+p.name+'」');
   if(!m.series.data.some(x=>x.name===p.name))for(const legend of list(m.d.legend)){
    if(Array.isArray(legend?.data))legend.data=legend.data.filter(x=>(obj(x)?x.name:x)!==p.name);
    if(obj(legend?.selected)&&Object.hasOwn(legend.selected,p.name))delete legend.selected[p.name];
   }
  }else if(m.family==='hierarchy'&&allowedKeys(cmd,['type','parent','label','value'])&&cmd.type==='addBranch'){
   mustAdd();const p=branchRefs.get(cmd.parent),name=lab(cmd.label),atTop=cmd.parent==='root'&&m.series.type!=='tree';
   if((!atTop&&(!p||!p.pool.includes(p.p)||p.path.length>=10))||m.nodes.length>=44)fail('找不到指定父分支，或层级达到上限。');
   for(let parent=p;parent;parent=parent.parent)if(m.series.type!=='tree'&&parent.p.value!==undefined)fail('父分支已有固定汇总值，不能自动改变其结构。');
   const children=atTop?m.series.data:(p.p.children??=[]);uniqueName(children,name,x=>x.name);
   const value=cmd.value===null&&m.series.type==='tree'?undefined:sourceValue(cmd.value,true);
   const child={name,...(value===undefined?{}:{value})};
   children.push(child);m.nodes.push({p:child,pool:children,parent:p,path:[...(p?.path??[]),children.length]});
   details.push('在「'+(p?.p.name||'图表顶层')+'」下新增「'+name+'」'+(value===undefined?'':'：'+value));
  }else if(m.family==='hierarchy'&&allowedKeys(cmd,['type','id','label'])&&cmd.type==='renameBranch'){
   const item=branchRefs.get(cmd.id),value=lab(cmd.label);
   if(!item||!item.pool.includes(item.p))fail('找不到指定分支。');
   if(item.p.name===value)continue;
   uniqueName(item.pool,value,x=>x.name);details.push('「'+item.p.name+'」改为「'+value+'」');item.p.name=value;
  }else if(m.family==='hierarchy'&&allowedKeys(cmd,['type','id'])&&cmd.type==='removeLeaf'){
   const item=branchRefs.get(cmd.id);
   if(!item||!item.pool.includes(item.p)||item.p.children?.length||!item.parent&&item.pool.length<2||item.parent?.p.children?.length===1&&m.series.type!=='tree'&&item.parent.p.value===undefined)
    fail('只可删除安全的叶节点；不能清空父分支或从根删除整棵树。');
   for(let parent=item.parent;parent;parent=parent.parent)if(m.series.type!=='tree'&&parent.p.value!==undefined)fail('父分支已有固定汇总值，不能自动改变其结构。');
   item.pool.splice(item.pool.indexOf(item.p),1);removals++;details.push('移除叶节点「'+item.p.name+'」');
  }else if(m.family==='heatmap'&&allowedKeys(cmd,['type','axis','label','values'])&&cmd.type==='addHeatBand'){
   mustAdd();const col=cmd.axis==='x';
   if(!col&&cmd.axis!=='y')fail('热力图请选择按行或按列操作。');
   const items=col?m.cols:m.rows,other=col?m.rows:m.cols,name=lab(cmd.label);
   uniqueName(items,name,t=>printName(t.label));
   if(items.length>=14||!obj(cmd.values)||Object.keys(cmd.values).length!==other.length)fail('新增行或列需要为每一个交叉单元格提供数值。');
   const values=other.map(row=>{
    const key=[...heatRefs].find(([,v])=>v===row)?.[0];
    if(!key||!Object.hasOwn(cmd.values,key))fail('热力图缺少已登记交叉单元格的值；请分轮新增行和列。');
    return sourceValue(cmd.values[key]);
   });
   const entry={label:name};items.push(entry);
   if(col)m.keyed.set(entry,new Map(other.map((row,i)=>[row,[0,0,values[i]]])));
   else for(const [i,column] of other.entries())m.keyed.get(column).set(entry,[0,0,values[i]]);
   details.push('新增'+(col?'列':'行')+'「'+name+'」：'+other.map((row,i)=>printName(row.label)+' '+values[i]).join('；'));
  }else if(m.family==='heatmap'&&allowedKeys(cmd,['type','id'])&&cmd.type==='removeHeatBand'){
   const selected=heatRefs.get(cmd.id),col=typeof cmd.id==='string'&&cmd.id.startsWith('heatcol-');
   const other=col?m.rows:m.cols,items=col?m.cols:m.rows,index=items.indexOf(selected);
   if(index<0||items.length<2)fail('找不到指定行或列，或不能删除最后一项。');
   items.splice(index,1);removals++;details.push('移除'+(col?'列':'行')+'「'+selected.label+'」及 '+other.length+' 个单元格');
  }else fail('此结构操作不适用于当前图表，或混入了需分轮进行的单点属性修改。');
 }
 if(!details.length)return {source,detail:[],removals:0,disconnects:0};
 if(m.family==='categories'){
  m.axis.data=m.rows.map(r=>r.label);m.s.forEach((s,i)=>s.data=m.rows.map(r=>r.values[i]));
 }
 if(m.family==='heatmap'){
  m.x.data=m.cols.map(r=>r.label);m.y.data=m.rows.map(r=>r.label);
  m.series.data=m.rows.flatMap((r,j)=>m.cols.map((c,i)=>{
   const p=m.keyed.get(c).get(r),v=pointValue(p),coordinates=[i,j,v[2]];return obj(p)?{...p,value:coordinates}:coordinates;
  }));
 }
 const next=JSON.stringify(m.d,null,2);
 if(!discover(next))fail('修改后的图表不能安全重开，请缩小本轮范围。');
 return {source:next,detail:details,removals,disconnects:0};
}
