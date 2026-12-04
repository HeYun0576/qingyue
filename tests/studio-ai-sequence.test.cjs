const test=require('node:test');
const assert=require('node:assert/strict');
const mod=import('../src/studio/ai-sequence.mjs');
const base='sequenceDiagram\n participant A as 用户\n participant B as 服务\n alt 成功\n   A->>B: 同名请求\n else 失败\n   A-->>B: 同名请求\n end';
const set=(id,field,value)=>({type:'set',id,field,value});
test('branches with duplicate message labels retain position, text and stable participants',async()=>{
 const {describeAiSequence,applyAiSequence}=await mod;
 const list=describeAiSequence(base).objects;
 assert.match(list.find(x=>x.id==='m1').label,/成功/);
 assert.match(list.find(x=>x.id==='m2').label,/失败/);
 const result=applyAiSequence(base,[set('p-A','label','客户端'),set('m2','label','失败回执'),set('m2','style','-x')]);
 assert.equal(result.source,base.replace('as 用户','as 客户端').replace('A-->>B: 同名请求','A-xB: 失败回执'));
});
test('add a participant and insert exactly after the branch message, preserving notes and the sibling branch',async()=>{
 const {applyAiSequence}=await mod;
 const source=base.replace('   A-->>B: 同名请求','   Note over A,B: 现有备注\n   A-->>B: 同名请求');
 const result=applyAiSequence(source,[
  {type:'addParticipant',id:'C',label:'缓存服务',shape:'participant'},
  {type:'addMessage',after:'m2',from:'B',to:'C',style:'->>',label:'读取缓存'},
 ]);
 assert.equal(result.source,source.replace(' alt 成功',' participant C as 缓存服务\n alt 成功').replace('   A-->>B: 同名请求','   A-->>B: 同名请求\n   B->>C: 读取缓存'));
});
test('rejects unknown objects, endpoints, unsafe labels and changes that would retarget activation',async()=>{
 const {describeAiSequence,applyAiSequence}=await mod;
 assert.equal(describeAiSequence(base.replace(' end',' other unsupported')),undefined);
 assert.throws(()=>applyAiSequence(base,[set('m1','label','正常'),set('m9','label','越界')]),/指定对象/);
 assert.throws(()=>applyAiSequence(base,[set('m1','label','<img>')]),/普通单行/);
 assert.throws(()=>applyAiSequence(base,[set('m1','to','noSuchNode')]),/不可改/);
 assert.throws(()=>applyAiSequence(base.replace('A->>B','A->>+B'),[set('m1','to','A')]),/激活/);
});
