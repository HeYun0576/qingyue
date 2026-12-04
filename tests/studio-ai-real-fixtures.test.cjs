const test=require('node:test'),assert=require('node:assert/strict');
const cases=import('./studio-ai-real-fixtures.mjs').then(m=>m.fixtures);
const body=markdown=>markdown.match(/^~~~[^\n]*\n([\s\S]*?)\n~~~$/m)[1];
test('all built-in catalog sources and both native scene bindings are represented; unchanged files and collateral text fail verification',async()=>{
 const list=await cases,all=require('../src/studio/rich-examples.json');
 for(const e of all)assert.ok(list.some(f=>f.markdown.includes(e.source)),e.id+' 缺少目录验收样本');
 assert.equal(new Set(list.map(f=>f.id)).size,list.length);
 for(const c of list){
  assert.equal(typeof c.prompt,'string');assert.throws(()=>c.verify(c.markdown,c.markdown),undefined,c.id);
  assert.throws(()=>c.verify(c.markdown,c.markdown.replace('优先级','已篡改')),undefined,c.id);
 }
});
test('all eight Mermaid saved-file verifiers accept the corresponding actual local component writer output, not reformatting alone',async()=>{
 const list=await cases,flow=await import('../src/studio/ai-flow.mjs'),sequence=await import('../src/studio/ai-sequence.mjs'),
 state=await import('../src/studio/ai-state.mjs'),extra=await import('../src/studio/ai-extra.mjs');
 for(const [id,fn,target,field,value] of [
  ['flow',flow.applyAiFlow,'n-A','label','收集问题'],['sequence',sequence.applyAiSequence,'m1','label','提交操作指令'],
  ['state',state.applyAiState,'e5','label','重新入队'],['er',extra.applyAiExtra,'r1','label','stores'],['uml',extra.applyAiExtra,'r8','member','compact'],
  ['gantt',extra.applyAiExtra,'r3','name','资源设计'],['mindmap-mermaid',extra.applyAiExtra,'r4','text','数学排版'],['timeline',extra.applyAiExtra,'r2','events','Markdown 阅读 ｜ 外部素材'],
 ]){
  const c=list.find(f=>f.id===id),s=body(c.markdown),out=fn(s,[{type:'set',id:target,field,value}]);
  assert.equal(c.verify(c.markdown,c.markdown.replace(s,out.source)),true,id);
  assert.throws(()=>c.verify(c.markdown,c.markdown.replace(s,out.source).replace('优先级','另一处')),undefined,id);
 }
});
test('matrix rejects a correct number written to a neighboring series or the wrong dimension',async()=>{
 const list=await cases;
 for(const [id,ok,wrong] of [
  ['bar',o=>o.series[0].data[0]=137,o=>o.series[0].data[1]=137],
  ['radar',o=>o.series[0].data[0].value[0]=94,o=>o.series[0].data[0].value[1]=94],
  ['heatmap',o=>o.series[0].data[0][2]=3,o=>o.series[0].data[1][2]=3],
 ]){
  const c=list.find(f=>f.id===id),s=body(c.markdown),doc=fn=>{const o=JSON.parse(s);fn(o);return c.markdown.replace(s,JSON.stringify(o,null,2));};
  assert.equal(c.verify(c.markdown,doc(ok)),true);assert.throws(()=>c.verify(c.markdown,doc(wrong)),undefined,id);
 }
});
