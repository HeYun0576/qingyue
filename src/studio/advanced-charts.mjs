import {chartOption,parseRichJson} from '../renderer/rich-spec.mjs';
import {parseTable} from './studio-spec.mjs';
import {validateNetwork} from './network-table.mjs';
import {SCHEDULE_PRESETS,scheduleOption} from './schedule-chart.mjs';

// All designs are lowered to the already supported rich Markdown v1 grammar.
// No runtime dependency, private metadata, executable callbacks or new Lite syntax.
export const ADVANCED_CHARTS=[
  {id:'ranking',name:'横向排名图',hint:'两列：类别、数值；最多 40 项，按数值降序排列。',sample:'地区,流量\nA,68\nB,52\nC,91\nD,37'},
  {id:'radar',name:'雷达对比图',hint:'指标、统一定义的该指标上限、1–8 个数值系列；各值必须在 0 与上限之间。',sample:'指标,上限,方案A,方案B\n性能,100,86,72\n成本控制,100,74,88\n可靠性,100,91,82\n扩展性,100,80,90\n维护性,100,85,78'},
  {id:'heatmap',name:'热力矩阵图',hint:'三列：X 类别、Y 类别、数值；同一坐标不能重复，缺失格不补零。',sample:'时段,区域,利用率\n09:00,一区,28\n12:00,一区,60\n18:00,一区,83\n09:00,二区,36\n12:00,二区,52\n18:00,二区,71'},
  {id:'funnel',name:'漏斗图',hint:'两列：阶段、数量；保留阶段顺序，数值非负且不递增。',sample:'阶段,数量\n访问,1000\n了解,760\n试用,420\n转化,180'},
  {id:'gauge',name:'仪表盘指针',hint:'四列且一行：指标、当前值、最小值、最大值。',sample:'指标,当前值,最小值,最大值\n链路利用率,68,0,100'},
  {id:'candlestick',name:'K 线图',hint:'五列：时间、开盘、收盘、最低、最高；保持输入顺序。',sample:'日期,开盘,收盘,最低,最高\n11-25,100,105,98,107\n11-26,105,102,99,108\n11-27,102,110,101,112\n11-28,110,108,106,114'},
  {id:'sankey',name:'桑基流向图',hint:'三列：来源、去向、流量；正值、唯一有向边，不允许循环。',sample:'来源,去向,流量\n入口A,处理,70\n入口B,处理,30\n处理,成功,85\n处理,失败,15'},
  {id:'linked',name:'双图区联动缩放',hint:'三列：时间或类别、上方柱状图数值、下方折线图数值；共享横轴缩放，两组独立纵轴。',sample:'月份,业务量,利用率\n一月,120,43\n二月,145,51\n三月,170,62\n四月,185,68\n五月,210,75\n六月,225,80'},
  ...SCHEDULE_PRESETS,
];
const validate=(condition,message)=>{if(!condition)throw Error(message);};
function label(v,where){
  validate(typeof v==='string'&&v.trim().length>0&&v.length<=160&&!/[\x00-\x1f\x7f]/.test(v),where+' 必须是非空单行文字（最多160字符）');
  const result=v.trim();
  validate(!['__proto__','prototype','constructor'].includes(result),where+' 不允许保留名称');
  return result;
}
function number(v,where){
  validate((typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isFinite(Number(v)),where+' 必须为有限数字');
  return Number(v);
}
function unique(values,where){validate(new Set(values).size===values.length,where+' 不允许重复');}
function shape(table,columns,maxRows,minRows=1,label='所选图形'){
  const actual=Array.isArray(table?.columns)?table.columns.length:0;
  if(!table||!Array.isArray(table.columns)||!Array.isArray(table.rows)||!columns.includes(actual)){
    const expected=columns.length===1?String(columns[0]):columns.join(' 或 ');
    throw Error(label+'需要 '+expected+' 列数据，当前检测到 '+actual+' 列。请载入该图形的示例数据，或按列说明调整表格。');
  }
  validate(table.rows.length>=minRows&&table.rows.length<=maxRows,label+'的数据行数须为 '+minRows+'–'+maxRows);
  validate(table.rows.every(row=>Array.isArray(row)&&row.length===table.columns.length),'数据行字段数不一致');
}
function chartBlock(kind,data){
  const source=JSON.stringify(data,null,2);
  validate(new TextEncoder().encode(source).length<=512*1024,'图形配置超过 512 KiB');
  chartOption(source,kind);
  const fence=String.fromCharCode(96).repeat(3);
  return {kind,source,markdown:fence+kind+'\n'+source+'\n'+fence};
}
function boundedRange(values){
  const min=Math.min(...values),max=Math.max(...values);
  validate(Number.isFinite(max-min),'数值跨度超限');
  return min===max?[min===0?0:Math.min(0,min),max===0?1:Math.max(0,max)]:[min,max];
}
function noCycle(nodes,edges){
  const outgoing=new Map(nodes.map(n=>[n,[]])),degree=new Map(nodes.map(n=>[n,0]));
  for(const e of edges){outgoing.get(e.source).push(e.target);degree.set(e.target,degree.get(e.target)+1);}
  const queue=nodes.filter(n=>degree.get(n)===0);let count=0;
  for(let i=0;i<queue.length;i++){count++;for(const to of outgoing.get(queue[i])){degree.set(to,degree.get(to)-1);if(degree.get(to)===0)queue.push(to);}}
  validate(count===nodes.length,'桑基图不允许循环流向，请检查来源与去向');
}
export function createAdvancedChart(table,settings){
  const preset=ADVANCED_CHARTS.find(c=>c.id===settings.type);
  validate(preset,'未知高级图形类型');
  const title=label(settings.title?.trim()||preset.name,'图表标题');
  const root={title:{text:title,left:'center',textStyle:{fontSize:15}},tooltip:{},legend:{show:false}};
  const type=preset.id;
  const col=i=>label(table.columns[i],'第 '+(i+1)+' 列名称');
  const readLabels=i=>table.rows.map((row,j)=>label(row[i],'第 '+(j+2)+' 行分类'));
  const readValues=i=>table.rows.map((row,j)=>number(row[i],'第 '+(j+2)+' 行 '+col(i)));
  if(type==='timeline'||type==='gantt')return chartBlock('echarts',scheduleOption(table,type,root));
  if(type==='ranking'){
    shape(table,[2],40,1,preset.name);const names=readLabels(0),values=readValues(1);unique(names,'排名类别');
    const items=names.map((name,i)=>({name,value:values[i]})).sort((a,b)=>b.value-a.value);
    root.grid={left:18,right:32,top:55,bottom:25,containLabel:true};
    root.xAxis={type:'value',name:col(1)};root.yAxis={type:'category',inverse:true,data:items.map(i=>i.name)};
    root.series=[{type:'bar',data:items.map(i=>i.value),name:col(1),label:{show:items.length<=15,position:'right'}}];
  }else if(type==='radar'){
    shape(table,[3,4,5,6,7,8,9,10],16,3,preset.name);const names=readLabels(0),maxima=readValues(1);unique(names,'雷达指标');
    validate(maxima.every(n=>n>0),'雷达指标上限必须大于零');
    const series=table.columns.slice(2).map((_,i)=>{const values=readValues(i+2);validate(values.every((v,j)=>v>=0&&v<=maxima[j]),'雷达数值不得超出指标范围');return {name:col(i+2),value:values};});
    root.radar={indicator:names.map((name,i)=>({name,max:maxima[i]})),center:['50%','52%'],radius:'58%'};
    root.legend={show:true,bottom:0};root.series=[{type:'radar',data:series}];
  }else if(type==='heatmap'){
    shape(table,[3],1000,1,preset.name);const x=readLabels(0),y=readLabels(1),values=readValues(2),xs=[...new Set(x)],ys=[...new Set(y)];
    validate(xs.length<=40&&ys.length<=40,'热力图每个方向最多40个类别');
    unique(x.map((v,i)=>JSON.stringify([v,y[i]])),'热力图坐标');
    const [min,max]=boundedRange(values);
    root.grid={left:12,right:20,top:55,bottom:65,containLabel:true};
    root.xAxis={type:'category',data:xs,splitArea:{show:true}};root.yAxis={type:'category',data:ys,splitArea:{show:true}};
    root.visualMap={min,max,calculable:true,orient:'horizontal',left:'center',bottom:0,inRange:{color:['#eff6ff','#2563eb','#172554']}};
    root.series=[{name:col(2),type:'heatmap',data:values.map((v,i)=>[xs.indexOf(x[i]),ys.indexOf(y[i]),v]),label:{show:values.length<=60}}];
  }else if(type==='funnel'){
    shape(table,[2],30,2,preset.name);const names=readLabels(0),values=readValues(1);unique(names,'漏斗阶段');
    validate(values[0]>0&&values.every((v,i)=>v>=0&&(i===0||v<=values[i-1])),'漏斗数量须非负且按阶段不递增，首阶段须大于零');
    root.series=[{name:col(1),type:'funnel',sort:'none',top:52,bottom:18,left:'12%',width:'76%',min:0,max:values[0],label:{show:true,position:'inside'},data:names.map((name,i)=>({name,value:values[i]}))}];
  }else if(type==='gauge'){
    shape(table,[4],1,1,preset.name);const [name,v,min,max]=table.rows[0],a=number(min,'最小值'),b=number(max,'最大值'),value=number(v,'当前值');
    validate(a<b&&Number.isFinite(b-a)&&value>=a&&value<=b,'仪表范围无效或当前值超出范围');
    root.series=[{type:'gauge',min:a,max:b,center:['50%','58%'],radius:'75%',progress:{show:true,width:14},axisLine:{lineStyle:{width:14}},detail:{fontSize:24},data:[{name:label(name,'指标'),value}]}];
  }else if(type==='candlestick'){
    shape(table,[5],500,1,preset.name);const dates=readLabels(0);unique(dates,'时间');
    const o=readValues(1),c=readValues(2),lo=readValues(3),hi=readValues(4);
    validate(lo.every((v,i)=>v<=Math.min(o[i],c[i])&&hi[i]>=Math.max(o[i],c[i])),'最低/最高值必须覆盖开盘及收盘值');
    root.grid={left:12,right:20,top:55,bottom:55,containLabel:true};root.tooltip={trigger:'axis'};
    root.xAxis={type:'category',data:dates};root.yAxis={type:'value',scale:true};
    root.dataZoom=[{type:'inside',xAxisIndex:0},{type:'slider',xAxisIndex:0,height:18,bottom:8}];
    root.series=[{type:'candlestick',data:dates.map((_,i)=>[o[i],c[i],lo[i],hi[i]])}];
  }else if(type==='sankey'){
    shape(table,[3],500,1,preset.name);const from=readLabels(0),to=readLabels(1),values=readValues(2);
    validate(values.every(v=>v>0)&&Number.isFinite(values.reduce((a,b)=>a+b,0)),'流量必须为有限正值，且总量有限');
    unique(from.map((v,i)=>JSON.stringify([v,to[i]])),'流向边');
    const nodes=[...new Set([...from,...to])];validate(nodes.length<=100,'桑基图最多100个节点');
    const edges=values.map((value,i)=>({source:from[i],target:to[i],value}));noCycle(nodes,edges);
    root.series=[{type:'sankey',top:55,bottom:20,left:12,right:100,nodeWidth:16,nodeGap:12,emphasis:{focus:'adjacency'},lineStyle:{color:'source',opacity:.38},data:nodes.map(name=>({name})),links:edges}];
  }else if(type==='linked'){
    shape(table,[3],500,2,preset.name);const names=readLabels(0),a=readValues(1),b=readValues(2);unique(names,'横轴类别');
    root.legend={show:true,top:25};
    root.grid=[{top:58,height:'27%',left:12,right:22,containLabel:true},{top:'51%',height:'29%',left:12,right:22,containLabel:true}];
    root.xAxis=[{type:'category',gridIndex:0,data:names,axisLabel:{show:false}},{type:'category',gridIndex:1,data:names}];
    root.yAxis=[{type:'value',gridIndex:0},{type:'value',gridIndex:1}];
    root.tooltip={trigger:'axis'};
    // One ECharts instance: shared x-axis range, not a new cross-fence protocol.
    root.dataZoom=[{type:'inside',xAxisIndex:[0,1],filterMode:'none'},{type:'slider',xAxisIndex:[0,1],filterMode:'none',height:18,bottom:5}];
    root.series=[{type:'bar',name:col(1),xAxisIndex:0,yAxisIndex:0,data:a},{type:'line',name:col(2),xAxisIndex:1,yAxisIndex:1,data:b}];
  }
  return chartBlock('echarts',root);
}
export const TOPOLOGY_SAMPLE={nodes:'ID,名称,大小\ncore,核心路由,48\nagg,汇聚节点,36\naccess,接入节点,26',links:'来源ID,去向ID,数值\ncore,agg,100\nagg,access,40'};
export function createTopologyFromTables(title,layout,nodes,links){
 const cleanNodes=validateNetwork(nodes,'nodes');
 if(!cleanNodes.rows.length)throw Error('请先导入节点表。节点 ID 会用于匹配连线。');
 const ids=new Set(cleanNodes.rows.map(row=>row[0]));
 const cleanLinks=links.rows.length?validateNetwork(links,'links',ids):links;
 const stringify=t=>JSON.stringify([t.columns,...t.rows]);
 return createTopology({title,layout,nodes:stringify(cleanNodes),links:cleanLinks.rows.length?stringify(cleanLinks):''});
}
export function createTopology(settings){
  const layout=settings.layout;validate(['force','circular'].includes(layout),'拓扑布局无效');
  const table=parseTable(settings.nodes);
  shape(table,[2,3],500);
  const nodes=table.rows.map((row,i)=>{
    const id=label(row[0],'第 '+(i+2)+' 行节点 ID'),name=label(row[1],'节点名称');
    const size=row[2]?.trim()?number(row[2],'节点大小'):28;
    validate(size>=8&&size<=80,'节点大小须为 8–80');
    return {id,name,symbolSize:size};
  });
  unique(nodes.map(n=>n.id),'节点 ID');
  const ids=new Set(nodes.map(n=>n.id));let links=[];
  if(settings.links.trim()){
    const edges=parseTable(settings.links);shape(edges,[2,3],1000);
    links=edges.rows.map((row,i)=>{
      const source=label(row[0],'第 '+(i+2)+' 行来源 ID'),target=label(row[1],'去向 ID');
      validate(ids.has(source)&&ids.has(target),'连线引用了不存在的节点：'+source+' → '+target);
      validate(source!==target,'不支持节点自连接');
      const e={source,target};if(row[2]?.trim())e.value=number(row[2],'连线数值');return e;
    });
    unique(links.map(e=>JSON.stringify([e.source,e.target])),'有向连线');
  }
  return chartBlock('graph',{title:label(settings.title?.trim()||'关系拓扑','拓扑标题'),layout,nodes,links});
}
function keysOnly(value,keys){return value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>keys.includes(k));}
export function topologyTables(source){
  try{
    const data=parseRichJson(source);
    if(!keysOnly(data,['title','layout','nodes','links'])||data.title!==undefined&&typeof data.title!=='string'||data.layout!==undefined&&!['force','circular'].includes(data.layout)||!Array.isArray(data.nodes)||!Array.isArray(data.links))return null;
    if(data.nodes.some(n=>!keysOnly(n,['id','name','symbolSize'])||typeof n.id!=='string'||n.name!==undefined&&typeof n.name!=='string'||n.symbolSize!==undefined&&typeof n.symbolSize!=='number'))return null;
    if(data.links.some(e=>!keysOnly(e,['source','target','value'])||typeof e.source!=='string'||typeof e.target!=='string'||e.value!==undefined&&typeof e.value!=='number'))return null;
    const result={title:data.title||'关系拓扑',layout:data.layout||'force',nodes:JSON.stringify([['ID','名称','大小'],...data.nodes.map(n=>[n.id,n.name??n.id,n.symbolSize??28])],null,2),links:data.links.length?JSON.stringify([['来源ID','去向ID','数值'],...data.links.map(e=>[e.source,e.target,e.value??''])],null,2):''};
    createTopology(result);return result;
  }catch{return null;}
}
