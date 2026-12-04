const test=require('node:test');
const assert=require('node:assert/strict');
const examples=require('../src/studio/rich-examples.json');
const {parseStructuredDiagram,structuredDiagramText}=require('../src/studio/diagram-model.mjs');
const {parseExtraDiagram,writeExtraDiagram,appendExtraCanvasObject,appendExtraCanvasConnection}=require('../src/studio/diagram-extra.mjs');
const chart=i=>parseExtraDiagram(examples.find(x=>x.id==='mermaid-'+i).source);
const row=(d,key,value)=>d.rows.findIndex(r=>r.values[key]===value);
test('flowchart keeps the seven canvas presentation shapes roundtrip and rejects unknown subgraphs',()=>{
 const d=parseStructuredDiagram('flowchart LR\n A[one]\n B{two}\n C(three)\n D([four])\n E((five))\n F[[six]]\n G[(seven)]\n A --> G');
 assert.deepEqual(d.nodes.map(n=>n.shape),['rect','decision','round','stadium','circle','subroutine','database']);
 assert.deepEqual(parseStructuredDiagram(structuredDiagramText(d)),d);
 assert.equal(parseStructuredDiagram('flowchart LR\n subgraph s\n A --> B\n end'),null);
});
test('Gantt adds milestones and dependencies while rejecting cyclic and duplicate dependencies',()=>{
 let d=chart(28); const i=row(d,'id','a1'),j=row(d,'id','a2');
 assert.throws(()=>appendExtraCanvasConnection(d,j,i),/不能成环/);
 assert.throws(()=>appendExtraCanvasConnection(d,i,j),/已经连接/);
 d=parseExtraDiagram(appendExtraCanvasObject(d,'milestone',j));
 assert.equal(d.rows.at(-1).values.start,'after a2');assert.equal(d.rows.at(-1).values.flag,'milestone');
 const k=row(d,'id','b1');
 d=parseExtraDiagram(appendExtraCanvasConnection(d,k,j));assert.equal(d.rows[j].values.start,'after a1 b1');
 assert.equal(parseExtraDiagram('gantt\n dateFormat YYYY-MM-DD\n excludes weekends\n A: task, 2026-01-01, 1d'),null);
});
test('mind map anchored insert and moving a subtree preserve descendants and refuse root and cycles',()=>{
 let d=chart(32);const i=row(d,'text','阅读'),child=row(d,'text','主题与目录'),k=row(d,'text','图文');
 assert.throws(()=>appendExtraCanvasConnection(d,child,i),/子分支/);
 assert.throws(()=>appendExtraCanvasConnection(d,child,0),/中心节点/);
 d=parseExtraDiagram(appendExtraCanvasConnection(d,k,i));
 const result=row(d,'text','阅读');assert.equal(d.rows[result].values.depth,'2');assert.equal(d.rows[result+1].values.text,'主题与目录');assert.equal(d.rows[result+1].values.depth,'3');
 d=parseExtraDiagram(appendExtraCanvasObject(d,'branch',result+1));assert.equal(d.rows[result+2].values.depth,'4');
 const n=d.rows[result+2];n.values.shape='hexagon';d=parseExtraDiagram(writeExtraDiagram(d));assert.equal(d.rows[result+2].values.shape,'hexagon');
 assert.equal(parseExtraDiagram('mindmap\n root((Demo))\n   child)unknown('),null);
});
test('timeline adds one event to the selected period, not another equal-named one',()=>{
 const d=parseExtraDiagram('timeline\n 2026 : Same\n 2026 : Same');
 const after=parseExtraDiagram(appendExtraCanvasObject(d,'event-item',1));
 assert.equal(after.rows[0].values.events,'Same');assert.equal(after.rows[1].values.events,'Same ｜ 新事件');
});
test('classes and ER entities add editable owner-scoped members and typed relations',()=>{
 for(const [i,t,m,style] of [[30,'class','method','-->'],[31,'entity','field','||--o{']]){
  let d=chart(i);const first=d.rows.findIndex(r=>r.type==='block'),id=d.rows[first].values.id;
  d=parseExtraDiagram(appendExtraCanvasObject(d,m,first));assert.equal(d.rows.filter(r=>r.values.owner===id).at(-1).values.member,m==='method'?'method1':'field1');
  d=parseExtraDiagram(appendExtraCanvasObject(d,t));
  const next=d.rows.findLastIndex(r=>r.type==='block');
  d=parseExtraDiagram(appendExtraCanvasConnection(d,first,next));
  assert.equal(d.rows.at(-1).values.style,style);assert.equal(d.rows.at(-1).values.source,id);
 }
});
test('sequence preserves duplicate labels and ten declared line variants without flattening nested forms',()=>{
 const {sequenceStyles}=require('../src/studio/diagram-model.mjs');
 const source=['sequenceDiagram',' participant A as 同名',' participant B as 同名',...sequenceStyles.map(([style])=>' A'+style+'B: 相同消息')].join('\n');
 const d=parseStructuredDiagram(source);assert.ok(d);
 assert.equal(d.nodes.length,2);assert.equal(d.edges.length,10);
 assert.deepEqual(parseStructuredDiagram(structuredDiagramText(d)),d);
 assert.equal(parseStructuredDiagram('sequenceDiagram\n participant A\n loop Continued\n A->>A: Message\n end'),null);
});
