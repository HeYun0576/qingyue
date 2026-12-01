const test=require('node:test'),assert=require('node:assert/strict');
const load=()=>import('../src/studio/advanced-charts.mjs');
const data=()=>import('../src/studio/studio-spec.mjs');
test('every advanced preset compiles to the unchanged shared v1 chart validator',async()=>{
  const {ADVANCED_CHARTS,createAdvancedChart}=await load(),{parseTable}=await data();
  const {chartOption}=await import('../src/renderer/rich-spec.mjs');
  assert.equal(ADVANCED_CHARTS.length,8);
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
  assert.throws(()=>createAdvancedChart(parseTable('指标,数值\\nA,1'),{type:'radar',title:''}),/雷达对比图需要 3 或 4/);
  assert.throws(()=>createAdvancedChart(parseTable('阶段,数量,备注\\nA,1,x'),{type:'funnel',title:''}),/漏斗图需要 2 列数据，当前检测到 3 列/);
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
