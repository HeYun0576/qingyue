'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {catalog}=require('../scripts/studio-live-catalog.cjs');

// Deliberately offline: these are the *same fixture objects* used by the
// Electron live harness. Passing this test checks routing, not model quality
// or disk write-back. The latter still requires the live harness.
test('dev202 native QA catalogue: all 57 natural requests take the correct permission route',async t=>{
 const {studioAiTurnRoute:route,studioAiSemanticMayEdit:mayEdit}=await import('../src/studio/ai-chat-intent.mjs');
 const cases=await catalog();
 assert.equal(cases.length,57);assert.equal(new Set(cases.map(c=>c.id)).size,cases.length);
 assert.deepEqual(cases.filter(c=>c.expected==='no-write').map(c=>c.id).sort(),['ambiguous','discuss']);
 for(const c of cases)await t.test(c.id,async()=>{
  // Never give the explicit chat-only mode any write capability.
  assert.equal(route(c.prompt,{mode:'chat',bound:true}).kind,'chat');
  for(const bound of [false,true]){
   const out=route(c.prompt,{bound});assert.equal(out.text,c.prompt);
   if(c.id==='discuss'){
    assert.equal(out.kind,'chat');assert.equal(mayEdit(c.prompt),false);
   }else if(c.id==='ambiguous'){
    // It *is* an edit request, but with two matching charts. It must go to
    // grounded target resolution, not direct operate-on-selection/document.
    assert.equal(out.kind,'semantic');
   }else{
    assert.ok(out.kind==='edit'||out.kind==='semantic','Unexpected chat for '+c.id);
    assert.equal(mayEdit(c.prompt),true,'An edit request would later be refused for '+c.id);
   }
  }
 });
});
test('unknown desired states plus named keep-outs admit only an intent probe; no edit vocabulary or chart kind needed',async()=>{
 const {studioAiTurnRoute:route,studioAiSemanticMayEdit:mayEdit}=await import('../src/studio/ai-chat-intent.mjs');
 const state='从下周起河标顶端是曜石色',keep='船坞边界照旧';
 for(const p of [state+'；'+keep,keep+'。'+state]){
  assert.deepEqual(route(p,{bound:true}),{kind:'semantic',text:p});
  assert.equal(mayEdit(p),true);
 }
 for(const p of [keep,'收到，'+keep,keep+'；那边是什么颜色？',state+'；不要动文档',state+'；只聊聊；'+keep]){
  assert.equal(route(p,{bound:true,mode:'edit'}).kind,'chat',p);assert.equal(mayEdit(p),false,p);
 }
});
