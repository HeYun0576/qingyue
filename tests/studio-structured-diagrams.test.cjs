const test=require('node:test');
const assert=require('node:assert/strict');
const charts=require('../src/studio/rich-examples.json').filter(x=>x.kind==='mermaid');
const {parseStructuredDiagram,structuredDiagramText}=require('../src/studio/diagram-model.mjs');
const {parseExtraDiagram,writeExtraDiagram}=require('../src/studio/diagram-extra.mjs');
test('all eight built-in Mermaid diagrams have structurally editable, round-trippable models',()=>{
 assert.equal(charts.length,8);
 for(const item of charts){
  const basic=parseStructuredDiagram(item.source);
  if(basic)assert.deepEqual(parseStructuredDiagram(structuredDiagramText(basic)),basic,item.id);
  else{
   const extra=parseExtraDiagram(item.source);assert.ok(extra,item.id);
   assert.deepEqual(parseExtraDiagram(writeExtraDiagram(extra)),extra,item.id);
  }
 }
});
test('flowchart edits connect new nodes and reject broken links or unsafe labels without altering input',()=>{
 const d=parseStructuredDiagram(charts[0].source);
 d.nodes.push({id:'StudioReview',label:'人工复核',shape:'decision'});
 d.edges.push({from:'A',to:'StudioReview',style:'-.->',label:'需要复核'});
 const rendered=structuredDiagramText(d);assert.match(rendered,/StudioReview\{"人工复核"\}/);
 assert.equal(parseStructuredDiagram(rendered).edges.at(-1).to,'StudioReview');
 d.edges.at(-1).to='unknown';assert.throws(()=>structuredDiagramText(d),/有效的连线/);
 d.edges.pop();d.nodes.at(-1).label='<img src=x>';assert.throws(()=>structuredDiagramText(d),/安全的单行文字/);
 assert.equal(parseStructuredDiagram('flowchart TD\n subgraph one\n A --> B\n end'),null);
});
test('state, class and task relationships reject invalid references',()=>{
 const gantt=parseExtraDiagram(charts.find(x=>x.id==='mermaid-28').source);
 gantt.rows.find(x=>x.type==='task').values.start='after nope';
 assert.throws(()=>writeExtraDiagram(gantt),/依赖任务不存在/);
 const klass=parseExtraDiagram(charts.find(x=>x.id==='mermaid-30').source);
 klass.rows.find(x=>x.type==='member').values.owner='DoesNotExist';
 assert.throws(()=>writeExtraDiagram(klass),/选择已存在/);
});
