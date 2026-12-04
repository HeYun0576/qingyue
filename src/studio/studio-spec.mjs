import { chartOption, parseRichJson, calculatorSpec } from '../renderer/rich-spec.mjs';
import { MINDMAP_LAYOUTS } from '../creative/mindmap-data.mjs';

export const MAX_SOURCE = 1024 * 1024;
const MAX_ROWS = 1000, MAX_COLUMNS = 50;
function checkSize(text) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > MAX_SOURCE) throw new Error('数据文本超过 1 MiB');
}
function cell(value) {
  if (value == null) return '';
  if (typeof value !== 'string' && (typeof value !== 'number' || !Number.isFinite(value)) && typeof value !== 'boolean') throw new Error('只支持平面字符串、数字和布尔值');
  const text = String(value);
  if (text.length > 4096) throw new Error('单元格超过 4096 字符');
  return text;
}
export function isChartWorksheetTruncated(sheet) {
  return sheet.chartDataTruncated??sheet.truncated;
}
export function assertFullChartWorksheet(sheet) {
  if(!sheet)throw new Error('工作表不存在');
  if(isChartWorksheetTruncated(sheet))throw new Error('工作表「'+sheet.name+'」超过读取限制，不能用不完整的数据作图。请缩小工作表范围，或另存需要的数据后导入');
}
export function xlsxChartRows(sheet) {
  assertFullChartWorksheet(sheet);
  const rows=sheet.rows.map(row=>row.map(cell=>cell.cachedFormulaResult??cell.value));
  let width=0;
  for(const row of rows)for(let i=row.length-1;i>=width;i--){
    if(row[i].trim()){width=i+1;break;}
  }
  return rows.map(row=>row.slice(0,width));
}
export function xlsxChartFormulaNote(sheet) {
  let saved=false,unavailable=false;
  for(const row of sheet.rows)for(const cell of row){
    if(cell.cachedFormulaResult===null)unavailable=true;
    else if(cell.cachedFormulaResult!==undefined)saved=true;
  }
  if(unavailable)return '没有可用结果的公式，请在 Excel 中检查、重算并保存，或改为数值';
  return saved?'公式列使用工作簿上次保存的结果，Studio 不会重算':'';
}
export function tableFromRows(input) {
  if (!Array.isArray(input) || input.length > MAX_ROWS + 1) throw new Error('最多支持 1000 条数据记录');
  const rows = input.map(row => {
    if (!Array.isArray(row) || row.length > MAX_COLUMNS) throw new Error('最多支持 50 列');
    return row.map(cell);
  }).filter(row => row.some(v => v.trim() !== ''));
  if (!rows.length) throw new Error('文件为空或没有可读取的内容。');
  if (rows.length===1) throw new Error('只有表头，没有数据行。请在表头下至少填写一条数据。');
  const header = rows.shift();
  // Ignore only trailing columns empty across every row (common in spreadsheets).
  while (header.length && !header.at(-1).trim() && rows.every(row => !(row[header.length-1] || '').trim())) header.pop();
  const columns = header.map(v => v.trim());
  if(!columns.length)throw new Error('第一行缺少表头');
  const seen=new Map();
  columns.forEach((name,i)=>{
    if(!name)throw new Error('表头第 '+(i+1)+' 列没有名称');
    if(seen.has(name))throw new Error('表头第 '+(i+1)+' 列「'+name+'」与第 '+(seen.get(name)+1)+' 列重名');
    seen.set(name,i);
  });
  const records = rows.map((row,i) => {
    const extra=row.findIndex((v,j)=>j>=columns.length&&v.trim());
    if(extra>=0)throw new Error('数据第 '+(i+1)+' 行第 '+(extra+1)+' 列没有对应表头');
    return columns.map((_,j)=>row[j] ?? '');
  });
  checkSize(JSON.stringify([columns,...records]));
  return { columns, rows: records };
}
function delimited(text, separator) {
  const rows=[]; let row=[], value='', quoted=false, closed=false;
  const pushCell=()=>{row.push(value);value='';closed=false;if(row.length>MAX_COLUMNS)throw new Error('最多支持 50 列');};
  const pushRow=()=>{pushCell();if(row.some(v=>v.trim()))rows.push(row);row=[];if(rows.length>MAX_ROWS+1)throw new Error('最多支持 1000 条数据记录');};
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){
      if(c==='"'){if(text[i+1]==='"'){value+='"';i++;}else{quoted=false;closed=true;}}
      else value+=c;
      continue;
    }
    if(c===separator){pushCell();continue;}
    if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;pushRow();continue;}
    if(closed)throw new Error('引号结束后必须是分隔符或换行');
    if(c==='"'){if(value)throw new Error('引号必须位于单元格开头');quoted=true;}
    else value+=c;
  }
  if(quoted)throw new Error('存在未闭合的 CSV 引号');
  if(value||row.length||closed)pushRow();
  return tableFromRows(rows);
}
function headerSeparators(text) {
  const found=new Set();
  let quoted=false,occupied=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){
      if(quoted&&text[i+1]==='"'){i++;continue;}
      quoted=!quoted;occupied=true;continue;
    }
    if(quoted)continue;
    if(c==='\n'||c==='\r'){if(occupied)break;continue;}
    if(c===','||c===';'||c==='\t'){found.add(c);occupied=true;}
    else if(c.trim())occupied=true;
  }
  return found;
}
export function parseTable(raw, format='auto') {
  checkSize(raw);
  const text=raw.replace(/^\uFEFF/,'');
  if(!text.trim())throw new Error('文件为空或没有可读取的内容。');
  if(format==='auto'&&text.trimStart().startsWith('['))format='json';
  if(format==='tsv')return delimited(text,'\t');
  if(format==='csv'||format==='auto'){
    const header=headerSeparators(text);
    // An explicit CSV import gives precedence to commas, and accepts the
    // semicolon form Excel emits in some locales. Quoted punctuation is data.
    const separator=format==='auto'&&header.has('\t')?'\t':header.has(',')?',':header.has(';')?';':',';
    return delimited(text,separator);
  }
  if(format!=='json')throw new Error('不支持的数据格式');
  let data;
  try{data=JSON.parse(text);}catch{throw new Error('JSON 格式不正确，请检查括号、引号和逗号。');}
  if(!Array.isArray(data)||!data.length||data.length>MAX_ROWS+1)throw new Error('JSON 必须是非空数组，最多 1000 条记录');
  if(data.every(Array.isArray))return tableFromRows(data);
  if(data.length>MAX_ROWS||!data.every(row=>row&&typeof row==='object'&&!Array.isArray(row)))throw new Error('JSON 须为平面对象数组或首行为表头的二维数组');
  const columns=[...new Set(data.flatMap(row=>Object.keys(row)))];
  if(!columns.length||columns.length>MAX_COLUMNS)throw new Error('JSON 需要 1–50 个字段');
  if(columns.some(k=>['__proto__','constructor','prototype'].includes(k)))throw new Error('不允许的字段名');
  return tableFromRows([columns,...data.map(row=>columns.map(k=>Object.hasOwn(row,k)?row[k]:''))]);
}
function numeric(value, name) {
  if(typeof value==='string'&&!value.trim())throw new Error(name+' 不能为空');
  if(typeof value!=='string'&&typeof value!=='number')throw new Error(name+' 必须为数字');
  const n=Number(value);
  if(!Number.isFinite(n))throw new Error(name+' 必须为有限数字');
  return n;
}
export class ChartCellError extends Error {
  constructor(table,row,column,reason){
    super('数据第 '+(row+1)+' 行 · 「'+table.columns[column]+'」'+reason);
    this.row=row;this.column=column;
  }
}
const isNumberCell=value=>typeof value==='string'&&!!value.trim()&&Number.isFinite(Number(value));
// Prefer a sheet that can preview with the same recommended columns the
// editor will use. An incomplete sheet stays selectable for manual repair.
export function hasChartData(table,type){
  if(type==='combo')return table.rows.some(row=>row.filter(value=>value.trim()).length>=3&&row.filter(isNumberCell).length>=2);
  const {category,value}=suggestChartFields(table,type);
  const pie=type==='pie'||type==='donut';
  if(category<0||value<0||!table.rows.length)return false;
  return table.rows.every(row=>!!row[category]?.trim()&&isNumberCell(row[value])
    &&(type!=='scatter'||isNumberCell(row[category]))&&(!pie||Number(row[value])>=0))
    &&(!pie||table.rows.some(row=>Number(row[value])>0));
}
export function suggestChartFields(table,type){
  const candidates=table.columns.map((name,index)=>{
    const numbers=table.rows.reduce((count,row)=>count+Number(isNumberCell(row[index])),0);
    return {index,ratio:numbers/table.rows.length,id:/^(?:[a-z]+[_ -])?(?:id|code|no\.?|index)$|序号|编号|编码|工号|学号|流水号/i.test(name),label:/分类|类别|日期|时间|月份|周次|季度|地区|名称|城市|^category$|^label$|^date$/i.test(name),x:/^x(?:轴|[ _-].*)?$/i.test(name)};
  });
  const order=(a,b)=>b.ratio-a.ratio||a.index-b.index;
  const numerical=(a,b)=>Number(!a.ratio)-Number(!b.ratio)||Number(a.id)-Number(b.id)||order(a,b);
  const category=type==='scatter'
    ? [...candidates].sort((a,b)=>Number(b.x)-Number(a.x)||numerical(a,b))[0]
    : [...candidates].sort((a,b)=>Number(b.label)-Number(a.label)||a.ratio-b.ratio||Number(b.id)-Number(a.id)||a.index-b.index)[0];
  // Identifiers are valid category labels but never silently become a measure.
  // A user can still pick an identifier explicitly from the list.
  const value=candidates.filter(c=>c!==category&&!c.id).sort(numerical)[0];
  return {category:category?.index??-1,value:value?.index??-1};
}
function chartNumber(table,row,column){
  const cell=table.rows[row][column];
  if(!isNumberCell(cell))throw new ChartCellError(table,row,column,cell?.trim()?'需填写有效数字':'不能为空');
  return Number(cell);
}
function block(kind, value) {
  const source=JSON.stringify(value,null,2);
  if(new TextEncoder().encode(source).length>512*1024)throw new Error('组件配置超过 512 KiB');
  if(kind==='echarts')chartOption(source);
  else if(kind==='qingyue-ui')calculatorSpec(source);
  else parseRichJson(source);
  const fence=String.fromCharCode(96).repeat(3);
  return {kind,source,markdown:fence+kind+'\n'+source+'\n'+fence};
}
export function createChart(table, settings) {
  const {type,title,category,value}=settings;
  if(!['bar','line','pie','donut','scatter','area','combo'].includes(type))throw new Error('图表类型不受支持');
  const columns=settings.values??[value];
  if(!Array.isArray(columns)||columns.length<1||columns.length>8||new Set(columns).size!==columns.length||
     !Number.isInteger(category)||!table.columns[category]||columns.some(i=>!Number.isInteger(i)||i===category||!table.columns[i]))throw new Error('请选择分类列与 1–8 个不同的数值列');
  if(type==='combo'&&columns.length<2)throw new Error('组合图至少选择两个数值系列，且应使用相同量纲');
  if(['pie','donut'].includes(type)&&columns.length!==1)throw new Error('饼图和环形图仅支持一个数值列');
  const filter=settings.filter, aggregate=settings.aggregate??'none', sort=settings.sort??'none';
  if(!['none','sum','average','min','max'].includes(aggregate)||!['none','asc','desc'].includes(sort))throw new Error('无效的数据处理方式');
  if(aggregate!=='none'&&type==='scatter')throw new Error('散点图不支持分类聚合');
  if(filter&&(!Number.isInteger(filter.column)||!table.columns[filter.column]||!['contains','equals'].includes(filter.mode)||typeof filter.query!=='string'))throw new Error('筛选条件无效');
  let points=table.rows.flatMap((row,i)=>{
    if(filter){const v=row[filter.column];if(filter.mode==='equals'?v!==filter.query:!v.includes(filter.query))return [];}
    const label=row[category];
    if(!label?.trim())throw new ChartCellError(table,i,category,'不能为空');
    const x=type==='scatter'?chartNumber(table,i,category):undefined;
    const values=columns.map(c=>chartNumber(table,i,c));
    if(aggregate==='none'&&['pie','donut'].includes(type)&&values[0]<0)throw new ChartCellError(table,i,columns[0],'不能为负数');
    return [{label,values,x}];
  });
  if(!points.length)throw new Error('筛选后没有数据');
  if(aggregate!=='none'){
    const groups=new Map();
    for(const point of points){if(!groups.has(point.label))groups.set(point.label,[]);groups.get(point.label).push(point.values);}
    points=[...groups].map(([label,rows])=>({label,values:columns.map((_,i)=>{
      const values=rows.map(row=>row[i]);const total=values.reduce((a,b)=>a+b,0);
      const result=aggregate==='sum'?total:aggregate==='average'?total/values.length:aggregate==='min'?Math.min(...values):Math.max(...values);
      if(!Number.isFinite(result))throw new Error('聚合结果超出数值范围');return result;
    })}));
  }
  if(sort!=='none')points.sort((a,b)=>sort==='asc'?a.values[0]-b.values[0]:b.values[0]-a.values[0]);
  const names=points.map(p=>p.label);
  const values=columns.map((_,i)=>points.map(p=>p.values[i]));
  const root={title:{text:title||table.columns[columns[0]]},tooltip:{},legend:{show:settings.legend??columns.length>1}};
  if(settings.colors?.length){if(!Array.isArray(settings.colors)||settings.colors.length>12||settings.colors.some(v=>!/^#[0-9a-f]{6}$/i.test(v)))throw new Error('颜色需为 #RRGGBB，最多 12 项');root.color=settings.colors;}
  if(type==='pie'||type==='donut'){
    if(values[0].some(v=>v<0)||!values[0].some(v=>v>0))throw new Error('饼图需要非负数值，且至少一项大于零');
    root.series=[{type:'pie',radius:type==='donut'?['42%','70%']:'70%',data:names.map((name,i)=>({name,value:values[0][i]}))}];
  }else if(type==='scatter'){
    root.xAxis={type:'value',name:table.columns[category]};root.yAxis={type:'value',name:columns.length===1?table.columns[columns[0]]:''};
    root.series=columns.map((col,i)=>({type:'scatter',name:table.columns[col],data:points.map((p,j)=>[p.x,values[i][j]])}));
  }else{
    root.xAxis={type:'category',data:names};root.yAxis={type:'value'};
    if(columns.length===1)root.yAxis.name=table.columns[columns[0]];
    root.series=columns.map((col,i)=>{const seriesType=type==='area'?'line':type==='combo'?(i===0?'bar':'line'):type;return {type:seriesType,name:table.columns[col],data:values[i],...(type==='bar'&&settings.stack?{stack:'total'}:{}),...(seriesType==='line'&&settings.smooth?{smooth:true}:{}),...(type==='area'?{areaStyle:{opacity:.23}}:{})};});
  }
  return block('echarts',root);
}
export function createDashboard(table,title) {
  if(table.columns.length<2||table.columns.length>4||table.rows.length>24)throw new Error('指标卡需要 1–24 行，2–4 列（名称、数值、单位、进度）');
  const metrics=table.rows.map((row,i)=>{
    if(!row[0].trim()||!row[1].trim())throw new Error('第 '+(i+2)+' 行指标名称和数值不能为空');
    const metric={label:row[0],value:row[1]};
    if(row[2])metric.unit=row[2];
    if(row[3]?.trim()){
      const progress=numeric(row[3],'进度');
      if(progress<0||progress>100)throw new Error('进度须为 0–100');
      metric.progress=progress;
    }
    return metric;
  });
  return block('dashboard',{title:title||'关键指标',metrics});
}
export function createCalculator(settings) {
  const {title,inputs,op,label,unit,decimals}=settings;
  if(!Array.isArray(inputs)||inputs.length!==2||!['+','-','*','/','min','max'].includes(op))throw new Error('需要两个输入与一个受支持的运算');
  const mapped=inputs.map((input,i)=>{
    if(!input.label.trim())throw new Error('输入名称不能为空');
    const r={id:i===0?'a':'b',label:input.label,unit:input.unit,min:numeric(input.min,'最小值'),max:numeric(input.max,'最大值'),value:numeric(input.value,'初始值'),step:numeric(input.step,'步长')};
    if(r.min>=r.max||r.value<r.min||r.value>r.max||r.step<=0||r.step>r.max-r.min)throw new Error('输入范围、初始值或步长不合理');
    return r;
  });
  if(op==='/'&&mapped[1].min<=0&&mapped[1].max>=0)throw new Error('除数范围不能包含零');
  if(!label.trim())throw new Error('输出名称不能为空');
  return block('qingyue-ui',{title:title||'交互计算器',inputs:mapped,outputs:[{label,unit,decimals:numeric(decimals,'小数位数'),expr:{op,args:[{var:'a'},{var:'b'}]}}]});
}

// Only explicitly closed, top-level rich fences are editable. Nested list/quote
// blocks are intentionally left untouched: rewriting them may change structure.
export function editableRichBlocks(source,tokens) {
  const lines=source.split(/\r\n|\n|\r/), kinds=new Set(['echarts','graph','dashboard','qingyue-ui']);
  const list=[];
  for(const t of tokens){
    const kind=t.info?.trim();
    if(t.type!=='fence'||t.level!==0||!t.map||!kinds.has(kind))continue;
    const [start,end]=t.map;
    if(start<0||end>lines.length||end-start<3)continue;
    const open=lines[start].match(/^ {0,3}(\x60{3,}|~{3,})(.*)$/), close=lines[end-1].match(/^ {0,3}(\x60{3,}|~{3,})[ \t]*$/);
    if(!open||!close||open[1][0]!==close[1][0]||close[1].length<open[1].length)continue;
    const content=t.content.trimEnd();
    let label=kind;
    try{const d=JSON.parse(content);const title=typeof d.title==='string'?d.title:d.title?.text;if(typeof title==='string'&&title.trim())label=title.slice(0,100);}catch{}
    list.push({kind,source:content,label,startLine:start+1,endLine:end,original:lines.slice(start,end).join('\n')});
  }
  return list;
}
export function createExistingBlock(kind,source,edits={}) {
  if(!['echarts','graph','dashboard','qingyue-ui'].includes(kind))throw new Error('暂不支持编辑此组件类型');
  if(new TextEncoder().encode(source).length>512*1024)throw new Error('组件配置超过 512 KiB');
  const data=parseRichJson(source);
  const chart=kind==='echarts'||kind==='graph'&&!Array.isArray(data.nodes);
  if(edits.title!==undefined){
    if(chart){
      if(data.title!==undefined&&(Array.isArray(data.title)||typeof data.title!=='object'||data.title===null))throw new Error('复杂标题请使用配置编辑，避免丢失结构');
      data.title={...data.title,text:edits.title};
    }else data.title=edits.title;
  }
  if(edits.colors!==undefined){
    if(!chart)throw new Error('此组件不支持图表配色');
    if(!Array.isArray(edits.colors)||edits.colors.length>12||edits.colors.some(v=>!/^#[0-9a-f]{6}$/i.test(v)))throw new Error('颜色需为 #RRGGBB，最多 12 项');
    if(edits.colors.length)data.color=edits.colors;else delete data.color;
  }
  if(edits.legend!==undefined){
    if(!chart||Array.isArray(data.legend)||data.legend!==undefined&&(typeof data.legend!=='object'||data.legend===null))throw new Error('复杂图例请使用配置编辑');
    data.legend={...data.legend,show:edits.legend};
  }
  if(kind==='dashboard'&&(!Array.isArray(data.metrics)||!data.metrics.length||data.metrics.length>24||data.metrics.some(m=>!m||typeof m.label!=='string'||!['string','number'].includes(typeof m.value))))throw new Error('指标卡配置无效');
  const result=block(kind,data);
  if(kind==='graph')chartOption(result.source,'graph');
  return result;
}
// A lossless table editor for the common category + numeric series schema.
// Do not flatten complex ECharts data, datasets, multiple axes or per-point styles.
export function simpleChartTable(source) {
  const d=parseRichJson(source), series=Array.isArray(d.series)?d.series:[d.series];
  if(d.dataset||!d.xAxis||Array.isArray(d.xAxis)||d.xAxis.type!=='category'||!Array.isArray(d.xAxis.data)||Array.isArray(d.yAxis)||!series.length||series.length>8)return null;
  const categories=d.xAxis.data;
  if(!categories.length||categories.length>1000||categories.some(v=>typeof v!=='string'&&typeof v!=='number'))return null;
  if(series.some(s=>!s||!['bar','line'].includes(s.type)||!Array.isArray(s.data)||s.data.length!==categories.length||s.data.some(v=>typeof v!=='number'||!Number.isFinite(v))))return null;
  const columns=[typeof d.xAxis.name==='string'&&d.xAxis.name.trim()?d.xAxis.name:'分类',...series.map((s,i)=>typeof s.name==='string'&&s.name.trim()?s.name:'系列 '+(i+1))];
  if(new Set(columns).size!==columns.length)return null;
  try{return tableFromRows([columns,...categories.map((v,i)=>[v,...series.map(s=>s.data[i])])]);}catch{return null;}
}
export function replaceSimpleChartData(source,table){
  const old=simpleChartTable(source);
  if(!old||table.columns.length!==old.columns.length||table.columns.some((v,i)=>v!==old.columns[i]))throw new Error('仅可修改此图表的数据行；请保留原列名与顺序');
  const d=parseRichJson(source),series=Array.isArray(d.series)?d.series:[d.series];
  d.xAxis={...d.xAxis,data:table.rows.map((row,i)=>{if(!row[0].trim())throw new Error('第 '+(i+2)+' 行分类为空');return row[0];})};
  const next=series.map((s,i)=>({...s,data:table.rows.map((row,j)=>numeric(row[i+1],'第 '+(j+2)+' 行 '+table.columns[i+1]))}));
  d.series=Array.isArray(d.series)?next:next[0];
  return block('echarts',d);
}

// Compile a small, bounded arithmetic grammar into the shared declarative AST.
// Never evaluate input with eval, Function, a script engine or property access.
export function compileFormula(raw,variables){
  if(typeof raw!=='string'||raw.length>256||!raw.trim())throw Error('公式需为 1–256 字符');
  const tokens=[];let offset=0;
  while(offset<raw.length){
    const rest=raw.slice(offset);
    const whitespace=rest.match(/^\s+/);if(whitespace){offset+=whitespace[0].length;continue;}
    const match=rest.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|^[a-z][a-z0-9_]*|^[()+*/,\-]/i);
    if(!match)throw Error('不支持的公式字符：'+rest[0]);
    tokens.push(match[0]);offset+=match[0].length;if(tokens.length>128)throw Error('公式过长');
  }
  let at=0;
  function take(expected){if(tokens[at]!==expected)throw Error('公式缺少 '+expected);at++;}
  function primary(depth){
    if(depth>12)throw Error('公式嵌套过深');
    const t=tokens[at++];
    if(t===undefined)throw Error('公式不完整');
    if(t==='('){const expr=sum(depth+1);take(')');return expr;}
    if(t==='+'||t==='-'){const expr=primary(depth+1);return t==='+'?expr:{op:'-',args:[0,expr]};}
    if(/^(?:\d|\.)/.test(t)){const n=Number(t);if(!Number.isFinite(n))throw Error('无效数值');return n;}
    if((t==='min'||t==='max')&&tokens[at]==='('){at++;const a=sum(depth+1);take(',');const b=sum(depth+1);take(')');return {op:t,args:[a,b]};}
    if(variables.includes(t))return {var:t};
    throw Error('未知参数或函数：'+t);
  }
  function product(depth){let a=primary(depth);while(tokens[at]==='*'||tokens[at]==='/'){const op=tokens[at++];a={op,args:[a,primary(depth)]};}return a;}
  function sum(depth){let a=product(depth);while(tokens[at]==='+'||tokens[at]==='-'){const op=tokens[at++];a={op,args:[a,product(depth)]};}return a;}
  const result=sum(0);if(at!==tokens.length)throw Error('公式存在多余内容');
  function check(node,depth=0){if(depth>12)throw Error('公式运算层级超过 12');if(node?.args)node.args.forEach(v=>check(v,depth+1));}
  check(result);return result;
}
export function createAdvancedCalculator(settings){
  const {title,inputs,outputs}=settings;
  if(!Array.isArray(inputs)||!Array.isArray(outputs)||inputs.length<1||inputs.length>12||outputs.length<1||outputs.length>12)throw Error('支持 1–12 个输入和 1–12 个结果');
  const ids=new Set();
  const mapped=inputs.map(input=>{
    const id=input.id.trim();
    if(!/^[a-z][a-z0-9_]{0,31}$/i.test(id)||ids.has(id)||!input.label.trim())throw Error('参数名必须唯一且由字母、数字、下划线组成，显示名称不能为空');
    ids.add(id);const r={id,label:input.label,unit:input.unit,min:numeric(input.min,'最小值'),max:numeric(input.max,'最大值'),value:numeric(input.value,'初始值'),step:numeric(input.step,'步长')};
    if(r.min>=r.max||r.value<r.min||r.value>r.max||r.step<=0||r.step>r.max-r.min)throw Error('参数 '+id+' 的范围、初始值或步长不合理');return r;
  });
  return block('qingyue-ui',{title:title||'交互计算器',inputs:mapped,outputs:outputs.map(output=>{
    if(!output.label.trim())throw Error('结果名称不能为空');
    return {label:output.label,unit:output.unit,decimals:numeric(output.decimals,'小数位数'),expr:compileFormula(output.formula,[...ids])};
  })});
}
export function mindMapSnapshot(data){
  const root=data?.root||data;
  const nodes=[],links=[],seen=new Set(),order=[],families=[];
  let leaf=0;
  function visit(node,parent,depth,family){
    if(!node||typeof node!=='object'||depth>50||seen.has(node)||nodes.length>=500)throw Error('导图结构无效或超过 500 节点 / 50 层');
    seen.add(node);const id='n'+(nodes.length+1);
    const name=typeof node.data?.text==='string'?node.data.text.trim():'';
    const label={id,name:name||'未命名节点',symbolSize:depth===0?42:24};
    nodes.push(label);
    if(parent)links.push({source:parent,target:id});
    if(node.children!==undefined&&!Array.isArray(node.children))throw Error('导图子节点格式无效');
    const entry={node:label,depth,family,slot:0,index:order.length,parent};
    order.push(entry);
    if(family>=0)families[family].push(entry);
    const positions=(node.children||[]).map((child,i)=>{if(!depth)families[i]=[];return visit(child,id,depth+1,depth?family:i);});
    entry.slot=positions.length?(positions[0]+positions.at(-1))/2:leaf++;
    return entry.slot;
  }
  visit(root,null,0,-1);
  const choice=MINDMAP_LAYOUTS.find(([id])=>id===(data?.layout||root?.layout)),layout=choice?.[0];
  // Keep legacy snapshots byte-for-byte stable for old documents.
  if(!layout||layout==='mindMap'){
    const result=block('graph',{title:'思维导图 · 结构快照',nodes,links});
    chartOption(result.source,'graph');return result;
  }
  const views=[],points=[],edges=[...links],useJunctions=nodes.length+families.length<=500;
  for(const entry of order){
    const {node,depth,slot,index}=entry;
    let x=depth*170,y=slot*68,position='right';
    if(layout==='logicalStructureLeft'){x=-x;position='left';}
    if(layout==='organizationStructure'){x=slot*156;y=depth*95;position='bottom';}
    if(layout==='catalogOrganization'){x=depth*90;y=index*55;}
    views.push({...node,x,y,label:{position}});
  }
  if(['fishbone','timeline','verticalTimeline'].includes(layout)&&families.length){
    let offset=0,previous='n1';
    views[0]={...views[0],x:0,y:0,label:{position:'bottom'}};
    if(useJunctions)edges.length=0;
    for(const [familyIndex,group] of families.entries()){
      const sign=familyIndex%2===0?-1:1;
      const junction='j'+familyIndex;
      const axis=offset+105;offset+=Math.max(250,group.length*128);
      if(useJunctions){
        const x=layout==='verticalTimeline'?0:axis,y=layout==='verticalTimeline'?axis:0;
        points.push({id:junction,x,y,symbolSize:1,itemStyle:{opacity:0},label:{show:false},tooltip:{show:false}});
        edges.push({source:previous,target:junction});
        previous=junction;
      }
      for(const [inFamily,entry] of group.entries()){
        const v=views[entry.index],d=entry.depth;
        if(layout==='fishbone'){v.x=axis+75+(inFamily*105);v.y=sign*(80+d*58);}
        else if(layout==='timeline'){v.x=axis+inFamily*115;v.y=sign*d*92;}
        else{v.x=sign*d*125;v.y=axis+inFamily*90;}
        v.label={position:layout==='verticalTimeline'?(sign<0?'left':'right'):(sign<0?'top':'bottom')};
        if(useJunctions)edges.push({source:d===1?junction:entry.parent,target:v.id});
      }
    }
  }
  const result=block('graph',{title:{text:'思维导图 · 结构快照',subtext:choice[1]},tooltip:{},series:[{
    type:'graph',layout:'none',left:70,right:70,top:85,bottom:62,roam:true,label:{show:true,width:104,overflow:'truncate'},
    lineStyle:{color:'#6487a7',width:1.6,opacity:.85},
    data:[...views,...points],links:edges,
  }]});
  chartOption(result.source,'graph');return result;
}
