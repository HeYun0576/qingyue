const test=require('node:test');
const assert=require('node:assert/strict');
const moduleResult=import('../src/studio/ai-flow.mjs');
const source='flowchart TD\n A[同名] --> B[同名]\n B -->|通过| C[归档]\n%% qy-studio-accent: #466ade';
test('flow uses stable node IDs for duplicate names and preserves unrelated lines',async()=>{
 const {describeAiFlow,applyAiFlow}=await moduleResult;
 assert.deepEqual(describeAiFlow(source).objects.filter(x=>x.label.includes('同名')).map(x=>x.id),['n-A','n-B']);
 const next=applyAiFlow(source,[
  {type:'set',id:'n-B',field:'label',value:'复核'},
  {type:'set',id:'n-B',field:'shape',value:'decision'},
  {type:'addNode',id:'D',label:'退回',shape:'round'},
  {type:'addEdge',from:'B',to:'D',label:'失败',style:'-.->'},
 ]);
 assert.ok(next.source.includes('A[同名] --> B{"复核"}'));
 assert.ok(next.source.includes(' B -->|通过| C[归档]\n%% qy-studio-accent: #466ade'));
 assert.ok(next.source.includes('B -.->|失败| D'));
});
test('flow does not orphan or silently delete inline-declared neighbors',async()=>{
 const {describeAiFlow,applyAiFlow}=await moduleResult;
 const disconnect={type:'removeEdge',id:'e1'};
 const next=applyAiFlow(source,[disconnect,{type:'removeNode',id:'n-A'}]);
 assert.equal(next.disconnects,1);assert.equal(next.removals,1);
 assert.ok(describeAiFlow(next.source).objects.some(x=>x.id==='n-B'&&x.label.startsWith('同名')));
 assert.throws(()=>applyAiFlow(source,[{type:'removeNode',id:'n-B'}]),/先明确移除/);
 assert.throws(()=>applyAiFlow(source,[{type:'set',id:'e1',field:'label',value:'| D[未授权]' }]),/结构|无效/);
});

test('remove the only edge without deleting its implicit nodes',async()=>{
 const {describeAiFlow,applyAiFlow}=await moduleResult;
 const next=applyAiFlow('flowchart TD\n A --> B',[{type:'removeEdge',id:'e1'}]);
 assert.deepEqual(describeAiFlow(next.source).objects.map(x=>x.id),['layout','n-A','n-B']);
});
