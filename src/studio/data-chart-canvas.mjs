// Canvas operations transform a fresh draft, preserving fields unrelated to the edit.
import {calculatorSpec,chartOption,parseRichJson} from '../renderer/rich-spec.mjs';

const list = v => Array.isArray(v) ? v : v ? [v] : [];
const obj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const types = (ss,...names) => ss.length>0&&ss.every(s=>names.includes(s.type));
const read = (kind,source) => {
  const d=parseRichJson(source);
  const graph=kind==='graph'&&Array.isArray(d.nodes)&&Array.isArray(d.links);
  const ss=graph?[{type:'graph',data:d.nodes,links:d.links}]:list(d.series);
  return {d,graph,ss};
};
const finish=(kind,d)=>{
  const value=JSON.stringify(d,null,2);
  if(kind==='qingyue-ui')calculatorSpec(value);
  else if(kind==='echarts'||kind==='graph')chartOption(value,kind);
  else parseRichJson(value);
  return value;
};
const available=[
 ['#4678D3','#168A87','#E2A34A','#8966BB','#D56B79','#5D8CAD'],
 ['#0E7490','#059669','#65A30D','#7C3AED','#BE185D','#4F46E5'],
 ['#A34757','#BB710E','#5D7995','#6E5B83','#258278','#738A36']
];
const accents=['#4678D3','#168A87','#A34757'];
const unique=(base,used)=>{let name=base,i=2;while(used.includes(name))name=base+' '+i++;return name;};
const named=(id,label,current,choices)=>({id,label,current,choices});
const options=(...a)=>a;

export function dataCanvasStyles(kind,source) {
  if(!['echarts','graph','dashboard','qingyue-ui'].includes(kind)||!source)return [];
  const {d,graph,ss}=read(kind,source),s=ss[0],out=[];
  const palettes=accents.map((v,i)=>['palette-'+i,['清蓝','青绿','暖棕'][i]]);
  const palette=d.color?available.findIndex(p=>JSON.stringify(p)===JSON.stringify(d.color)):accents.indexOf(d.accent);
  out.push(named('palette','配色',palette<0?'':'palette-'+palette,palettes));
  if(graph)return [...out,named('layout','拓扑布局',d.layout==='circular'?'circular':'force',options(['circular','环形'],['force','力导向']))];
  if(kind==='dashboard'||kind==='qingyue-ui')return [...out,named('card-layout','卡片布局',d.presentation==='list'?'list':'grid',options(['grid','自适应卡片'],['list','单列卡片']))];
  if(!s)return out;
  if(ss.length===1&&s.type==='pie')out.push(named('radius','扇形外观',Array.isArray(s.radius)&&parseFloat(s.radius[0])>0?'ring':'pie',options(['ring','环形图'],['pie','实心饼图'])));
  if(types(ss,'bar')&&ss.length>1&&!ss.some(x=>x.silent)&&cartesian(d,ss))
    out.push(named('stack','柱状排列',ss.every(x=>!!x.stack)&&new Set(ss.map(x=>x.stack)).size===1?'stacked':'grouped',options(['grouped','并排柱'],['stacked','堆叠柱'])));
  if(types(ss,'bar')&&cartesian(d,ss))
    out.push(named('orientation','柱条方向',d.yAxis.type==='category'?'horizontal':'vertical',options(['vertical','竖向柱'],['horizontal','横向条'])));
  if(types(ss,'line')){
    out.push(named('shape','曲线外观',ss.every(x=>x.step==='middle')?'step':ss.every(x=>x.smooth===true&&!x.step)?'smooth':ss.every(x=>!x.smooth&&!x.step)?'straight':'',options(['straight','折线'],['smooth','平滑曲线'],['step','阶梯线'])));
    out.push(named('area','面积填充',ss.every(x=>!!x.areaStyle)?'on':ss.every(x=>!x.areaStyle)?'off':'',options(['off','仅曲线'],['on','显示面积'])));
  }
  if(types(ss,'scatter','effectScatter'))out.push(named('scatter','散点形状',ss.every(x=>x.symbol===s.symbol)?s.symbol||'circle':'',options(['circle','圆形'],['diamond','菱形'],['triangle','三角'])));
  if(!types(ss,'line')&&ss.some(x=>x.type==='line')){
    const curves=ss.filter(x=>x.type==='line');
    out.push(named('combo-line','组合曲线',curves.every(x=>x.smooth)?'smooth':curves.every(x=>!x.smooth)?'straight':'',options(['straight','折线'],['smooth','平滑曲线'])));
  }
  if(ss.length!==1)return out;
  if(s.type==='heatmap')out.push(named('heat-label','单元格数值',s.label?.show?'show':'hide',options(['show','显示数值'],['hide','按颜色显示'])));
  if(s.type==='candlestick')out.push(named('candle','烛线外观',s.itemStyle?.color==='rgba(0,0,0,0)'?'outline':'fill',options(['fill','实心烛线'],['outline','空心阳线'])));
  if(s.type==='boxplot'&&obj(d.xAxis)&&obj(d.yAxis)&&!d.dataZoom&&!d.dataset&&!s.encode&&(d.xAxis.type==='category'||d.yAxis.type==='category'))
    out.push(named('box','箱线方向',d.yAxis.type==='category'?'horizontal':'vertical',options(['vertical','竖向箱线'],['horizontal','横向箱线'])));
  if(s.type==='tree')out.push(named('tree','树图布局',s.layout==='radial'?'radial':s.orient||'LR',options(['LR','横向树'],['TB','纵向树'],['radial','径向树'])));
  if(s.type==='sunburst')out.push(named('sun','旭日标注',s.label?.rotate||'radial',options(['radial','径向文字'],['tangential','沿圆文字'])));
  if(s.type==='sankey')out.push(named('sankey','桑基方向',s.orient||'horizontal',options(['horizontal','横向'],['vertical','纵向'])));
  if(s.type==='funnel')out.push(named('funnel','漏斗顺序',s.sort||'descending',options(['descending','由大到小'],['ascending','由小到大'],['none','保留原顺序'])));
  if(s.type==='gauge')out.push(named('gauge','表盘角度',s.startAngle===180?'semi':'wide',options(['wide','宽弧表盘'],['semi','半圆表盘'])));
  if(s.type==='radar')out.push(named('radar','雷达网格',d.radar?.shape||'polygon',options(['polygon','多边网格'],['circle','圆形网格'])));
  if(s.type==='treemap')out.push(named('treemap','矩形层级',s.breadcrumb?.show===false?'hide':'show',options(['hide','隐藏层级导航'],['show','显示层级导航'])));
  return out;
}
export function setDataCanvasStyle(kind,source,id,value) {
  const {d,graph,ss}=read(kind,source),s=ss[0];
  const style=dataCanvasStyles(kind,source).find(x=>x.id===id);
  if(!style?.choices.some(([v])=>v===value))throw Error('这个图表不支持该显示方式');
  if(id==='palette'){
    const ix=Number(value.at(-1));
    if(kind==='dashboard'||kind==='qingyue-ui')d.accent=accents[ix];
    else if(ss.some(x=>x.type==='heatmap')&&obj(d.visualMap)){
      const cols=[['#EEF7FA','#BAD6F5','#4678D3','#234779'],['#EDF7F0','#A8DCC8','#168A87','#17584A'],['#FCF3E9','#F2C798','#BC7D53','#8B4348']];
      d.color=available[ix];d.visualMap.inRange={...d.visualMap.inRange,color:cols[ix]};
    }else d.color=available[ix];
  }else if(id==='card-layout')d.presentation=value;
  else if(id==='layout'&&graph)d.layout=value;
  else if(id==='radius'){
    const outer=(Array.isArray(s.radius)?s.radius.at(-1):s.radius)||'68%';
    s.radius=value==='ring'?['38%',outer]:outer;
  }else if(id==='stack')for(const x of ss){if(value==='stacked')x.stack='studio-total';else delete x.stack;}
  else if(id==='box'){
    if((value==='horizontal')!==(d.yAxis.type==='category'))[d.xAxis,d.yAxis]=[d.yAxis,d.xAxis];
    s.layout=value;
  }else if(id==='orientation'){
    const next=value==='horizontal'?'yAxis':'xAxis';
    if(d[next].type!=='category'){
      [d.xAxis,d.yAxis]=[d.yAxis,d.xAxis];
      for(const x of ss){
        if(x.label&&['top','right','bottom','left'].includes(x.label.position))x.label={...x.label,position:value==='horizontal'?'right':'top'};
        if(Array.isArray(x.itemStyle?.borderRadius)&&x.itemStyle.borderRadius.length===4){
          const [a,b,c,e]=x.itemStyle.borderRadius;
          x.itemStyle={...x.itemStyle,borderRadius:value==='horizontal'?[e,a,b,c]:[b,c,e,a]};
        }
      }
    }
  }else if(id==='shape')for(const x of ss){x.smooth=value==='smooth';if(value==='step')x.step='middle';else delete x.step;}
  else if(id==='area')for(const x of ss){if(value==='on')x.areaStyle ||= {opacity:.18};else delete x.areaStyle;}
  else if(id==='scatter')for(const x of ss)x.symbol=value;
  else if(id==='combo-line')for(const x of ss.filter(x=>x.type==='line'))x.smooth=value==='smooth';
  else if(id==='heat-label')s.label={...s.label,show:value==='show'};
  else if(id==='candle'){
    const positive=s.itemStyle?.borderColor||s.itemStyle?.color||'#EB5454';
    s.itemStyle={...s.itemStyle,borderColor:positive,color:value==='outline'?'rgba(0,0,0,0)':positive};
  }
  else if(id==='tree'){
    s.layout=value==='radial'?'radial':'orthogonal';if(value!=='radial')s.orient=value;
    if(value==='TB'){s.label={...s.label,position:'top',align:'center'};s.leaves={...s.leaves,label:{...s.leaves?.label,position:'bottom',align:'center'}};}
    else if(value==='LR'){s.label={...s.label,position:'left',align:'right'};s.leaves={...s.leaves,label:{...s.leaves?.label,position:'right',align:'left'}};}
    else {s.label={...s.label,position:'right',align:'left'};s.leaves={...s.leaves,label:{...s.leaves?.label,position:'right',align:'left'}};}
  }else if(id==='sun')s.label={...s.label,rotate:value};
  else if(id==='sankey')s.orient=value;
  else if(id==='funnel')s.sort=value;
  else if(id==='gauge'){s.startAngle=value==='semi'?180:200;s.endAngle=value==='semi'?0:-20;}
  else if(id==='radar')d.radar={...d.radar,shape:value};
  else if(id==='treemap')s.breadcrumb={...s.breadcrumb,show:value==='show'};
  return finish(kind,d);
}
function cartesian(d,ss){
  if(!obj(d.xAxis)||!obj(d.yAxis)||d.dataset||d.dataZoom||d.visualMap)return false;
  if(!((d.xAxis.type==='category'&&d.yAxis.type==='value')||(d.yAxis.type==='category'&&d.xAxis.type==='value')))return false;
  return ss.every(s=>!s.encode&&!s.coordinateSystem&&!s.markLine&&!s.markArea&&!s.markPoint&&Array.isArray(s.data)&&s.data.every(v=>!Array.isArray(obj(v)?v.value:v)));
}
function categories(d,ss){
  const x=list(d.xAxis),y=list(d.yAxis),axes=[...x,...y].filter(a=>a.type==='category'&&Array.isArray(a.data));
  if(axes.length!==1||d.dataset||ss.some(s=>!Array.isArray(s.data)||s.data.length!==axes[0].data.length||!['bar','line','boxplot','candlestick','pictorialBar'].includes(s.type)||s.encode||s.coordinateSystem))return null;
  return axes[0];
}
const network=(graph,s)=>graph||s?.type==='sankey'||s?.type==='graph';
const nodeId=(graph,p)=>graph?String(p.id):String(p.name??p.id);
const hierarchy=['tree','treemap','sunburst'];
const supportedPoints=['pie','funnel','gauge','scatter','effectScatter','radar','heatmap','bar','line','boxplot','candlestick','pictorialBar'];
const more=(key,label)=>({key,label});
export function dataCanvasAdditions(kind,source,selection){
  if(!['echarts','graph','dashboard','qingyue-ui'].includes(kind)||!source)return [];
  const {d,graph,ss}=read(kind,source),s=ss[selection?.series??0];
  if(kind==='dashboard')return d.metrics.length<24?[more('metric','添加指标')]:[];
  if(kind==='qingyue-ui')return [...(d.inputs.length<12?[more('input','添加滑块')]:[]),...(d.outputs.length<12?[more('output','添加结果')]:[])];
  if(!s||!Array.isArray(s.data)||s.data.length>=500||d.dataset||s.encode)return [];
  if(network(graph,s))return Array.isArray(s.links)?[more('node','添加节点')]:[];
  if(hierarchy.includes(s.type))return s.type==='tree'?selection?.path?[more('branch','添加子节点')]:[]:[more('branch',selection?.path?'添加子节点':'添加节点')];
  if(s.type==='heatmap')return [more('heat-x','添加一列'),more('heat-y','添加一行')];
  if(s.type==='radar')return [more('point','添加方案'),more('radar-axis','添加维度')];
  if(s.type==='gauge')return []; // This template is one dial, not multiple stacked needles.
  if(categories(d,ss))return [more('category','添加一组数据')];
  if(supportedPoints.includes(s.type)&&!['bar','line','pictorialBar','boxplot','candlestick'].includes(s.type))return [more('point','添加数据')];
  return [];
}
function networkOk(graph,s){
  const ids=new Set(s.data.map(n=>nodeId(graph,n)));
  if(ids.size!==s.data.length)throw Error('节点名称不能重复');
  if(s.links.length>2000||s.links.some(l=>!ids.has(String(l.source))||!ids.has(String(l.target))))throw Error('连接端点不存在或超出上限');
  if(s.type!=='sankey')return;
  const edges=new Map();
  for(const l of s.links){
    if(!Number.isFinite(l.value)||l.value<=0)throw Error('桑基图权重必须大于 0');
    const a=edges.get(l.source)||[];a.push(l.target);edges.set(l.source,a);
  }
  const visiting=new Set(),done=new Set();
  const visit=id=>{if(visiting.has(id))throw Error('桑基图不允许循环连接');if(done.has(id))return;visiting.add(id);for(const b of edges.get(id)||[])visit(b);visiting.delete(id);done.add(id);};
  for(const id of ids)visit(id);
}
const findBranch=(s,path)=>{
  let arr=s.data,index;
  for(let i=0;i<path.length;i++){
    index=path[i];
    if(!arr?.[index])return null;
    if(i+1<path.length)arr=arr[index].children;
  }
  return {arr,index,point:arr[index]};
};
export function dataCanvasPointRef(kind,source,hit){
  const {ss}=read(kind,source),s=ss[hit.seriesIndex];
  if(!s||!Number.isInteger(hit.dataIndex)||hit.dataIndex<0)return null;
  const ref={series:hit.seriesIndex,index:hit.dataIndex,edge:hit.dataType==='edge'};
  if(hierarchy.includes(s.type)){
    const rawPath=hit.data?.__qyCanvasPath;
    if(Array.isArray(rawPath)&&rawPath.length>0&&rawPath.length<=13&&rawPath.every(x=>Number.isInteger(x)&&x>=0)){
      const node=findBranch(s,rawPath)?.point;
      if(node&&node.name===hit.name){ref.path=rawPath;return ref;}
    }
    const found=[];
    const visit=(pool,parents,depth)=>{if(!Array.isArray(pool)||depth>12)return;pool.forEach((p,i)=>{
      if(!obj(p))return;
      const path=[...parents,i];
      if(hit.data?.id!==undefined?p.id===hit.data.id:p.name===hit.name)found.push(path);
      visit(p.children,path,depth+1);
    });};
    visit(s.data,[],0);
    if(found.length!==1)return null;ref.path=found[0];
  }
  return ref;
}
function nextValue(s,v){
  if(s.type==='boxplot')return Array.isArray(v)&&v.length===5?[...v]:[2,4,6,8,10];
  if(s.type==='candlestick')return Array.isArray(v)&&v.length===4?[...v]:[20,24,18,26];
  if(s.type==='radar')return Array.isArray(v)?[...v]:[];
  if(s.type==='scatter'||s.type==='effectScatter')return [Array.isArray(v)?Number(v[0])+2:1,Array.isArray(v)?v[1]:1,...(Array.isArray(v)?v.slice(2):[])];
  return typeof v==='number'&&v!==0?v:1;
}
export function dataDerivedFamily(kind,d){
  if(kind!=='echarts')return undefined;
  const ss=list(d.series),axis=categories(d,ss);
  if(!axis||axis.data.length<1||ss.some(s=>s.data.some(p=>typeof (obj(p)?p.value:p)!=='number'||!Number.isFinite(obj(p)?p.value:p))))return undefined;
  // Don't silently overwrite real measurements in a normal combination
  // chart simply because an unrelated line mentions percentages.
  if(ss.length===2&&ss[0].type==='bar'&&ss[1].type==='line'&&['累积占比','累计占比'].includes(ss[1].name)&&
   ss[1].yAxisIndex===1&&list(d.yAxis)[1]?.type==='value')return 'pareto';
  if(axis.data.length>=3&&ss.length===4&&ss[0].silent===true&&ss.every(s=>s.type==='bar'&&s.stack==='waterfall')&&
   ss.map(s=>s.name).join('|')==='辅助基线|增加|减少|起止值')return 'waterfall';
}
export function derivedInputRole(family,series,index,length){
  if(family==='pareto')return series===0?'原始频数':null;
  if(family==='waterfall'){
    if(series===3&&index===0)return '初始值';
    if(index>0&&index<length-1&&series===1)return '原始增加量';
    if(index>0&&index<length-1&&series===2)return '原始减少量';
  }
  return null;
}
function adjustSummary(d,ss){
  const family=dataDerivedFamily('echarts',d);
  if(family==='pareto'){
    const values=ss[0].data.map(v=>Number(obj(v)?v.value:v));
    if(values.some(v=>v<0||!Number.isFinite(v)))throw Error('帕累托图频数须为非负数');
    let count=0;const sum=values.reduce((a,b)=>a+b,0);
    ss[1].data=values.map((v,i)=>{count+=v;const n=sum?Math.round(count/sum*10000)/100:0;return obj(ss[1].data[i])?{...ss[1].data[i],value:n}:n;});
  }
  if(family==='waterfall'){
    const get=(s,i)=>Number(obj(s.data[i])?s.data[i].value:s.data[i]),put=(s,i,v)=>{s.data[i]=obj(s.data[i])?{...s.data[i],value:v}:v;};
    let total=get(ss[3],0),last=ss[0].data.length-1;
    for(let i=1;i<last;i++){const up=get(ss[1],i),down=get(ss[2],i);if(up<0||down<0||!Number.isFinite(up)||!Number.isFinite(down))throw Error('瀑布图的增加与减少量须为非负');const next=total+up-down;put(ss[0],i,Math.min(total,next));total=next;}
    if(last>0)put(ss[3],last,total);
  }
}
export function normalizeDataCanvasDraft(kind,d){if(kind==='echarts')adjustSummary(d,list(d.series));return d;}
export function addDataCanvasObject(kind,source,key,selection){
  if(!dataCanvasAdditions(kind,source,selection).some(x=>x.key===key))throw Error('该图形不能添加此项目');
  const {d,graph,ss}=read(kind,source),s=ss[selection?.series??0];
  if(key==='metric')d.metrics.push({label:unique('新指标',d.metrics.map(m=>m.label)),value:0});
  else if(key==='input'||key==='output'){
    if(key==='input'){
      let i=1;while(d.inputs.some(x=>x.id==='studio_input_'+i))i++;
      d.inputs.push({id:'studio_input_'+i,label:unique('新滑块',d.inputs.map(x=>x.label)),min:0,max:100,step:1,value:50});
    }else d.outputs.push({label:unique('新结果',d.outputs.map(x=>x.label)),expr:d.inputs[0]?{var:d.inputs[0].id}:0,decimals:1});
  }else if(key==='node'){
    let i=1;while(s.data.some(p=>nodeId(graph,p)==='studio-'+i))i++;
    const name=unique('新节点',s.data.map(p=>String(p.name??p.id)));
    s.data.push(graph?{id:'studio-'+i,name,symbolSize:28}:s.type==='sankey'?{name,value:1}:{name,symbolSize:28});
    if(s.type==='sankey'&&s.data.length>1){
      const from=s.data[selection?.index??0]??s.data[0];
      s.links.push({source:nodeId(graph,from),target:name,value:1});networkOk(graph,s);
    }
  }else if(key==='branch'){
    const parent=selection?.path&&findBranch(s,selection.path)?.point;
    const pool=parent?(parent.children ||= []):s.data;
    const all=[];const gather=(nodes,d)=>{if(d>12)return;for(const x of nodes){all.push(x.name);if(Array.isArray(x.children))gather(x.children,d+1);}};gather(s.data,0);
    pool.push({name:unique('新节点',all),...(s.type==='tree'?{}:{value:1})});
  }else if(key==='heat-x'||key==='heat-y'){
    const axis=key==='heat-x'?d.xAxis:d.yAxis,other=key==='heat-x'?d.yAxis:d.xAxis;
    if(!Array.isArray(axis?.data)||!Array.isArray(other?.data)||s.data.length+other.data.length>25000)throw Error('热力图需要有效且长度适中的行列');
    const ix=axis.data.length;axis.data.push(unique(key==='heat-x'?'新列':'新行',axis.data));
    for(let i=0;i<other.data.length;i++)s.data.push(key==='heat-x'?[ix,i,1]:[i,ix,1]);
  }else if(key==='radar-axis'){
    if(!Array.isArray(d.radar?.indicator)||d.radar.indicator.length>=24)throw Error('雷达图最多支持编辑 24 个维度');
    d.radar.indicator.push({name:unique('新维度',d.radar.indicator.map(x=>x.name)),max:100});
    for(const p of s.data){if(!Array.isArray(p.value))throw Error('雷达图方案需要维度数据');p.value.push(50);}
  }else if(key==='category'){
    const axis=categories(d,ss),waterfall=ss[0].silent&&ss[0].stack==='waterfall';
    const at=waterfall?axis.data.length-1:axis.data.length;
    axis.data.splice(at,0,unique('新分类',axis.data.map(x=>obj(x)?x.value:x)));
    for(const [i,p] of ss.entries()){
      const existing=p.data[Math.max(0,(selection?.index??at)-1)],v=obj(existing)?existing.value:existing;
      p.data.splice(at,0,waterfall?(i===1?1:0):nextValue(p,v));
    }
    adjustSummary(d,ss);
  }else if(key==='point'){
    const existing=s.data[selection?.index??0],v=obj(existing)?existing.value:existing;
    const target=nextValue(s,v);
    if(s.type==='radar')s.data.push({name:unique('新方案',s.data.map(p=>p.name)),value:target.length?target:d.radar.indicator.map(p=>p.max/2)});
    else if(s.type==='pie'||s.type==='funnel')s.data.push({name:unique('新分类',s.data.map(p=>p.name)),value:target});
    else s.data.push(obj(existing)?{...existing,id:undefined,name:undefined,value:target}:target);
  }
  return finish(kind,d);
}
export function dataCanvasCanRemove(kind,source,ref){
  if(!ref||!source)return false;
  const {d,graph,ss}=read(kind,source),s=ss[ref.series];
  if(kind==='dashboard')return d.metrics.length>1&&!!d.metrics[ref.index];
  if(kind==='qingyue-ui'&&ref.item==='output')return d.outputs.length>1&&!!d.outputs[ref.index];
  if(kind==='qingyue-ui'&&ref.item==='input'){
    const item=d.inputs[ref.index];
    const uses=(expr,id)=>obj(expr)&&(expr.var===id||list(expr.args).some(x=>uses(x,id)));
    return !!item&&!d.outputs.some(o=>uses(o.expr,item.id));
  }
  if(!s||d.dataset||s.encode||!Array.isArray(s.data))return false;
  if(ref.edge)return network(graph,s)&&!!s.links?.[ref.index];
  if(network(graph,s)&&!Array.isArray(s.links))return false;
  if(ref.path){const found=findBranch(s,ref.path);return !!found&&(ref.path.length>1||found.arr.length>1);}
  if(s.data.length<=1||!s.data[ref.index]&&s.data[ref.index]!==0)return false;
  const axis=categories(d,ss);
  if(axis&&ss[0].silent&&ss[0].stack==='waterfall')return ref.index>0&&ref.index<axis.data.length-1;
  return !!axis||network(graph,s)||supportedPoints.includes(s.type)&&!['bar','line','pictorialBar','boxplot','candlestick','gauge'].includes(s.type);
}
export function removeDataCanvasObject(kind,source,ref){
  if(!dataCanvasCanRemove(kind,source,ref))throw Error('这个项目不能删除，或至少需要保留一项');
  const {d,graph,ss}=read(kind,source),s=ss[ref.series];
  if(kind==='dashboard')d.metrics.splice(ref.index,1);
  else if(kind==='qingyue-ui')d[ref.item==='input'?'inputs':'outputs'].splice(ref.index,1);
  else if(ref.edge)s.links.splice(ref.index,1);
  else if(ref.path){const {arr,index}=findBranch(s,ref.path);arr.splice(index,1);}
  else if(network(graph,s)){
    const [p]=s.data.splice(ref.index,1),id=nodeId(graph,p);
    for(let i=s.links.length-1;i>=0;i--)if(String(s.links[i].source)===id||String(s.links[i].target)===id)s.links.splice(i,1);
  }else{
    const axis=categories(d,ss);
    if(axis){axis.data.splice(ref.index,1);for(const x of ss)x.data.splice(ref.index,1);adjustSummary(d,ss);}
    else s.data.splice(ref.index,1);
  }
  return finish(kind,d);
}
export function isDataCanvasNetwork(kind,source){
  if(!['echarts','graph'].includes(kind)||!source)return false;
  const {graph,ss}=read(kind,source);return ss.length===1&&network(graph,ss[0])&&Array.isArray(ss[0].data)&&Array.isArray(ss[0].links);
}
export function connectDataCanvasNodes(kind,source,from,to){
  if(!isDataCanvasNetwork(kind,source))throw Error('这张图不支持连接');
  const {d,graph,ss}=read(kind,source),s=ss[0];
  if(!s.data[from]||!s.data[to]||from===to)throw Error('请点选两个不同的节点');
  const a=nodeId(graph,s.data[from]),b=nodeId(graph,s.data[to]);
  if(s.links.some(l=>String(l.source)===a&&String(l.target)===b))throw Error('这两个节点已有此方向的连线');
  s.links.push({source:a,target:b,...(s.type==='sankey'?{value:1}:{})});networkOk(graph,s);
  return finish(kind,d);
}
