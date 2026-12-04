import {chartOption,parseRichJson,calculatorSpec} from '../renderer/rich-spec.mjs';
import {createTopology} from './advanced-charts.mjs';
const array=Array.isArray;
const finite=Number.isFinite;
const err=(condition,message)=>{if(!condition)throw Error(message);};
const strip=x=>String(x??'').trim();
const validLabel=(x,where)=>{
 const s=strip(x);
 err(s.length>0&&s.length<=160&&!/[\x00-\x1f\x7f]/.test(s),where+'须填写非空单行文字（最多160字）');
 return s;
};
const validNumber=(x,where)=>{
 const s=strip(x);
 err(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)&&finite(Number(s))&&Math.abs(Number(s))<=1e15,where+'须为有效数字，绝对值不超过 10¹⁵');
 return Number(s);
};
const unique=(v,msg)=>err(new Set(v).size===v.length,msg);
const headName=s=>strip(s).normalize('NFKC').toLowerCase().replace(/\s+/g,'');
// Match by normalized exact heading first, then unambiguous common aliases.
const aliases={
 '类别':['分类','分组','组别','项目','category','group','label'],
 '最小值':['最小','min','minimum'],'下四分位':['第一四分位','下四分位数','q1','p25'],
 '中位数':['中位','median','p50','q2'],'上四分位':['第三四分位','上四分位数','q3','p75'],'最大值':['最大','max','maximum'],
 '时间':['日期','date','time'],'开盘':['open'],'收盘':['close'],'最低':['low'],'最高':['high'],
 '来源':['源','起点','source','from'],'去向':['目标','终点','target','to'],'流量':['权重','value','weight'],
 '数值':['数','值','value','amount'],'指标':['指标名','metric'],'阶段':['步骤','stage']
};
export function suggestAdvancedColumns(input,expected){
 const heads=input.map(headName),claimed=new Set();
 const uniqueIndex=needle=>{const a=heads.flatMap((x,i)=>x===needle?[i]:[]);return a.length===1?a[0]:-1;};
 const out=expected.map(name=>uniqueIndex(headName(name)));
 for(const i of out)if(i>=0)claimed.add(i);
 const candidates=out.map((i,k)=>i>=0?[]:heads.flatMap((h,j)=>!claimed.has(j)&&(aliases[expected[k]]??[]).includes(h)?[j]:[]));
 return out.map((i,k)=>i>=0?i:candidates[k].length===1&&candidates.filter(c=>c.includes(candidates[k][0])).length===1?candidates[k][0]:-1);
}
export function mapAdvancedTable(table,columns,indices){
 err(array(table?.columns)&&array(table?.rows)&&table.rows.length>0&&table.rows.length<=1000,'请填写 1–1000 行数据');
 err(array(indices)&&indices.length===columns.length&&indices.every(i=>Number.isInteger(i)&&i>=0&&i<table.columns.length),'请为每个字段选择来源列');
 err(new Set(indices).size===indices.length,'同一来源列不能重复使用');
 return {columns:[...columns],rows:table.rows.map(row=>{err(array(row)&&row.length===table.columns.length,'数据行和表头的列数不一致');return indices.map(i=>strip(row[i]));})};
}
export function matchAdvancedTable(table,columns){
 err(array(table?.columns),'缺少数据表头');
 const wanted=columns.map(headName),actual=table.columns.map(headName);
 err(new Set(actual).size===actual.length,'表头不能重复');
 err(actual.length===wanted.length,'表头应为：'+columns.join('、'));
 const indices=wanted.map(x=>actual.indexOf(x));
 err(indices.every(i=>i>=0),'表头应为：'+columns.join('、'));
 return mapAdvancedTable(table,columns,indices);
}
const locate=(part,row,column,message)=>Object.assign(Error(message),{cell:{part,row,column}});
function at(row,column,fn){
 try{return fn();}catch(e){if(e?.cell)throw e;throw locate(0,row,column,e instanceof Error?e.message:String(e));}
}
const complete=(cols,data,write,note='')=>({columns:cols,rows:data.map(r=>r.map(x=>String(x??''))),write,note});
const one=(data,parts)=>({parts,source:JSON.stringify(data,null,2)});
function makeTables(data,kind){
 if(kind==='graph'&&array(data.nodes)&&array(data.links)&&data.nodes.every(n=>Object.keys(n).every(k=>['id','name','symbolSize'].includes(k)))&&data.links.every(e=>Object.keys(e).every(k=>['source','target','value'].includes(k)))){
  return [
   complete(['ID','名称','大小'],data.nodes.map(n=>[n.id,n.name??n.id,n.symbolSize??28]),(draft,rows)=>{
    err(rows.length<=500,'拓扑节点最多 500 个');
    const old=new Map(data.nodes.map(n=>[n.id,n]));
    draft.nodes=rows.map(([id,name,size],i)=>{const key=validLabel(id,'第 '+(i+2)+' 行 ID');return {...old.get(key),id:key,name:validLabel(name,'节点名称'),symbolSize:validNumber(size,'节点大小')};});
   },'节点 ID 用于连线；调整 ID 时，也要调整连线表。'),
   complete(['来源ID','去向ID','数值'],data.links.map(e=>[e.source,e.target,e.value??'']),(draft,rows)=>{draft.links=rows.map(([source,target,value])=>({source:validLabel(source,'来源'),target:validLabel(target,'去向'),...(value===''?{}:{value:validNumber(value,'连线数值')})}));},'连接使用节点 ID；数值可留空。'),
  ];
 }
 if(kind==='dashboard'&&array(data.metrics)&&data.metrics.length){
  return [complete(['指标','数值','单位','说明','进度'],data.metrics.map(m=>[m.label,m.value,m.unit,m.detail,m.progress]),(d,rows)=>{
   err(rows.length<=24,'指标卡最多 24 项');
   d.metrics=rows.map(([label,value,unit,detail,progress],i)=>{
    const m={...data.metrics[i],label:validLabel(label,'指标'),value:validLabel(value,'指标值'),unit,detail};
    delete m.progress;if(progress!==''){m.progress=validNumber(progress,'进度');err(m.progress>=0&&m.progress<=100,'进度须在 0 到 100 之间');}
    return m;
   });
  },'进度为 0–100，可留空。')];
 }
 if(kind==='qingyue-ui'&&array(data.inputs)&&data.inputs.length){
  return [complete(['参数ID','名称','最小值','最大值','步长','默认值','单位'],data.inputs.map(x=>[x.id,x.label,x.min,x.max,x.step??1,x.value,x.unit]),(d,rows)=>{
   d.inputs=rows.map(([id,label,min,max,step,value,unit])=>({...data.inputs.find(x=>x.id===id),id:validLabel(id,'参数 ID'),label:validLabel(label,'名称'),min:validNumber(min,'最小值'),max:validNumber(max,'最大值'),step:validNumber(step,'步长'),value:validNumber(value,'默认值'),unit}));
   err(d.inputs.every(x=>x.step>0&&x.step<=x.max-x.min),'步长须大于 0 且不超过参数区间');
  },'结果公式仍在完整配置中；参数 ID 要和公式一致。')];
 }
 if(kind!=='echarts'||!array(data.series)||!data.series.length)return null;
 const s=data.series, first=s[0], items=first.data;
 if(!array(items)||!items.length||s.length>8)return null;
 const copy=(old,values)=>old&&typeof old==='object'&&!array(old)?{...old,value:values}:values;
 const categorical=data.xAxis?.type==='category'&&array(data.xAxis.data)?'xAxis':data.yAxis?.type==='category'&&array(data.yAxis.data)?'yAxis':null;
 const axes=categorical?data[categorical].data:null;
 if(s.length===1&&axes&&['boxplot','candlestick'].includes(first.type)&&items.every(v=>array(v)&&v.length===(first.type==='boxplot'?5:4))){
  const box=first.type==='boxplot',columns=box?['类别','最小值','下四分位','中位数','上四分位','最大值']:['时间','开盘','收盘','最低','最高'];
  return [complete(columns,items.map((v,i)=>[axes[i],...v]),(d,rows)=>{
   const names=rows.map((r,i)=>at(i,0,()=>validLabel(r[0],columns[0])));for(let i=0;i<names.length;i++)if(names.indexOf(names[i])!==i)throw locate(0,i,0,'分类或时间不能重复');
   d[categorical].data=names;d.series[0].data=rows.map((r,i)=>{
    const nums=r.slice(1).map((v,j)=>at(i,j+1,()=>validNumber(v,columns[j+1])));
    const bad=box?nums.findIndex((v,j)=>j>0&&v<nums[j-1]):nums[2]>Math.min(nums[0],nums[1])?2:nums[3]<Math.max(nums[0],nums[1])?3:-1;
    if(bad>=0)throw locate(0,i,bad+1,box?'箱线五数须从小到大':'最低/最高须覆盖开盘和收盘');return nums;
   });
  })];
 }
 if(s.length===1&&first.type==='scatter'&&items.every(v=>array(v?.value??v)&&[2,3].includes((v.value??v).length))){
  const dim=(items[0].value??items[0]).length;
  if(items.some(v=>(v.value??v).length!==dim))return null;
  const cols=dim===2?['X','Y']:['X','Y','大小'];
  return [complete(cols,items.map(v=>v.value??v),(d,rows)=>{
   d.series[0].data=rows.map((v,i)=>{
    const values=v.map((x,j)=>at(i,j,()=>validNumber(x,cols[j])));
    if(dim!==3)return copy(items[i],values);
    if(values[2]<0)throw locate(0,i,2,'气泡大小不能为负数');
    const source=items[i]?.value?.[2];
    const ratio=typeof items[i]?.symbolSize==='number'&&source>0?items[i].symbolSize/source:.58;
    return {...(array(items[i])?{}:items[i]),value:values,symbolSize:Math.max(5,Math.min(60,values[2]*ratio))};
   });
  },'大小为非负数；显示尺寸会按数据调整。')];
 }
 if(s.length===1&&first.type==='heatmap'&&array(data.xAxis?.data)&&array(data.yAxis?.data)&&items.every(v=>array(v)&&v.length===3)){
  return [complete(['X 类别','Y 类别','数值'],items.map(([x,y,v])=>[data.xAxis.data[x],data.yAxis.data[y],v]),(d,rows)=>{
   const result=rows.map(([x,y,v])=>[validLabel(x,'X 类别'),validLabel(y,'Y 类别'),validNumber(v,'数值')]);
   unique(result.map(([x,y])=>JSON.stringify([x,y])),'热力图坐标不得重复');
   const xs=[...new Set(result.map(v=>v[0]))],ys=[...new Set(result.map(v=>v[1]))];err(xs.length<=40&&ys.length<=40,'每个方向最多 40 个类别');
   d.xAxis.data=xs;d.yAxis.data=ys;d.series[0].data=result.map(([x,y,v])=>[xs.indexOf(x),ys.indexOf(y),v]);
   if(d.visualMap){const nums=result.map(v=>v[2]);d.visualMap.min=Math.min(...nums);d.visualMap.max=Math.max(...nums);if(d.visualMap.max===d.visualMap.min)d.visualMap.max+=1;}
  })];
 }
 if(s.length===1&&first.type==='radar'&&array(data.radar?.indicator)&&items.every(v=>array(v.value))){
  const names=items.map((v,i)=>v.name||'系列 '+(i+1));if(new Set(['指标','上限',...names].map(headName)).size!==names.length+2)return null;
  const cols=['指标','上限',...names];
  return [complete(cols,data.radar.indicator.map((v,i)=>[v.name,v.max,...items.map(r=>r.value[i])]),(d,rows)=>{
   err(rows.length>=3&&rows.length<=16,'雷达图需要 3–16 个指标');
   const maxima=rows.map(r=>validNumber(r[1],'上限'));
   err(maxima.every(v=>v>0),'上限须大于 0');
   d.radar.indicator=rows.map((r,i)=>({...data.radar.indicator[i],name:validLabel(r[0],'指标'),max:maxima[i]}));unique(d.radar.indicator.map(x=>x.name),'指标不能重复');
   d.series[0].data=items.map((item,k)=>({...item,value:rows.map((r,i)=>{const n=validNumber(r[k+2],names[k]);err(n>=0&&n<=maxima[i],'雷达数值超出指标范围');return n;})}));
  })];
 }
 if(s.length===1&&first.type==='sankey'&&array(first.links)){
  return [complete(['来源','去向','流量'],first.links.map(e=>[e.source,e.target,e.value]),(d,rows)=>{
   const old=new Map(items.map(n=>[n.name,n])),edge=rows.map(([source,target,value])=>({source:validLabel(source,'来源'),target:validLabel(target,'去向'),value:validNumber(value,'流量')}));
   unique(edge.map(e=>JSON.stringify([e.source,e.target])),'流向不能重复');
   const names=[...new Set(edge.flatMap(e=>[e.source,e.target]))];err(names.length<=100&&edge.length<=500&&edge.every(e=>e.value>0),'桑基图须使用正值，最多 100 节点、500 条连线');
   const degree=new Map(names.map(n=>[n,0])),out=new Map(names.map(n=>[n,[]]));
   for(const e of edge){degree.set(e.target,degree.get(e.target)+1);out.get(e.source).push(e.target);}
   const queue=names.filter(n=>degree.get(n)===0);
   for(let i=0;i<queue.length;i++)for(const n of out.get(queue[i])){degree.set(n,degree.get(n)-1);if(degree.get(n)===0)queue.push(n);}
   err(queue.length===names.length,'桑基图流向不能循环');
   d.series[0].data=names.map(name=>({...old.get(name),name}));d.series[0].links=edge;
  })];
 }
 if(s.length===1&&first.type==='gauge'&&items.length===1&&typeof items[0].value==='number'){
  return [complete(['指标','当前值','最小值','最大值'],[[items[0].name,items[0].value,first.min??0,first.max??100]],(d,rows)=>{
   err(rows.length===1,'仪表只需要一行数据');const [n,v,low,high]=rows[0];
   const value=validNumber(v,'当前值'),min=validNumber(low,'最小值'),max=validNumber(high,'最大值');
   err(min<max&&value>=min&&value<=max,'当前值须落在最小值和最大值之间');
   Object.assign(d.series[0],{min,max,data:[{...items[0],name:validLabel(n,'指标'),value}]});
  })];
 }
 if(s.length===1&&['tree','treemap','sunburst'].includes(first.type)){
  const rows=[],original=new Map();
  const walk=(nodes,prefix='')=>{for(const n of nodes){
   if(typeof n?.name!=='string'||n.name.includes('/'))return false;
   const key=prefix?prefix+'/'+n.name:n.name;if(original.has(key))return false;
   original.set(key,n);rows.push([key,n.value??'']);if(n.children&&!walk(n.children,key))return false;
  }return true;};
  if(!walk(items))return null;
  return [complete(['路径','数值'],rows,(d,rows)=>{
   const leaves=[],all=new Map();
   for(const [raw,v] of rows){
    const parts=raw.split('/').map(n=>validLabel(n,'层级名'));
    err(parts.length<=12,'路径最多 12 级');const key=parts.join('/');
    err(!all.has(key),'路径不能重复：'+key);
    const old=original.get(key),node={...old,name:parts.at(-1)};delete node.children;
    if(v==='')delete node.value;else{node.value=validNumber(v,'数值');err(node.value>=0,'层级数值不能为负数');}
    all.set(key,node);leaves.push([parts,node]);
   }
   const roots=[];
   for(const [parts,node] of leaves){
    if(parts.length===1)roots.push(node);
    else{const parent=all.get(parts.slice(0,-1).join('/'));err(parent,'缺少父级路径：'+parts.slice(0,-1).join('/'));(parent.children??=[]).push(node);}
   }
   if(first.type==='tree')err(roots.length===1,'树状图只能有一个根路径');
   d.series[0].data=roots;
  },'路径用 / 分隔，父级也要单独占一行。空数值可用于分组。')];
 }
 if(s.length===1&&['pie','funnel'].includes(first.type)&&items.every(v=>v&&typeof v.name==='string'&&finite(v.value))){
  return [complete(['类别','数值'],items.map(v=>[v.name,v.value]),(d,rows)=>{
   const values=rows.map(([n,v],i)=>({...items[i],name:validLabel(n,'类别'),value:validNumber(v,'数值')}));
   unique(values.map(x=>x.name),'类别不能重复');err(values.some(x=>x.value>0)&&values.every(x=>x.value>=0),'数值须为非负，而且至少一项大于零');
   if(first.type==='funnel'&&first.sort==='none')err(values.every((x,i)=>!i||x.value<=values[i-1].value),'漏斗阶段应由大到小排列');
   d.series[0].data=values;if(first.type==='funnel'&&first.max!==undefined)d.series[0].max=Math.max(...values.map(v=>v.value));
  })];
 }
 if(axes&&axes.every(x=>typeof x==='string'||finite(x))&&s.every(v=>['bar','line'].includes(v.type)&&array(v.data)&&v.data.length===axes.length&&v.data.every(finite))){
  const waterfall=s.length===4&&s.every(v=>v.stack==='waterfall')&&s.map(v=>v.name).join('|')==='辅助基线|增加|减少|起止值';
  if(waterfall) return [complete(['阶段','值'],axes.map((label,i)=>[label,!i||i===axes.length-1?s[3].data[i]:s[1].data[i]-s[2].data[i]]),(d,rows)=>{
   err(rows.length>=3,'需要初始、至少一项增减和期末行');
   const names=rows.map(r=>validLabel(r[0],'阶段'));unique(names,'阶段不能重复');
   const values=rows.map(r=>validNumber(r[1],'阶段值')),n=values.length;
   let running=values[0];err(running>=0,'初始值不能为负值');
   const base=[0],up=[0],down=[0],ends=[running];
   for(const v of values.slice(1,-1)){
    running+=v;err(running>=0&&finite(running),'阶段累计值不能为负或超出范围');
    base.push(v<0?running:running-v);up.push(Math.max(0,v));down.push(Math.max(0,-v));ends.push(0);
   }
   if(Math.abs(values[n-1]-running)>1e-12*Math.max(1,Math.abs(running)))throw locate(0,n-1,1,'期末须等于初始值加各阶段增减之和');
   base.push(0);up.push(0);down.push(0);ends.push(running);d[categorical].data=names;
   [base,up,down,ends].forEach((v,i)=>d.series[i].data=v);
  },'首行是初始值，末行是期末值，中间用正负值表示增加和减少。')];
  const pareto=s.length===2&&s[0].type==='bar'&&s[1].type==='line'&&s[1].name==='累积占比';
  const series=pareto?s.slice(0,1):s;
  const seriesHeaders=series.map((v,i)=>validLabel(v.name||'数值 '+(i+1),'系列名称'));
  if(new Set(['类别',...seriesHeaders].map(headName)).size!==seriesHeaders.length+1)return null;
  return [complete(['类别',...seriesHeaders],axes.map((v,i)=>[v,...series.map(v=>v.data[i])]),(d,rows)=>{
   let effective=rows.map((r,i)=>[at(i,0,()=>validLabel(r[0],'类别')),...r.slice(1).map((v,j)=>at(i,j+1,()=>validNumber(v,seriesHeaders[j])))]);
   unique(effective.map(r=>r[0]),'类别不能重复');
   if(pareto){
    err(effective.every(r=>r[1]>=0)&&effective.some(r=>r[1]>0),'帕累托频数须为非负且总和大于零');
    effective=effective.sort((a,b)=>b[1]-a[1]);
    const total=effective.reduce((n,r)=>n+r[1],0);let sum=0;d.series[1].data=effective.map(r=>Math.min(100,+(100*(sum+=r[1])/total).toFixed(6)));
   }
   d[categorical].data=effective.map(r=>r[0]);series.forEach((_,i)=>d.series[i].data=effective.map(r=>r[i+1]));
  },pareto?'按频数降序，自动重算累计占比。':'表头按系列名称匹配，可交换整列顺序。')];
 }
 return null;
}
export function advancedTablePlan(kind,source){
 try{
  const config=parseRichJson(source),parts=makeTables(config,kind);
  if(!parts?.length)return null;
  return {parts:parts.map(({columns,rows,note},i)=>({title:kind==='graph'?(i?'连线':'节点'):'数据表',columns,rows,note})),write(tables){
   err(array(tables)&&tables.length===parts.length,'缺少要编辑的数据表');
   const draft=structuredClone(config);
   for(const [i,part] of parts.entries()){
    const table=tables[i],emptyLinks=kind==='graph'&&i===1&&!table.rows.length;
    part.write(draft,emptyLinks?[]:matchAdvancedTable(table,part.columns).rows);
   }
   const text=JSON.stringify(draft,null,2);
   if(kind==='echarts')chartOption(text);
   else if(kind==='graph'){
    const [nodes,links]=parts;
    createTopology({title:draft.title,layout:draft.layout||'force',nodes:JSON.stringify([nodes.columns,...draft.nodes.map(n=>[n.id,n.name,String(n.symbolSize)])]),links:draft.links.length?JSON.stringify([links.columns,...draft.links.map(e=>[e.source,e.target,String(e.value??'')])]):''});
    chartOption(text,'graph');
   }else if(kind==='qingyue-ui')calculatorSpec(text);else parseRichJson(text);
   return text;
  }};
 }catch{return null;}
}
