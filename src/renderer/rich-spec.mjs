// Declarative input only. No JS evaluation, callbacks, external images or URL actions.
const rootKeys = new Set(['title','legend','tooltip','grid','xAxis','yAxis','radiusAxis','angleAxis','polar','radar','calendar','dataset','visualMap','dataZoom','series','color','animation','textStyle','backgroundColor','axisPointer','aria','parallel','parallelAxis','singleAxis']);
const seriesTypes = new Set(['bar','line','pie','scatter','effectScatter','radar','heatmap','boxplot','candlestick','sankey','funnel','gauge','treemap','tree','graph','sunburst','pictorialBar','lines','parallel','themeRiver']);
const blocked = new Set(['__proto__','prototype','constructor','link','url','href','image','renderItem','formatter','itemFormatter','valueFormatter','extraCssText','transform','graphic','toolbox','map','geo','media','baseOption']);
export function parseRichJson(source) {
  if (source.length > 512 * 1024 || new TextEncoder().encode(source).length > 512 * 1024) throw new Error('图表配置超过 512 KiB');
  const data = JSON.parse(source);
  let count = 0;
  function walk(value, depth) {
    if (++count > 100000 || depth > 24) throw new Error('图表数据过大或层级过深');
    if (value === null || typeof value === 'boolean') return;
    if (typeof value === 'number') { if (!Number.isFinite(value)) throw new Error('数值必须有限'); return; }
    if (typeof value === 'string') {
      if (value.length > 16384 || /^\s*(?:image:\/\/|javascript:|file:|data:|qingyue-file:)/i.test(value) || /url\s*\(/i.test(value)) throw new Error('不允许外部资源、执行链接或超长字符串');
      return;
    }
    if (Array.isArray(value)) { if (value.length > 25000) throw new Error('单个数据数组过大'); value.forEach(v => walk(v, depth + 1)); return; }
    if (typeof value !== 'object') throw new Error('不支持的数据类型');
    for (const [key, item] of Object.entries(value)) {
      if (blocked.has(key)) throw new Error('不允许的配置字段: ' + key);
      walk(item, depth + 1);
    }
  }
  walk(data, 0);
  if (!data || Array.isArray(data) || typeof data !== 'object') throw new Error('配置必须是 JSON 对象');
  return data;
}
export function chartOption(source, kind = 'echarts') {
  let data = parseRichJson(source);
  if (kind === 'graph' && Array.isArray(data.nodes) && Array.isArray(data.links)) {
    const nodes = data.nodes.map(n => {
      if (!n || typeof n !== 'object' || typeof n.id !== 'string') throw new Error('拓扑节点必须包含 id');
      return {id: n.id, name: typeof n.name === 'string' ? n.name : n.id, value: n.value, category: n.category, ...(typeof n.symbol==='string'&&['circle','roundRect','diamond','triangle'].includes(n.symbol)?{symbol:n.symbol}:{}), ...(typeof n.itemStyle?.color==='string'&&/^#[a-f\d]{6}$/i.test(n.itemStyle.color)?{itemStyle:{color:n.itemStyle.color}}:{}), symbolSize: typeof n.symbolSize === 'number' ? Math.min(80, Math.max(8, n.symbolSize)) : 28, x: n.x, y: n.y};
    });
    const ids = new Set(nodes.map(n => n.id));
    if (ids.size !== nodes.length || nodes.length > 500 || data.links.length > 2000) throw new Error('拓扑节点重复或数量超过限制');
    const links = data.links.map(l => {
      if (!l || !ids.has(l.source) || !ids.has(l.target)) throw new Error('拓扑链路端点不存在');
      return {source:l.source, target:l.target, value:l.value};
    });
    data = {...(Array.isArray(data.color)&&data.color.every(c=>typeof c==='string'&&/^#[a-f\d]{6}$/i.test(c))?{color:data.color}:{}),title: {text: typeof data.title === 'string' ? data.title : '关系拓扑'}, tooltip: {}, series: [{type:'graph',layout: data.layout === 'circular' ? 'circular' : 'force',roam:true,draggable:true,left:48,right:48,top:62,bottom:42,label:{show:true,position:'bottom',distance:6,width:90,overflow:'truncate'},force:{repulsion:180,edgeLength:[60,160]},data:nodes,links}]};
  }
  for (const k of Object.keys(data)) if (!rootKeys.has(k)) throw new Error('不支持的图表配置字段: ' + k);
  const series = Array.isArray(data.series) ? data.series : data.series ? [data.series] : [];
  if (!series.length || series.length > 32) throw new Error('图表须包含 1–32 个 series');
  for (const s of series) {
    if (!s || typeof s !== 'object' || !seriesTypes.has(s.type)) throw new Error('不支持的图表类型: ' + String(s?.type));
    if (s.type === 'graph' && Array.isArray(s.data) && s.data.length > 500) throw new Error('拓扑节点超过 500');
    if (s.type === 'graph' && Array.isArray(s.links) && s.links.length > 2000) throw new Error('拓扑链路超过 2000');
  }
  const tooltips = data.tooltip || {};
  if (Array.isArray(tooltips) || typeof tooltips !== 'object') throw new Error('tooltip 必须为对象');
  return {...data, tooltip:{...tooltips,renderMode:'richText',confine:true}, animation:false, backgroundColor:'transparent'};
}
const number = v => typeof v === 'number' && Number.isFinite(v);
export function calculatorSpec(source) {
  const data = parseRichJson(source);
  if (!Array.isArray(data.inputs) || !Array.isArray(data.outputs) || data.inputs.length > 12 || data.outputs.length > 12 || !data.outputs.length) throw new Error('计算器最多 12 个输入及 12 个输出');
  const ids = new Set();
  for (const input of data.inputs) {
    if (!input || typeof input.id !== 'string' || !/^[a-z][a-z0-9_]{0,31}$/i.test(input.id) || ids.has(input.id) || !number(input.min) || !number(input.max) || !number(input.value) || input.min >= input.max || input.value < input.min || input.value > input.max || input.step !== undefined && (!number(input.step) || input.step <= 0)) throw new Error('计算器输入参数无效');
    const step=input.step??1;
    if(step<=0||step>input.max-input.min)throw new Error('计算器步长须大于 0 且不超过区间');
    const position=(input.value-input.min)/step;
    if(!Number.isFinite(position)||Math.abs(position)>1e12||Math.abs(position-Math.round(position))>1e-8)
      throw new Error('计算器默认值须和最小值、步长对齐');
    ids.add(input.id);
  }
  for (const output of data.outputs) {
    if (!output || typeof output.label !== 'string') throw new Error('计算器输出缺少 label');
    evaluateExpression(output.expr, Object.fromEntries(data.inputs.map(i => [i.id, i.value])));
    if (output.decimals !== undefined && (!Number.isInteger(output.decimals) || output.decimals < 0 || output.decimals > 6)) throw new Error('小数位数须为 0–6');
  }
  return data;
}
export function evaluateExpression(expr, values, depth = 0) {
  if (depth > 12) throw new Error('表达式过深');
  if (number(expr)) return expr;
  if (!expr || typeof expr !== 'object' || Array.isArray(expr)) throw new Error('表达式必须为数值、变量或运算节点');
  if (typeof expr.var === 'string' && Object.hasOwn(values, expr.var) && number(values[expr.var])) return values[expr.var];
  if (!Array.isArray(expr.args) || expr.args.length !== 2) throw new Error('运算节点必须有两个参数');
  const a = evaluateExpression(expr.args[0], values, depth + 1), b = evaluateExpression(expr.args[1], values, depth + 1);
  let result;
  switch(expr.op) {
    case '+': result=a+b; break; case '-': result=a-b; break; case '*': result=a*b; break;
    case '/': result=b===0 ? NaN : a/b; break; case 'min': result=Math.min(a,b); break; case 'max': result=Math.max(a,b); break;
    default: throw new Error('不支持的运算');
  }
  if (!number(result)) throw new Error('计算结果无效');
  return result;
}
