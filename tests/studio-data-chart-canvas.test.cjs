const test=require('node:test');
const assert=require('node:assert/strict');
const catalog=require('../src/studio/rich-examples.json');
const ex=(id)=>catalog.find(item=>item.id===id);
const kindOf = id => ex(id).kind;
const sourceOf = id => ex(id).source;
const mod=import('../src/studio/data-chart-canvas.mjs');
const spec=import('../src/renderer/rich-spec.mjs');
const series=d=>Array.isArray(d.series)?d.series:[d.series];

test('all 28 data-based catalog specimens expose nonempty appearance choices without modifying data',async()=>{
 const m=await mod;
 for(const {id,kind,source} of catalog.filter(x=>!['svg','mermaid'].includes(x.kind))){
  const ts=m.dataCanvasStyles(kind,source);
  assert.ok(ts.length>=2,id);
  const before=JSON.parse(source), data=d=>series(d).map(s=>s?.data);
  for(const {id:style,choices} of ts)for(const [value] of choices){
   const after=JSON.parse(m.setDataCanvasStyle(kind,source,style,value));
   assert.deepEqual(data(after),data(before),id+':'+style);
   for(const k of ['nodes','links','inputs','outputs','metrics'])assert.deepEqual(after[k],before[k]);
  }
 }
});
test('category changes keep mixed axes aligned and insert/delete with all series',async()=>{
 const m=await mod;
 for(const id of ['echarts-3','echarts-5','echarts-8','echarts-13','echarts-21']){
  const kind=kindOf(id),source=sourceOf(id),initial=JSON.parse(source);
  const raw=m.addDataCanvasObject(kind,source,'category');
  const after=JSON.parse(raw),axis=after.yAxis.type==='category'?'yAxis':'xAxis',i=initial[axis].data.length;
  assert.equal(after[axis].data.length,i+1,id);
  for(const s of after.series)assert.equal(s.data.length,i+1,id);
  assert.deepEqual(JSON.parse(m.removeDataCanvasObject(kind,raw,{series:0,index:i})),initial,id);
 }
});
test('applying data changes recalculates derived waterfall and Pareto instead of silently breaking them',async()=>{
 const m=await mod, w=JSON.parse(sourceOf('echarts-14')),p=JSON.parse(sourceOf('echarts-23'));
 w.series[1].data[1]=40;m.normalizeDataCanvasDraft('echarts',w);
 assert.deepEqual(w.series[0].data,[0,100,140,150,140,0]);
 assert.equal(w.series[3].data.at(-1),140);
 w.series[2].data[3]=-1;assert.throws(()=>m.normalizeDataCanvasDraft('echarts',w),/非负/);
 p.series[0].data[0]=0;m.normalizeDataCanvasDraft('echarts',p);
 assert.deepEqual(p.series[1].data,[0,41.67,66.67,86.67,100]);
});
test('heatmap and radar structural additions preserve original items and remain visually editable',async()=>{
 const m=await mod;
 let d=JSON.parse(m.addDataCanvasObject('echarts',sourceOf('echarts-12'),'heat-y'));
 assert.equal(d.yAxis.data.at(-1),'新行');assert.deepEqual(d.series[0].data.at(-1),[6,6,1]);
 d=JSON.parse(m.addDataCanvasObject('echarts',sourceOf('echarts-11'),'radar-axis'));
 assert.equal(d.radar.indicator.length,7);assert.equal(d.series[0].data[1].value.at(-1),50);
});
test('sorted funnel edits use raw data indices even with duplicate display text',async()=>{
 const m=await mod,d=JSON.parse(sourceOf('echarts-15'));
 d.series[0].data=[{name:'华东',value:23},{name:'华东',value:89},{name:'华北',value:43}];d.series[0].sort='descending';
 const raw=JSON.stringify(d),chosen=m.dataCanvasPointRef('echarts',raw,{seriesIndex:0,dataIndex:1,name:'华东'});
 const after=JSON.parse(m.removeDataCanvasObject('echarts',raw,chosen));
 assert.deepEqual(after.series[0].data,[{name:'华东',value:23},{name:'华北',value:43}]);
});
test('unambiguous hierarchy identity and network relationships retain node and edge integrity',async()=>{
 const m=await mod,tree=JSON.parse(sourceOf('echarts-19'));
 const first=tree.series[0].data[0].children[0],second=tree.series[0].data[0].children[1];
 first.id='a';second.id='b';first.name=second.name='同名';
 const raw=JSON.stringify(tree);
 assert.equal(m.dataCanvasPointRef('echarts',raw,{seriesIndex:0,dataIndex:2,name:'同名'}),null);
 const ref=m.dataCanvasPointRef('echarts',raw,{seriesIndex:0,dataIndex:2,name:'同名',data:{id:'b'}});
 assert.deepEqual(ref.path,[0,1]);
 const updated=JSON.parse(m.addDataCanvasObject('echarts',raw,'branch',ref));
 assert.equal(updated.series[0].data[0].children[1].children.at(-1).name,'新节点');
 const net=sourceOf('graph-24');
 const connected=JSON.parse(m.connectDataCanvasNodes('graph',net,1,4));
 assert.deepEqual(connected.links.at(-1),{source:'r2',target:'b1'});
 const pruned=JSON.parse(m.removeDataCanvasObject('graph',JSON.stringify(connected),{series:0,index:1}));
 assert.ok(pruned.links.every(l=>l.source!=='r2'&&l.target!=='r2'));
 const sankey=sourceOf('echarts-16');assert.throws(()=>m.connectDataCanvasNodes('echarts',sankey,4,0),/循环/);
});
test('calculator protects inputs still in use, supports visual new native cards',async()=>{
 const m=await mod,{calculatorSpec}=await spec;
 const raw=sourceOf('qingyue-ui-39');
 assert.throws(()=>m.removeDataCanvasObject('qingyue-ui',raw,{series:0,index:0,item:'input'}));
 const added=m.addDataCanvasObject('qingyue-ui',raw,'input');
 assert.equal(calculatorSpec(added).inputs.length,3);
 assert.deepEqual(JSON.parse(m.removeDataCanvasObject('qingyue-ui',added,{series:0,index:2,item:'input'})),JSON.parse(raw));
});
