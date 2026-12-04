const {test}=require('node:test');
const assert=require('node:assert/strict');
const {inlineChartBytes}=require('../src/renderer/inline-chart-export.mjs');
test('chart export decodes UTF-8 vector text and binary PNG without fetching a URL',()=>{
 const svg='<svg xmlns="http://www.w3.org/2000/svg"><text>新版文档节点</text></svg>';
 const expected=Buffer.from(svg);
 const encoded='data:image/svg+xml;charset=UTF-8,'+encodeURIComponent(svg);
 assert.deepEqual(Buffer.from(inlineChartBytes(encoded,'svg')),expected);
 assert.deepEqual(Buffer.from(inlineChartBytes('data:image/svg+xml;base64,'+expected.toString('base64'),'svg')),expected);
 const png=Buffer.from([137,80,78,71,13,10,26,10,0,255]);
 assert.deepEqual(Buffer.from(inlineChartBytes('data:image/png;base64,'+png.toString('base64'),'png')),png);
});
test('chart export rejects wrong, malformed, nonlocal and empty inline image inputs',()=>{
 for(const uri of ['https://example.invalid/chart.svg','data:text/plain,hello','data:image/png;base64,AA==','data:image/svg+xml,%','data:image/svg+xml;base64,~~~','data:image/svg+xml,']){
  assert.throws(()=>inlineChartBytes(uri,'svg'),/图表/);
 }
 assert.throws(()=>inlineChartBytes('data:image/png,plain','png'),/格式/);
});
