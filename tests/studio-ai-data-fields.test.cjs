const test=require('node:test'),assert=require('node:assert/strict');
const mod=import('../src/studio/ai-data-structure.mjs');
const examples=require('../src/studio/rich-examples.json');
const get=id=>examples.find(e=>e.id===id).source;
async function apply(source,id,field,value,prompt=''){
 const {applyDataStructureField}=await mod;
 return JSON.parse(applyDataStructureField('echarts',source,{type:'set',id,field,value},prompt).source);
}
test('set through the advertised category ID touches only one series row and requires the authorized number',async()=>{
 const source=get('echarts-3'),want=JSON.parse(source);
 const [second]=want.series.slice(1);second.data[1]=26;
 assert.deepEqual(await apply(source,'category-2','series-2',26,'请把接口分析的待确认数据改为 26'),want);
 assert.deepEqual(await apply(source,'category-2','series-2',26,'接口分析待确认的数值应该是 26，其他数据保持不变。'),want);
 await assert.rejects(apply(source,'category-2','series-2',26,'不要动原始数值；字体大小应该是 26，其他数据保持不变。'),/未改/);
 await assert.rejects(apply(source,'category-2','series-2',26,'修改接口分析'),/数值/);
 await assert.rejects(apply(source,'category-2','series-22',26,'数据改为 26'),/属性/);
 await assert.rejects(apply(source,'category-20','series-1',26,'数据改为 26'),/属性/);
 const d=JSON.parse(source);d.yAxis={type:'value'};d.xAxis.data[1]={value:'接口分析',textStyle:{color:'#123456'}};
 const renamed=await apply(JSON.stringify(d),'category-2','name','新的分类');d.xAxis.data[1].value='新的分类';assert.deepEqual(renamed,d);
});
test('slice and series field renames preserve associated object legends and selection flags',async()=>{
 const src={legend:{data:[{name:'甲',icon:'rect'},'乙'],selected:{甲:false,乙:true}},series:[{type:'pie',data:[{name:'甲',value:2,itemStyle:{color:'#334455'}},{name:'乙',value:5}]}]};
 const renamed=await apply(JSON.stringify(src),'slice-1','name','合规');
 const w=structuredClone(src);w.legend.data[0].name='合规';w.legend.selected={合规:false,乙:true};w.series[0].data[0].name='合规';assert.deepEqual(renamed,w);
 const expected=structuredClone(src);expected.series[0].data[1].value=9;assert.deepEqual(await apply(JSON.stringify(src),'slice-2','value','9','把乙的数值改为 9'),expected);
 await assert.rejects(apply(JSON.stringify(src),'slice-2','value','-9','把乙的数值改为 -9'),/非负|负数/);
 await assert.rejects(apply(JSON.stringify(src),'slice-1','name','乙'),/重复/);
 const source=JSON.parse(get('echarts-3'));source.legend={data:['通过','待确认'],selected:{通过:true,待确认:false}};
 const series=await apply(JSON.stringify(source),'seriesref-2','name','需复核');
 source.series[1].name='需复核';source.legend={data:['通过','需复核'],selected:{通过:true,需复核:false}};assert.deepEqual(series,source);
});
test('branch values cannot rewrite fixed ancestor totals; read-only child counts cannot impersonate data',async()=>{
 const source=get('echarts-20'),w=JSON.parse(source);w.series[0].data[0].children[0].value=33;
 assert.deepEqual(await apply(source,'branch-2','value',33,'请把文本的原值改为 33'),w);
 w.series[0].data[0].value=75;
 await assert.rejects(apply(JSON.stringify(w),'branch-2','value',31,'请把文本的原值改为 31'),/固定汇总/);
 await assert.rejects(apply(source,'branch-1','children',2,'改为 2'),/子节点数/);
 const t=JSON.parse(get('echarts-19'));t.series[0].data[0].children[0].children[0].name='正文解析';
 assert.deepEqual(await apply(get('echarts-19'),'branch-3','name','正文解析'),t);
});
test('every cell of a bounded heatmap is available via the row plus column; even last cell keeps input array ordering and point style',async()=>{
 const {describeDataStructure}=await mod,src=JSON.parse(get('echarts-12'));
 const idx=src.series[0].data.findIndex(p=>p[0]===6&&p[1]===5);
 assert(idx>=0);const old=src.series[0].data[idx];src.series[0].data[idx]={value:old,itemStyle:{color:'#112233'}};src.series[0].data.reverse();
 const source=JSON.stringify(src),row=describeDataStructure('echarts',source).objects.find(x=>x.id==='heatrow-6');
 assert.equal(row.fields.find(f=>f.key==='heatcol-7').label,src.xAxis.data[6]);
 const w=structuredClone(src);w.series[0].data.find(p=>p.itemStyle).value[2]=17;
 assert.deepEqual(await apply(source,'heatrow-6','heatcol-7',17,'最后一个热力格的数据更新为 17'),w);
 const rename=structuredClone(src);rename.yAxis.data[5]='夜间';assert.deepEqual(await apply(source,'heatrow-6','name','夜间'),rename);
 await assert.rejects(apply(source,'heatrow-6','heatcol-7',17,'保持原始数据，不要改动，只调样式'),/未改/);
});
