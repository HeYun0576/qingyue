const test=require('node:test');
const assert=require('node:assert/strict');
const load=()=>import('../src/studio/studio-spec.mjs');
const validators=()=>import('../src/renderer/rich-spec.mjs');

test('CSV/TSV preserves quoted fields, escaped quotes, BOM and CRLF',async()=>{
  const {parseTable}=await load();
  assert.deepEqual(parseTable('\uFEFF月份,值,备注\r\n"一月,上旬",12,"a""b\r\nc"\r\n'),{columns:['月份','值','备注'],rows:[['一月,上旬','12','a"b\r\nc']]});
  assert.deepEqual(parseTable('月\t值\n一月\t8').rows,[['一月','8']]);
});
test('bad quotes, duplicate headers, missing data and nested JSON rejected',async()=>{
  const {parseTable}=await load();
  for(const s of ['a,b\n"bad,4','a,a\n1,2','a,b','a,b\n1,2,3','[{"a":{"nested":true},"b":2}]'])assert.throws(()=>parseTable(s));
});
test('flat JSON and Excel-like rows normalized with explicit headers',async()=>{
  const {parseTable,tableFromRows}=await load();
  assert.deepEqual(parseTable('[{"月":"一月","值":12},{"月":"二月","值":14}]').rows,[['一月','12'],['二月','14']]);
  assert.deepEqual(tableFromRows([['a','b',''],['x',0,'']]).rows,[['x','0']]);
});
test('all five chart choices pass the shared renderer validator',async()=>{
  const {parseTable,createChart}=await load(), {chartOption}=await validators();
  const table=parseTable('x,y\n1,2\n2,3');
  for(const type of ['bar','line','pie','donut','scatter']){
    const block=createChart(table,{type,title:'测试',category:0,value:1});
    const spec=chartOption(block.source);
    assert.equal(block.kind,'echarts');assert.ok(block.markdown.startsWith('~~~'.replaceAll('~',String.fromCharCode(96))+'echarts\n'));
    assert.equal(spec.series[0].type,type==='donut'?'pie':type);
  }
});
test('rejects nonnumeric, empty and invalid pie values',async()=>{
  const {parseTable,createChart}=await load();
  for(const data of ['a,b\nx,no','a,b\nx,','a,b\nx,-1','a,b\nx,0'])assert.throws(()=>createChart(parseTable(data),{type:'pie',title:'',category:0,value:1}));
});
test('dashboard data and calculator use the shared rich format',async()=>{
  const {parseTable,createDashboard,createCalculator}=await load();
  const {parseRichJson,calculatorSpec,evaluateExpression}=await validators();
  const dashboard=createDashboard(parseTable('名称,数值,单位,进度\n在线设备,132,台,68'),'状态');
  assert.equal(parseRichJson(dashboard.source).metrics[0].progress,68);
  assert.throws(()=>createDashboard(parseTable('a,b,c,d\na,2,%,101'),''));
  const input={label:'A',unit:'',min:'1',max:'20',value:'5',step:'1'};
  const block=createCalculator({title:'',inputs:[input,input],op:'*',label:'结果',unit:'',decimals:'2'});
  const spec=calculatorSpec(block.source);assert.equal(evaluateExpression(spec.outputs[0].expr,{a:5,b:6}),30);
  assert.throws(()=>createCalculator({title:'',inputs:[input,{...input,min:'0'}],op:'/',label:'结果',unit:'',decimals:'2'}));
});
test('data and configuration limits are enforced',async()=>{
  const {parseTable,createChart}=await load();
  assert.throws(()=>parseTable('a,b\n'+Array.from({length:1001},(_,i)=>i+',1').join('\n')));
  assert.throws(()=>createChart(parseTable('a,b\nx,1'),{type:'line',title:'javascript:bad',category:0,value:1}));
});
