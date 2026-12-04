const test=require('node:test'),assert=require('node:assert/strict');
const mod=import('../src/studio/ai-data-intent.mjs');
test('direct chart data changes require explicit user values and never change style-only requests',async()=>{
 const {assertAiDataValueIntent:check}=await mod;
 assert.doesNotThrow(()=>check('echarts','value','number','11','23','把 11 月完成量改成 23'));
 assert.doesNotThrow(()=>check('echarts','value-1','number','9','-2.5','把 Y 值调整成 -2.5'));
 assert.doesNotThrow(()=>check('dashboard','value',undefined,'843','1,250 已处理','把指标显示值更新为 1250 已处理'));
 assert.doesNotThrow(()=>check('graph','size','number','11','23','把点画大'));
 assert.doesNotThrow(()=>check('echarts','color','color','#FFFFFF','#123456','改配色'));
 assert.throws(()=>check('echarts','value','number','11','23','图做得更好看'),/没有明确/);
 assert.throws(()=>check('echarts','value','number','11','23','换成紫色，数据不变，图例颜色 #000023'),/没有明确/);
 assert.throws(()=>check('echarts','value','number','11','23','只改柱子颜色为 #000023'),/没有明确/);
 assert.throws(()=>check('echarts','value','number','11','23','把字号改为 23'),/没有明确/);
 assert.doesNotThrow(()=>check('echarts','value','number','11','23','把 11 月的完成量改 23，并调整颜色'));
 assert.throws(()=>check('echarts','value','number','11','5','改一改图表，日期 2026-12-05'),/未在本轮/);
 assert.throws(()=>check('dashboard','progress','number','32','88','把进度调成 82'),/未在本轮/);
});

test('numbers used to locate data or format a title are not authorized chart values',async()=>{
 const {assertAiDataValueIntent:check}=await mod;
 const cases=[
  ['把第 2 个柱子的完成量从 22 改为 42',42,[2,22]],
  ['把 11 月完成量改为 42，同时把标题字号设为 16',42,[11,16]],
  ['把数值改为 42 再把字号设为 16',42,[16]],
  ['Change the point from 22 to 42',42,[22]],
  ['把进度调为 0',0,[9]],
  ['把散点坐标改成 (3.5, -42)',-42,[0]],
  ['把数值改成 1,250',1250,[250]],
  ['把 23 这个新值填进 11 月',23,[11]],
  ['把第一列数值更新为 7、9 和 11',11,[1]],
 ];
 assert.throws(()=>check('echarts','value','number','23','11','把11月的柱调高'),/未在本轮/);
 for(const [prompt,correct,reject] of cases){
  assert.doesNotThrow(()=>check('echarts','value','number','99',String(correct),prompt),prompt);
  for(const value of reject)assert.throws(()=>check('echarts','value','number','23',String(value),prompt),/未在本轮/,prompt);
 }
});
