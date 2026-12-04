const test=require('node:test'),assert=require('node:assert/strict');
const source=require('../src/studio/rich-examples.json').find(x=>x.id==='mermaid-29').source;
const state=import('../src/studio/ai-state.mjs');
const change=(id,field,value)=>({type:'set',id,field,value});
test('flat state diagram edits exact object and preserves unrelated loops and terminals',async()=>{
 const {describeAiState,applyAiState}=await state;
 const d=describeAiState(source);
 assert.equal(d.kind,'state');
 assert.equal(d.objects.length,13);
 const retry=d.objects.find(o=>o.label.includes('失败 → 待处理'));
 const out=applyAiState(source,[change('s-Running','text','执行任务'),change(retry.id,'label','重新排队'),{type:'addState',id:'Paused',label:'暂停'}, {type:'addTransition',from:'Running',to:'Paused',label:'暂缓'}]);
 assert.match(out.source,/Failed --> Queued : 重新排队/);
 assert.match(out.source,/state "执行任务" as Running/);
 assert.match(out.source,/Running --> Paused : 暂缓/);
 assert.match(out.source,/\[\*\] --> Queued/);
 assert.match(out.source,/Cancelled --> \[\*\]/);
 assert.equal(describeAiState(out.source).objects.length,15);
 assert.equal(out.removals,0);
});
test('unsupported syntax and invalid endpoints protect original state diagram',async()=>{
 const {describeAiState,applyAiState}=await state;
 assert.equal(describeAiState('stateDiagram-v2\n state Nested {\n A --> B\n }'),undefined);
 assert.throws(()=>applyAiState(source,[{type:'addTransition',from:'Running',to:'Ghost',label:'无'}]),/已有状态/);
 assert.throws(()=>applyAiState(source,[{type:'addTransition',from:'Running',to:'Failed',label:'失败'}]),/重复/);
 assert.throws(()=>applyAiState(source,[{type:'removeState',id:'s-Running'}]),/仍被迁移引用/);
 assert.throws(()=>applyAiState(source,[{type:'addTransition',from:'[*]',to:'[*]',label:''}]),/两端/);
 assert.throws(()=>applyAiState(source,[change('s-Queued','text','"插入非法语法')]),/安全的单行文本/);
 assert.equal(applyAiState(source,[{type:'removeTransition',id:'e2'}]).disconnects,1);
});
