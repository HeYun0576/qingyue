// Numeric data is different from appearance. Model-supplied values must be
// present as literals in the user's current request, not in previous chart data.
const excluded=/(?:#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})(?![0-9a-f])|\b(?:rgba?|hsla?)\([^)]*\)|\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b)/giu;
const numeric=/(?<![\da-z_.#])[-+]?(?:\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?|\.\d+)(?:e[-+]?\d+)?(?![\da-z_.])/giu;
const numbers=value=>Array.from(String(value??'').normalize('NFKC').replace(excluded,' ').matchAll(numeric),m=>Number(m[0].replaceAll(',',''))).filter(Number.isFinite);
const requestedChange=/(?:改|调|更新|设置|设为|设成|替换|更正|录入|填|补录|换成|\b(?:set|update|change|replace|correct|enter)\b)/iu;
const appearance=/(?:颜色|配色|色板|字体|字号|布局|对齐|边距|标题|图例|透明度|线宽|宽度|高度|\b(?:colors?|fonts?|layout|styling)\b)/iu;
const dataWords=/(?:数据|数值|原值|数字|指标值|金额|权重|进度|完成量|数量|成绩|评分|销量|点位|坐标|\b(?:data|values?|weight|numbers?|score)\b)/iu;
const keepData=/(?:不要|别|无需|禁止|不能|只改外观|只调配色).{0,7}(?:改|改变|调整|更新|替换|动).{0,6}(?:数据|数值|原值|数字|指标值|金额|权重|进度)|(?:数据|数值|原值|数字|指标值|金额|权重|进度).{0,5}(?:不变|别改|不要改|原样|保留)|(?:保持|保留).{0,8}(?:原始数据|原数据|原数值|数据不变|数值不变|原值不变)|\b(?:keep|preserve)\b.{0,28}\b(?:data|values|numbers)\b|\b(?:do not|don['’]t)\b.{0,18}\b(?:change|edit)\b.{0,20}\b(?:data|values|numbers)\b/iu;
const correction=/(?:正确(?:数)?值(?:应)?[为是]|实际(?:数)?值[为是]|应该是|应当是|应为)/u;
const keepOthers=/(?:其余|其他|其它|剩余|另一组|其他各组)(?:的)?(?:分类|系列|月份|时段|格子|单元格|项|组|列|行|数据点|数值|数字|数据|值){0,3}(?:都|请|仍|仍然)?(?:保持不变|保持原样|维持原样|不变|原样保留|照旧|别改(?:动)?|不要改(?:动)?)/gu;
const targetMarker=/(?:调整(?:成|到|为|至)?|修改(?:成|到|为|至)?|改(?:成|到|为|至)?|调(?:成|到|为|至)?|更新(?:成|为|至)?|设置为|设(?:成|到|为|至)|更正为|正确(?:数)?值(?:应)?[为是]|实际(?:数)?值[为是]|应该是|应当是|应为|换成|替换为|录入|写入|填入|补录|\b(?:to|as|enter)\b)/giu;
const atStart=new RegExp('^'+numeric.source,'iu');
const negatedAction=/(?:不要|不能|不准|不允许|不用|不必|无需|禁止|别|勿|不)\s*(?:再\s*)?$/u;
function intendedNumbers(prompt){
 const clean=String(prompt??'').normalize('NFKC').replace(excluded,' ').replace(numeric,token=>token.replaceAll(',',''));
 const result=new Set();
 // Keep short numeric lists intact, while separating new instructions and
 // appearance commands. This prevents an index, old value, or font size
 // from authorizing a new data value merely because it appears in the prompt.
 const clauses=clean.split(/[;。!?\n]|,(?=\s*[^+\d(.\s-])/u);
 for(const clause of clauses){
  let prior=0;
  for(const match of clause.matchAll(targetMarker)){
   const scope=clause.slice(prior,match.index);
   prior=match.index+match[0].length;
   if(negatedAction.test(scope)||appearance.test(scope)&&!dataWords.test(scope))continue;
   let tail=clause.slice(prior).replace(/^\s*(?:(?:新数值|新值|数值|the value)\s*)?[:=]?\s*[[(]?\s*/iu,'');
   while(tail){
    const head=atStart.exec(tail);if(!head)break;
    const value=Number(head[0]);if(Number.isFinite(value))result.add(value);
    const delimiter=/^\s*(?:[,、/]|和|与|及|\band\b)\s*/iu.exec(tail.slice(head[0].length));
    if(!delimiter)break;
    tail=tail.slice(head[0].length+delimiter[0].length);
   }
  }
 }
 // Also accept the natural "{number}填入" form, but not a bare month or
 // position in a request such as "把11月的柱调高".
 const leading=/(?:把|将|按照?|\bput\b)\s*(?:新值[:：]?\s*)?([-+]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[-+]?\d+)?)\s*(?:(?:这个)?新?(?:数值|值)\s*)?(?:填(?:进|入|到)|写入|录入|\binto\b)/giu;
 for(const entry of clean.matchAll(leading)){
  if(negatedAction.test(clean.slice(Math.max(0,entry.index-12),entry.index)))continue;
  const n=Number(entry[1]);if(Number.isFinite(n))result.add(n);
 }
 return result;
}
export function assertAiDataValueIntent(kind,key,type,oldValue,newValue,prompt){
 if(!['echarts','graph','dashboard'].includes(kind)||!(/^(?:value(?:-\d+)?|progress)$/u.test(key)))return;
 const dataNumber=type==='number';
 if(!dataNumber&&kind!=='dashboard')return;
 const prev=dataNumber?[Number(oldValue)]:numbers(oldValue);
 const next=dataNumber?[Number(newValue)]:numbers(newValue);
 const changed=prev.length!==next.length||prev.some((x,i)=>x!==next[i]);
 if(!changed)return;
 const intent=String(prompt??'').replace(keepOthers,'');
 if(keepData.test(intent)||!requestedChange.test(intent)&&!(correction.test(intent)&&dataWords.test(intent))||appearance.test(intent)&&!dataWords.test(intent))throw Error('本轮没有明确要求修改原始数值，图表的数据未改。');
 const mentions=intendedNumbers(prompt);
 if(!next.length||next.some(num=>!mentions.has(num)))throw Error('拟写入的数值未在本轮指令中明确给出，图表的数据未改。');
}
