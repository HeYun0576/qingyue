const test=require('node:test'),assert=require('node:assert/strict');
const load=()=>import('../src/studio/advanced-charts.mjs');
const data=()=>import('../src/studio/studio-spec.mjs');
test('every advanced preset compiles to the unchanged shared v1 chart validator',async()=>{
  const {ADVANCED_CHARTS,createAdvancedChart}=await load(),{parseTable}=await data();
  const {chartOption}=await import('../src/renderer/rich-spec.mjs');
  assert.equal(ADVANCED_CHARTS.length,10);
  for(const p of ADVANCED_CHARTS){const block=createAdvancedChart(parseTable(p.sample),{type:p.id,title:'Test '+p.name});assert.equal(block.kind,'echarts');assert.ok(chartOption(block.source).series.length);assert.ok(block.markdown.includes(block.source));}
});
test('advanced charts preserve data, ranges, and actual shared-axis linkage',async()=>{
  const {createAdvancedChart}=await load(),{parseTable}=await data();
  const spec=(type,raw)=>JSON.parse(createAdvancedChart(parseTable(raw),{type,title:'test'}).source);
  const rank=spec('ranking','分类,值\nA,1\nB,3');assert.deepEqual(rank.yAxis.data,['B','A']);assert.deepEqual(rank.series[0].data,[3,1]);
  const radar=spec('radar','指标,上限,A,B\n甲,100,80,90\n乙,10,2,4\n丙,5,1,3');assert.deepEqual(radar.radar.indicator.map(n=>n.max),[100,10,5]);assert.deepEqual(radar.series[0].data[1].value,[90,4,3]);
  const heat=spec('heatmap','X,Y,值\nA,X,3\nB,Y,7');assert.equal(heat.series[0].data.length,2);assert.deepEqual(heat.series[0].data,[[0,0,3],[1,1,7]]);
  const linked=spec('linked','月,量,率\n一,20,5\n二,35,8');assert.deepEqual(linked.dataZoom[1].xAxisIndex,[0,1]);assert.deepEqual(linked.series.map(s=>[s.xAxisIndex,s.yAxisIndex]),[[0,0],[1,1]]);
  assert.deepEqual(spec('candlestick','日期,开,收,低,高\nA,2,3,1,4').series[0].data,[[2,3,1,4]]);
});
test('invalid, duplicate, cyclic or misleading input is rejected',async()=>{
  const {createAdvancedChart}=await load(),{parseTable}=await data();
  for(const [type,raw] of [['heatmap','X,Y,V\nA,B,1\nA,B,2'],['radar','I,M,V\nA,10,11\nB,5,1\nC,6,2'],['funnel','S,N\nA,1\nB,2'],['gauge','N,V,L,H\nA,101,0,100'],['candlestick','D,O,C,L,H\nA,2,3,4,5'],['sankey','S,T,V\nA,B,1\nB,A,1'],['linked','T,A,B\nX,1,2\nX,3,4'],['ranking','N,V\nA,']])assert.throws(()=>createAdvancedChart(parseTable(raw),{type,title:''}),type);
});
test('advanced chart column errors explain the required and actual data shape',async()=>{
  const {createAdvancedChart}=await load(),{parseTable}=await data();
  assert.throws(()=>createAdvancedChart(parseTable('指标,数值\nA,1'),{type:'radar',title:''}),/雷达对比图需要 3 或 4/);
  assert.throws(()=>createAdvancedChart(parseTable('阶段,数量,备注\nA,1,x'),{type:'funnel',title:''}),/漏斗图需要 2 列数据，当前检测到 3 列/);
});
test('topology tables validate references and roundtrip simple graphs without dropping advanced config',async()=>{
  const {createTopology,topologyTables,TOPOLOGY_SAMPLE}=await load(),{chartOption}=await import('../src/renderer/rich-spec.mjs');
  const block=createTopology({...TOPOLOGY_SAMPLE,title:'Network',layout:'circular'});
  const option=chartOption(block.source,'graph');assert.equal(option.series[0].data.length,3);assert.equal(option.series[0].links.length,2);assert.equal(option.series[0].layout,'circular');
  const tables=topologyTables(block.source);assert.deepEqual(JSON.parse(createTopology(tables).source),JSON.parse(block.source));
  assert.equal(topologyTables(JSON.stringify({...JSON.parse(block.source),nodes:[{id:'core',x:12,y:16}]})),null);
  assert.throws(()=>createTopology({...TOPOLOGY_SAMPLE,title:'',layout:'force',links:'S,T\ncore,missing'}));
  assert.throws(()=>createTopology({...TOPOLOGY_SAMPLE,title:'',layout:'force',nodes:'ID,N\nx,A\nx,B'}));
  assert.deepEqual(JSON.parse(createTopology({title:'',layout:'force',nodes:'ID,N\nx,A',links:''}).source).links,[]);
});

test('timeline reads permuted headers and validates actual calendar dates',async()=>{
 const {createAdvancedChart}=await load(),{parseTable,ChartCellError}=await data();
 const build=raw=>JSON.parse(createAdvancedChart(parseTable(raw),{type:'timeline',title:''}).source);
 const s=build('日期,事件,备注\n2028/3/1,交接,甲\n2028-02-29 00:00:00,审批,乙\n2028-03-01,复盘,丙');
 assert.deepEqual(s.yAxis.data,['审批','交接','复盘']);assert.deepEqual(s.series[0].data.map(d=>d.value),[['2028-02-29',0],['2028-03-01',1],['2028-03-01',2]]);
 assert.throws(()=>build('事件,日期\n审批,2026-02-30'),e=>e instanceof ChartCellError&&e.row===0&&e.column===1&&/有效日期/.test(e.message));
 assert.throws(()=>build('事件,时间,日期\n审批,2026-05-01,2026-05-02'),/有多列对应/);
 assert.throws(()=>build('事件,备注\n审批,已过'),/表头缺少「日期」/);
});
test('gantt includes the end date and packaged Excel templates round-trip',async()=>{
 const {createAdvancedChart}=await load(),{parseTable,tableFromRows,ChartCellError}=await data();
 const {readXlsx}=require('../electron/office.cjs'),path=require('node:path');
 const build=raw=>JSON.parse(createAdvancedChart(parseTable(raw),{type:'gantt',title:''}).source);
 const s=build('结束日期,任务,开始日期\n2026-12-03,单日验收,2026-12-03');
 assert.deepEqual(s.series[0].data[0].coords,[['2026-12-03',0],['2026-12-04',0]]);
 assert.throws(()=>build('任务,开始日期,结束日期\n验收,2026-12-04,2026-12-01'),e=>e instanceof ChartCellError&&e.column===2&&/不能早于/.test(e.message));
 for(const type of ['timeline','gantt']){
   const w=await readXlsx(path.resolve(__dirname,'../src/studio/schedule-templates',type+'.xlsx'));
   assert.equal(w.sheets[1].name,'填写说明');
   const table=tableFromRows(w.sheets[0].rows.map(row=>row.map(cell=>cell.value)));
   assert.equal(JSON.parse(createAdvancedChart(table,{type,title:''}).source).series[0].data.length,4);
   const {normalizeScheduleDates}=await import('../src/studio/schedule-chart.mjs');
   assert.match(table.rows[0][1],/ 00:00:00$/);
   assert.match(normalizeScheduleDates(table,type).rows[0][1],/^\d{4}-\d{2}-\d{2}$/);
 }
});

test('topology matches columns by name and reports the exact broken endpoint',async()=>{
  const {createTopologyFromTables}=await load(),{parseTable}=await data(),{NetworkCellError}=await import('../src/studio/network-table.mjs');
  const nodes=parseTable('名称,ID,忽略\n核心,0017,x\n汇聚,0018,y'),links=parseTable('target,weight,source\n0018,12,0017');
  const {nodes:created,links:edges}=JSON.parse(createTopologyFromTables('网络','circular',nodes,links).source);
  assert.deepEqual(created.map(n=>n.id),['0017','0018']);assert.deepEqual(edges,[{source:'0017',target:'0018',value:12}]);
  assert.throws(()=>createTopologyFromTables('网络','circular',nodes,parseTable('target,source\n没登记,0017')),e=>e instanceof NetworkCellError&&e.section==='links'&&e.row===0&&e.column===0);
  assert.throws(()=>createTopologyFromTables('网络','circular',parseTable('ID,名称\n1,一\n1,二'),links),e=>e.section==='nodes'&&e.row===1&&e.column===0);
  assert.deepEqual(JSON.parse(createTopologyFromTables('网络','circular',nodes,{columns:['来源ID','去向ID'],rows:[]}).source).links,[]);
});
test('sankey pinpoints the edge that closes a cycle or has invalid flow',async()=>{
 const {validateNetwork}=await import('../src/studio/network-table.mjs'),{parseTable,ChartCellError}=await data();
 const build=text=>validateNetwork(parseTable(text),'sankey');
 const good=build('流量,去向,来源\n3,B,A\n2,C,B');assert.deepEqual(good.rows,[['A','B','3'],['B','C','2']]);
 assert.throws(()=>build('流量,去向,来源\n3,B,A\n2,C,B\n1,A,C'),e=>e instanceof ChartCellError&&e.row===2&&e.column===1&&/循环/.test(e.message));
 assert.throws(()=>build('流量,去向,来源\n0,B,A'),e=>e.row===0&&e.column===0&&/大于/.test(e.message));
});
