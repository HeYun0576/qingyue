const {test}=require('node:test');
const assert=require('node:assert/strict');
const examples=require('../src/studio/rich-examples.json');
const {createExistingBlock}=require('../src/studio/studio-spec.mjs');
test('rich examples have source, unique IDs, and valid declarative envelopes',()=>{
 assert.equal(examples.length,40);
 assert.equal(new Set(examples.map(x=>x.id)).size,40);
 const totals={};
 for(const item of examples){
  assert.ok(item.title.length&&item.group.length&&item.source.length);
  assert.doesNotMatch(item.source,/(?:^|\n)\s*~{3,}\s*(?:\n|$)/);
  totals[item.kind]=(totals[item.kind]||0)+1;
  if(item.kind==='svg')assert.match(item.source,/^<svg /);
  else if(item.kind==='mermaid')assert.match(item.source,/^(?:flowchart|sequenceDiagram|gantt|stateDiagram-v2|classDiagram|erDiagram|mindmap|timeline)\b/);
  else assert.equal(createExistingBlock(item.kind,item.source).kind,item.kind);
 }
 assert.deepEqual(totals,{echarts:22,graph:2,mermaid:8,svg:4,dashboard:2,'qingyue-ui':2});
});
