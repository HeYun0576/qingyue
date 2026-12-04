import {ChartCellError} from './studio-spec.mjs';
const DAY=86400000;
export const SCHEDULE_PRESETS=[
 {id:'timeline',name:'时间线',hint:'使用「事件、日期」两列；按日期自动排序。',sample:'事件,日期\n需求确认,2026-12-03\n原型评审,2026-12-07\n功能验收,2026-12-12\n正式上线,2026-12-16'},
 {id:'gantt',name:'甘特图',hint:'使用「任务、开始日期、结束日期」三列；开始和结束当天都计入。',sample:'任务,开始日期,结束日期\n需求梳理,2026-12-01,2026-12-04\n界面设计,2026-12-04,2026-12-09\n开发联调,2026-12-08,2026-12-14\n验收上线,2026-12-15,2026-12-15'},
];
const roles={
 timeline:[['事件','事件名称','名称','event','milestone'],['日期','事件日期','时间','date']],
 gantt:[['任务','任务名称','名称','task'],['开始日期','开始','开始时间','start','start date'],['结束日期','结束','结束时间','end','end date']]
};
const iso=n=>new Date(n).toISOString().slice(0,10);
const alias=value=>value.trim().toLowerCase().replace(/[_\s-]+/g,'');
export function normalizeScheduleDates(table,type){
 const dateNames=new Set(roles[type].slice(1).flat().map(alias));
 const dates=table.columns.map(name=>dateNames.has(alias(name)));
 return {...table,rows:table.rows.map(row=>row.map((value,i)=>dates[i]?value.replace(/^(\d{4}-\d{2}-\d{2})[ T]00:00:00(?:\.000)?Z?$/,'$1'):value))};
}
function dateCell(table,row,col){
 const raw=table.rows[row][col].trim(),v=/^(\d{4})([-/])(\d{1,2})\2(\d{1,2})(?:[ T]00:00:00(?:\.000)?Z?)?$/.exec(raw);
 if(v){
  const y=Number(v[1]),m=Number(v[3]),d=Number(v[4]),ms=Date.UTC(y,m-1,d),parsed=new Date(ms);
  if(y>=1900&&y<=9998&&parsed.getUTCFullYear()===y&&parsed.getUTCMonth()===m-1&&parsed.getUTCDate()===d)return ms;
 }
 throw new ChartCellError(table,row,col,raw?'不是有效日期，请用 YYYY-MM-DD（例如 2026-12-03）':'不能为空，请填写日期');
}
export function scheduleColumns(table,type){
 return roles[type].map(names=>{
  const hits=table.columns.flatMap((name,i)=>names.map(alias).includes(alias(name))?[i]:[]);
  if(hits.length!==1)throw new Error(hits.length?'表头中有多列对应「'+names[0]+'」，请只保留一列。':'表头缺少「'+names[0]+'」，请核对列名或下载模板。');
  return hits[0];
 });
 };
export function scheduleOption(table,type,root){
 const ids=scheduleColumns(table,type);
 if(table.rows.length>50)throw new Error('此图表最多支持 50 条记录，请拆分后导入。');
 const [labelCol,startCol,endCol]=ids;
 const entries=table.rows.map((r,i)=>{
  const name=r[labelCol].trim();
  if(!name||name.length>64||/[\x00-\x1f\x7f]/.test(name))throw new ChartCellError(table,i,labelCol,'请填写不超过 64 字的单行名称');
  const start=dateCell(table,i,startCol),end=endCol===undefined?start:dateCell(table,i,endCol);
  if(end<start)throw new ChartCellError(table,i,endCol,'不能早于开始日期');
  return {name,start,end};
 });
 if(type==='timeline')entries.sort((a,b)=>a.start-b.start);
 const gantt=type==='gantt';
 const left=Math.min(...entries.map(e=>e.start)),right=Math.max(...entries.map(e=>e.end));
 const pad=Math.max(DAY,Math.ceil((right-left)*.035/DAY)*DAY);
 const zoom=entries.length>10;
 const color=gantt?'#5248d4':'#177e95';
 root.title.subtext=left===right?iso(left):iso(left)+' ～ '+iso(right);
 root.title.subtextStyle={fontSize:10};
 root.grid={left:12,right:zoom?41:22,top:65,bottom:35,containLabel:true};
 root.xAxis={type:'time',min:iso(Math.max(Date.UTC(1899,0,1),left-pad)),max:iso(Math.min(Date.UTC(9999,11,31),right+pad+(gantt?DAY:0))),splitNumber:4,minInterval:DAY,axisLabel:{hideOverlap:true}};
 root.yAxis={type:'category',inverse:true,data:entries.map(e=>e.name),axisTick:{show:false},axisLabel:{width:95,overflow:'truncate'},splitLine:{show:true,lineStyle:{opacity:.22}}};
 root.tooltip={trigger:'item'};
 if(zoom)root.dataZoom=[{type:'slider',orient:'vertical',right:1,width:12,yAxisIndex:0,startValue:0,endValue:9,filterMode:'none',showDetail:false}];
 root.series=gantt?[{type:'lines',coordinateSystem:'cartesian2d',clip:true,lineStyle:{width:11,color,opacity:1},data:entries.map((e,i)=>({name:e.name+' · '+iso(e.start)+' 至 '+iso(e.end),coords:[[iso(e.start),i],[iso(e.end+DAY),i]]}))}]:
 [{type:'scatter',name:'事件',symbolSize:11,itemStyle:{color},data:entries.map((e,i)=>({name:e.name+' · '+iso(e.start),value:[iso(e.start),i]}))}];
 return root;
}
