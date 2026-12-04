const test=require('node:test'),assert=require('node:assert/strict');
const {intentMessages,parseIntent}=require('../electron/studio-ai-intent.cjs');
test('semantic first step contains only this instruction, and rejects document fields',()=>{
 assert.equal(intentMessages({prompt:'把首段收一收'})[1].content,'把首段收一收');
 assert.throws(()=>intentMessages({prompt:'你好',blocks:['secret']}),/只能/);
 for(const v of [{prompt:''},{prompt:'a'.repeat(4001)},{}])assert.throws(()=>intentMessages(v));
});
test('semantic classifier references must originate in the user request; fabricated addresses cannot authorize a write',()=>{
 const p='用简短一句交代“风险说明”下面的那段，首段不动。',edit=t=>parseIntent(JSON.stringify({kind:'edit',action:'modify',target:t}),p);
 assert.equal(edit({kind:'paragraph',anchor:'风险说明'}).kind,'edit');
 for(const t of [{kind:'paragraph',anchor:'别的章节'},{kind:'paragraph',line:33},{kind:'paragraph',ordinal:20},{kind:'paragraph',outside:true},{kind:'script'}])assert.equal(edit(t).kind,'clarify');
 assert.equal(parseIntent('not json',p).kind,'clarify');
});
test('node hints are verbatim user fragments, not generated document data',()=>{
 const fx='南区那张图中周一的数量需调整为 20。',read=t=>parseIntent(JSON.stringify({kind:'edit',action:'modify',target:t}),fx);
 assert.deepEqual(read({kind:'bar',hints:['南区','周一']}).target.hints,['南区','周一']);
 assert.equal(read({kind:'bar',hints:['总部']}).kind,'clarify');
 assert.equal(read({kind:'bar',hints:['周一'],line:20}).kind,'clarify');
});
