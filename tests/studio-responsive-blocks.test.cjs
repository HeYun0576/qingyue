const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chartHeight,fitChartOption,fitDefaultChartHeader}=require('../src/renderer/responsive-chart.mjs');
const {minBlockPercent,widthForDrag}=require('../src/studio/block-sizing.mjs');
test('block geometry respects minimum readable width, preserves dragging direction and scales around its anchor',()=>{
 assert.equal(minBlockPercent(400),63);
 assert.equal(minBlockPercent(160),100);
 assert.equal(widthForDrag(80,500,'center',-50),60);
 assert.equal(widthForDrag(80,500,'left',-50),70);
 assert.equal(widthForDrag(80,500,'right',50),70);
 assert.equal(widthForDrag(80,500,'x80',50),68);
 assert.equal(widthForDrag(45,400,'center',-100),63);
});
test('adaptive chart reflows long labels and legends without mutating original or wide style',()=>{
 const source={title:{text:'较长的标题'},legend:{data:['较长的名称','另一项']},xAxis:{type:'category',data:['名称']},yAxis:{name:'指标'},series:[{type:'bar',data:[2],label:{show:true}}]};
 const clone=structuredClone(source),narrow=fitChartOption(source,230),wide=fitChartOption(source,610);
 assert.deepEqual(source,clone);assert.equal(narrow.legend.type,'scroll');assert.equal(narrow.xAxis.axisLabel.interval,'auto');
 assert.ok(narrow.title.textStyle.width<230);assert.equal(narrow.series[0].labelLayout.hideOverlap,true);
 assert.equal(wide.legend.type,undefined);assert.equal(wide.series[0].labelLayout,undefined);
 assert.ok(chartHeight(230)<chartHeight(600));
});

test('compact sankey does not let fixed dimensions consume the layout box',async()=>{
 const {fitChartOption}=await import('../src/renderer/responsive-chart.mjs');
 const initial={title:{text:'流向'},series:[{type:'sankey',left:28,right:92,width:480,height:250,nodeWidth:16,nodeGap:24,orient:'vertical',data:[{name:'入口'},{name:'展示'}],links:[{source:'入口',target:'展示',value:12}]}]};
 const after=fitChartOption(initial,105).series[0];
 assert.equal(after.width,undefined);assert.equal(after.height,undefined);
 assert.ok(parseFloat(after.left)+parseFloat(after.right)<100);
 assert.ok(after.nodeWidth<16&&after.nodeGap<24);
 assert.equal(after.orient,'vertical');assert.deepEqual(after.links,initial.series[0].links);
 assert.equal(initial.series[0].width,480);assert.equal(initial.series[0].right,92);
 assert.deepEqual(fitChartOption(initial,640),initial);
});

test('compact Cartesian chart leaves a useful plot when a hidden legend and wide bottom margin were configured',()=>{
 const source={title:{text:'完成量',top:15},legend:{show:false},grid:{left:56,right:36,top:58,bottom:80},
  xAxis:{type:'category',data:['甲','乙','丙']},yAxis:{name:'完成量'},series:[{type:'bar',data:[6,11,14]}]};
 const copy=structuredClone(source);
 const fitted=fitChartOption(source,307,193);
 assert.ok(193-fitted.grid.top-fitted.grid.bottom>=82,fitted.grid);
 assert.equal(fitted.legend.show,false);
 assert.deepEqual(fitted.series[0].data,[6,11,14]);
 assert.deepEqual(source,copy);
 assert.deepEqual(fitChartOption(source,650,360).grid,source.grid);
});

test('compact Cartesian chart leaves room for data sliders and preserves authored positions of multiple plots',()=>{
 const source={title:{text:'趋势'},legend:{data:['直连','中转']},xAxis:{type:'category'},yAxis:{type:'value'},series:[{type:'line',data:[9,12]}],
  dataZoom:[{type:'inside'},{type:'slider',bottom:10,height:20}],grid:{top:88,bottom:82}};
 const fitted=fitChartOption(source,335,250);
 assert.ok(fitted.grid.bottom>=50&&250-fitted.grid.top-fitted.grid.bottom>85,JSON.stringify(fitted.grid));
 assert.deepEqual(fitted.dataZoom,source.dataZoom);
 const stacked={...source,grid:[{left:'12%',right:'18%',top:'15%',bottom:'58%'},{left:'15%',right:'9%',top:'58%',bottom:'14%'}]};
 const after=fitChartOption(stacked,335,250);
 assert.deepEqual(after.grid.map(({left,right,top,bottom})=>[left,right,top,bottom]),[['12%','18%','15%','58%'],['15%','9%','58%','14%']]);
});

test('default title, legend and plot use separate bands without touching authored chart options',()=>{
 const source={title:{text:'收入与支出',subtext:'年度概览'},legend:{top:8},grid:{top:46,bottom:38},xAxis:{type:'category',data:['甲']},yAxis:{type:'value'},series:[{type:'bar',name:'收入',data:[42]}]};
 const original=structuredClone(source),wide=fitDefaultChartHeader(source),narrow=fitChartOption(source,307,220);
 for(const graph of [wide,narrow]){
  assert.ok(graph.title.top<graph.legend.top&&graph.legend.top+16<graph.grid.top);
  assert.deepEqual(graph.series[0].data,[42]);
 }
 assert.deepEqual(source,original);
 const anchored={...source,title:{...source.title,top:18},legend:{...source.legend,top:54}};
 assert.equal(fitDefaultChartHeader(anchored),anchored);
 const multiple={...source,grid:[{top:'15%'},{top:'60%'}]};
 assert.equal(fitDefaultChartHeader(multiple),multiple);
});
