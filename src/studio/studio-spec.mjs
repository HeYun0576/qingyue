import { chartOption, parseRichJson, calculatorSpec } from '../renderer/rich-spec.mjs';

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
export function tableFromRows(input) {
  if (!Array.isArray(input) || input.length > MAX_ROWS + 1) throw new Error('最多支持 1000 条数据记录');
  const rows = input.map(row => {
    if (!Array.isArray(row) || row.length > MAX_COLUMNS) throw new Error('最多支持 50 列');
    return row.map(cell);
  }).filter(row => row.some(v => v.trim() !== ''));
  if (rows.length < 2) throw new Error('至少需要表头和一条数据');
  const header = rows.shift();
  // Ignore only trailing columns empty across every row (common in spreadsheets).
  while (header.length && !header.at(-1).trim() && rows.every(row => !(row[header.length-1] || '').trim())) header.pop();
  const columns = header.map(v => v.trim());
  if (!columns.length || columns.some(v => !v) || new Set(columns).size !== columns.length) throw new Error('表头必须非空且不重复');
  const records = rows.map((row,i) => {
    if (row.slice(columns.length).some(v=>v.trim())) throw new Error('第 '+(i+2)+' 行包含无表头的数据列');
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
export function parseTable(raw, format='auto') {
  checkSize(raw);
  const text=raw.replace(/^\uFEFF/,'');
  if(format==='auto') format=text.trimStart().startsWith('[')?'json':text.split(/\r?\n/,1)[0].includes('\t')?'tsv':'csv';
  if(format==='csv'||format==='tsv')return delimited(text,format==='csv'?',':'\t');
  if(format!=='json')throw new Error('不支持的数据格式');
  const data=JSON.parse(text);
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
  if(!['bar','line','pie','donut','scatter'].includes(type))throw new Error('图表类型不受支持');
  if(!Number.isInteger(category)||!Number.isInteger(value)||category===value||!table.columns[category]||!table.columns[value])throw new Error('请选择两个不同的数据列');
  const names=table.rows.map((row,i)=>{
    const label=row[category];
    if(!label?.trim())throw new Error('第 '+(i+2)+' 行分类不能为空');
    return label;
  });
  const values=table.rows.map((row,i)=>numeric(row[value],'第 '+(i+2)+' 行数值'));
  const root={title:{text:title||table.columns[value]},tooltip:{},legend:{show:false}};
  if(type==='pie'||type==='donut'){
    if(values.some(v=>v<0)||!values.some(v=>v>0))throw new Error('饼图需要非负数值，且至少一项大于零');
    root.series=[{type:'pie',radius:type==='donut'?['42%','70%']:'70%',data:names.map((name,i)=>({name,value:values[i]}))}];
  }else if(type==='scatter'){
    root.xAxis={type:'value',name:table.columns[category]};root.yAxis={type:'value',name:table.columns[value]};
    root.series=[{type:'scatter',name:table.columns[value],data:names.map((name,i)=>[numeric(name,'第 '+(i+2)+' 行 X 值'),values[i]])}];
  }else{
    root.xAxis={type:'category',data:names};root.yAxis={type:'value',name:table.columns[value]};
    root.series=[{type,name:table.columns[value],data:values}];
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
