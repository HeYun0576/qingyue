const assert=require('node:assert/strict');
const test=require('node:test');
const {readFileSync}=require('node:fs');
const fixtures=JSON.parse(readFileSync('src/studio/rich-examples.json','utf8'));
const example=id=>fixtures.find(x=>x.id===id).source;
const mod=import('../src/studio/ai-data-structure.mjs');
const cmd=(type,values)=>({type,...values});
const add=(label,values)=>cmd('addCategory',{label,values});
const results=x=>JSON.parse(x.source);
test('all aligned series use their own explicit numeric inputs and remove the same original category identity',async()=>{
 const {applyDataStructure,describeDataStructure}=await mod,src=example('echarts-3');
 const old=JSON.parse(src);
 old.xAxis.data[1]=old.xAxis.data[0];
 const fixture=JSON.stringify(old);
 const view=describeDataStructure('echarts',fixture);
 assert.equal(view.name,'categories');
 assert.match(view.objects.find(x=>x.id==='category-2').label,/分类 2 · 规则检查/);
 const result=applyDataStructure('echarts',fixture,[cmd('removeCategory',{id:'category-2'}),add('交付复核',{'seriesref-2':7,'seriesref-1':24})],'删掉第二项分类，再新增交付复核：通过24、待确认7。');
 const d=results(result);
 assert.deepEqual(d.xAxis.data,[old.xAxis.data[0],...old.xAxis.data.slice(2),'交付复核']);
 assert.deepEqual(d.series[0].data,[72,91,79,24]);assert.deepEqual(d.series[1].data,[18,6,14,7]);
 assert.equal(result.removals,1);
 assert.deepEqual(d.tooltip,old.tooltip);
 assert.equal(d.series[0].barMaxWidth,old.series[0].barMaxWidth);
});
test('numbers never default to copies or fabricated values; unsupported mappings and partial requests are blocked',async()=>{
 const {applyDataStructure,describeDataStructure}=await mod,src=example('echarts-3');
 assert.throws(()=>applyDataStructure('echarts',src,[add('新分类',{'seriesref-1':24})],'新增新分类 24'),/所有系列/);
 assert.throws(()=>applyDataStructure('echarts',src,[add('新分类',{'seriesref-1':24,'seriesref-2':7})],'新增新分类 24'),/不会补造/);
 assert.throws(()=>applyDataStructure('echarts',src,[add('新分类',{'seriesref-1':24,'seriesref-2':7})],'不要新增新分类 24、7'),/明确要求/);
 assert.throws(()=>applyDataStructure('echarts',src,[add('新分类',{'seriesref-1':24,'seriesref-2':7}),cmd('removeCategory',{id:'category-77'})],'新增新分类 24、7'),/找不到/);
 const d=JSON.parse(src);d.dataZoom={start:0,end:50};
 assert.equal(describeDataStructure('echarts',JSON.stringify(d)),undefined);
});
test('tree edits target the correct path through same-name branches and refuse aggregate rewrites',async()=>{
 const {applyDataStructure,describeDataStructure}=await mod;
 const src=JSON.stringify({series:[{type:'tree',data:[{name:'根',children:[{name:'左',children:[{name:'同名'}]},{name:'右',children:[{name:'同名'}]}]}]}]});
 const rows=describeDataStructure('echarts',src).objects;
 assert.match(rows.find(o=>o.id==='branch-5').label,/右 \/ 同名/);
 const d=results(applyDataStructure('echarts',src,[
  cmd('renameBranch',{id:'branch-5',label:'右侧复核'}),
  cmd('addBranch',{parent:'branch-4',label:'补证据',value:null})
 ],'给右侧新增子节点补证据，改另一节点名称'));
 assert.deepEqual(d.series[0].data[0].children.map(x=>x.children.map(y=>y.name)),[['同名'],['右侧复核','补证据']]);
 assert.throws(()=>applyDataStructure('echarts',src,[cmd('removeLeaf',{id:'branch-4'})],'删除分支'),/只可删除安全的叶节点/);
 const weighted=JSON.stringify({series:[{type:'sunburst',data:[{name:'总计',value:10,children:[{name:'甲',value:5},{name:'乙',value:5}]}]}]});
 assert.throws(()=>applyDataStructure('echarts',weighted,[cmd('addBranch',{parent:'branch-1',label:'丙',value:4})],'新增丙，4'),/固定汇总值/);
});
test('heatmap adds complete bands and reindexes original cells without shifting their values',async()=>{
 const {applyDataStructure}=await mod;
 const src=JSON.stringify({xAxis:{type:'category',data:['A','B']},yAxis:{type:'category',data:['甲','乙']},visualMap:{min:0,max:10},series:[{type:'heatmap',data:[[1,1,8],[0,0,3],{value:[0,1,4]},[1,0,5]]}]});
 const d=results(applyDataStructure('echarts',src,[
  cmd('removeHeatBand',{id:'heatcol-1'}),cmd('addHeatBand',{axis:'x',label:'C',values:{'heatrow-1':6,'heatrow-2':7}})
 ],'删除 A 列，新增 C 列，甲 6，乙 7'));
 assert.deepEqual(d.xAxis.data,['B','C']);assert.deepEqual(d.series[0].data,[[0,0,5],[1,0,6],[0,1,8],[1,1,7]]);
 assert.throws(()=>applyDataStructure('echarts',src,[cmd('addHeatBand',{axis:'x',label:'C',values:{'heatrow-1':6}})],'新增列，甲6'),/交叉单元格/);
 const bad=JSON.parse(src);bad.series[0].data.pop();
 assert.throws(()=>applyDataStructure('echarts',JSON.stringify(bad),[cmd('removeHeatBand',{id:'heatrow-1'})],'删除行'),/暂不能安全/);
});
test('pie edits preserve values and synchronize explicitly named legends',async()=>{
 const {applyDataStructure}=await mod;
 const src=JSON.stringify({legend:{data:['甲','乙'],selected:{甲:false,乙:true}},series:[{type:'pie',data:[{name:'甲',value:3},{name:'乙',value:5}]}]});
 const d=results(applyDataStructure('echarts',src,[cmd('removeSlice',{id:'slice-1'}),cmd('addSlice',{label:'丙',value:11})],'删除甲切片，新增丙切片，数值 11'));
 assert.deepEqual(d.series[0].data,[{name:'乙',value:5},{name:'丙',value:11}]);
 assert.deepEqual(d.legend,{data:['乙','丙'],selected:{乙:true}});
});

test('treemap can add a top-level sibling with explicit weight while refusing a false extra tree root',async()=>{
 const {applyDataStructure}=await mod;
 const op=cmd('addBranch',{parent:'root',label:'新区域',value:42});
 const d=results(applyDataStructure('echarts',example('echarts-18'),[op],'新增顶层的新区域，42'));
 assert.deepEqual(d.series[0].data.at(-1),{name:'新区域',value:42});
 assert.throws(()=>applyDataStructure('echarts',example('echarts-19'),[op],'新增顶层的新区域，42'),/父分支/);
});

test('the add-data segment cannot borrow a selection or formatting number',async()=>{
 const {applyDataStructure}=await mod,src=example('echarts-3');
 const cases=[
  ['删除第 2 个分类，再新增交付复核：通过24',2],
  ['把字号设为 16，然后新增交付复核：通过24',16],
  ['新增交付复核：通过24，再把字号设为 16',16],
  ['新增11月：通过24',11],
  ['新增1个分类交付复核：通过24',1],
  ['把标题改为 2026 年总结，新增交付复核：通过24',2026],
  ['新增交付复核：通过24，计划日期2026-12-04',2026],
 ];
 for(const [prompt,n] of cases)assert.throws(()=>applyDataStructure('echarts',src,[add('交付复核',{'seriesref-1':24,'seriesref-2':n})],prompt),/不会补造/,prompt);
 const d=results(applyDataStructure('echarts',src,[add('十一月',{'seriesref-1':1250,'seriesref-2':0})],'把标题改为2026年总结，再新增11月：通过1,250，待确认0'));
 assert.deepEqual(d.series.map(s=>s.data.at(-1)),[1250,0]);
});
