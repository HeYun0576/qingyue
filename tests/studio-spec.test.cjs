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

test('multi-series filter, group, order and styles preserve real values',async()=>{
  const {parseTable,createChart}=await load();
  const data=parseTable('城市,入,出,状态\nA,2,4,启用\nB,9,1,停用\nA,3,6,启用\nC,1,8,启用');
  const spec=JSON.parse(createChart(data,{type:'bar',title:'对比',category:0,value:1,values:[1,2],filter:{column:3,mode:'equals',query:'启用'},aggregate:'sum',sort:'desc',stack:true,legend:true,colors:['#3370ff','#0d9488']}).source);
  assert.deepEqual(spec.xAxis.data,['A','C']);assert.deepEqual(spec.series.map(s=>s.data),[[5,1],[10,8]]);assert.equal(spec.series[0].stack,'total');assert.equal(spec.legend.show,true);
  assert.throws(()=>createChart(data,{type:'pie',title:'',category:0,value:1,values:[1,2]}));
  assert.throws(()=>createChart(data,{type:'line',title:'',category:0,value:1,filter:{column:3,mode:'equals',query:'不存在'}}));
});
test('editable blocks exclude nested and unclosed fences and preserve exact source range',async()=>{
  const {editableRichBlocks}=await load();const MarkdownIt=require('markdown-it');const md=new MarkdownIt();
  const fence=String.fromCharCode(96).repeat(3);
  const source=['# A','',fence+'echarts','{"series":[{"type":"bar","data":[1]}]}',fence,'','> '+fence+'echarts','> {}','> '+fence,'',fence+'dashboard','{}'].join('\r\n');
  const blocks=editableRichBlocks(source,md.parse(source,{}));assert.equal(blocks.length,1);assert.equal(blocks[0].startLine,3);assert.equal(blocks[0].endLine,5);assert.equal(blocks[0].kind,'echarts');
});
test('existing property and table edits preserve advanced chart fields',async()=>{
  const {createExistingBlock,replaceSimpleChartData,simpleChartTable,parseTable}=await load();
  const source=JSON.stringify({title:{text:'old',left:'center'},xAxis:{type:'category',data:['a','b']},yAxis:{type:'value'},grid:{left:42},legend:{show:false,left:'right'},series:[{type:'line',name:'in',data:[2,4],smooth:true,lineStyle:{width:4}},{type:'bar',name:'out',data:[5,6]}]});
  const properties=createExistingBlock('echarts',source,{title:'new',legend:true,colors:['#112233']});
  const p=JSON.parse(properties.source);assert.equal(p.title.left,'center');assert.equal(p.legend.left,'right');assert.equal(p.grid.left,42);assert.equal(p.series[0].lineStyle.width,4);
  const table=simpleChartTable(properties.source);assert.deepEqual(table.columns,['分类','in','out']);
  const updated=JSON.parse(replaceSimpleChartData(properties.source,parseTable('分类,in,out\nc,9,11\nd,3,7')).source);
  assert.deepEqual(updated.xAxis.data,['c','d']);assert.deepEqual(updated.series.map(s=>s.data),[[9,3],[11,7]]);assert.equal(updated.series[0].smooth,true);
  assert.throws(()=>replaceSimpleChartData(source,parseTable('分类,out,in\nx,1,2')));
  assert.equal(simpleChartTable(JSON.stringify({xAxis:{type:'category',data:['a']},series:[{type:'bar',data:[{value:2}]}]})),null);
  assert.throws(()=>createExistingBlock('echarts','{"series":[{"type":"bar","data":[1]}],"formatter":"bad"}'));
});
test('Studio package configuration cannot inherit stable identity or update feed',()=>{
  const config=require('../build/studio-builder.cjs'),full=require('../package.json').build;
  assert.notEqual(config.appId,full.appId);assert.notEqual(config.executableName,full.executableName);assert.equal(config.extraMetadata.qingyueEdition,'studio');assert.equal(config.publish,null);assert.equal(config.directories.output,'release/studio');
});

test('safe multi-input formulas compile to existing calculator AST',async()=>{
  const {compileFormula,createAdvancedCalculator}=await load(),{calculatorSpec,evaluateExpression}=await validators();
  assert.equal(evaluateExpression(compileFormula('a*(1+b/100)+max(c,2)',['a','b','c']),{a:10,b:20,c:3}),15);
  assert.equal(evaluateExpression(compileFormula('-(a-2)+.5e1',['a']),{a:3}),4);
  for(const formula of ['a.constructor','a;alert(1)','Math.max(a,1)','a**2','unknown+1','a/','min(a,2,3)'])assert.throws(()=>compileFormula(formula,['a']));
  const input=id=>({id,label:id,unit:'',min:'1',max:'10',value:'2',step:'1'});
  const block=createAdvancedCalculator({title:'三参数',inputs:['a','b','c'].map(input),outputs:[{label:'sum',unit:'',decimals:'2',formula:'a+b+c'},{label:'mul',unit:'',decimals:'0',formula:'a*b*c'}]});
  const spec=calculatorSpec(block.source);assert.equal(spec.inputs.length,3);assert.equal(spec.outputs.length,2);assert.equal(evaluateExpression(spec.outputs[1].expr,{a:2,b:3,c:4}),24);
});
test('area and combo use only supported shared series types',async()=>{
  const {parseTable,createChart}=await load(),{chartOption}=await validators(),table=parseTable('x,a,b\nA,1,2\nB,3,4');
  assert.deepEqual(chartOption(createChart(table,{type:'combo',title:'',category:0,value:1,values:[1,2]}).source).series.map(s=>s.type),['bar','line']);
  assert.ok(chartOption(createChart(table,{type:'area',title:'',category:0,value:1}).source).series[0].areaStyle);
});
test('mindmap snapshot preserves tree relations using shared graph syntax',async()=>{
  const {mindMapSnapshot}=await load(),{chartOption}=await validators();
  const block=mindMapSnapshot({data:{text:'Root'},children:[{data:{text:'Child'},children:[]}]});
  assert.equal(block.kind,'graph');const chart=chartOption(block.source,'graph');assert.equal(chart.series[0].data.length,2);assert.equal(chart.series[0].links.length,1);
});
