const test=require('node:test');const assert=require('node:assert/strict');const MarkdownIt=require('markdown-it');
const m=require('../src/studio/page-canvas-model.mjs');
const catalog=require('../src/studio/rich-examples.json');
const ref='[qy-studio-page-canvas-v1]: #qy-studio-page-canvas-v1-';
const item=(id,more={})=>({id,kind:'text',x:20,y:25,width:100,height:45,text:'画布中文',fill:'#dce7ff',...more});
const create=(...items)=>{const doc=m.newPageCanvas();doc.pages[0].items=items;return doc;};
test('canvas geometry and exact LF/CRLF/unfinished fence recovery; metadata is hidden in normal reading',()=>{
 const doc=create(item('a'));const md=new MarkdownIt();
 assert.deepEqual([doc.pages[0].title,doc.pages[0].width,doc.pages[0].height],['第 1 页',960,640]);
 for(const body of ['', '  ', '正文\r\n\r\n', '正文\n第二行  \n\n', '~~~text\n~~~', '~~~~markdown\r\n### 尾部围栏未关闭', 'first\rsecond\r~~~test\rkeep content']){
  const saved=m.serializePageCanvas(body,doc);
  assert.deepEqual(m.splitPageCanvas(saved),{body,canvas:doc});
  assert.doesNotMatch(md.render(saved),/qy-studio-page-canvas-v1/);
 }
 const encoded=m.serializePageCanvas('',doc);
 const fenced='~~~text\n'+encoded;assert.deepEqual(m.splitPageCanvas(fenced),{body:fenced,canvas:null});
 const bad='# 正文\n\n'+ref+'!';assert.equal(m.splitPageCanvas(bad).body,bad);assert.match(m.splitPageCanvas(bad).error,/原文已保留/);
 const dup=encoded+'\n\n'+encoded;assert.match(m.splitPageCanvas(dup).error,/多条画布记录/);
});
test('all 40 safe built-in visual chart sources survive legacy format; unsafe diagrams and quotas are rejected',()=>{
 const doc=create(...catalog.map(x=>item(x.id,{kind:'chart',chartKind:x.kind,chartSource:x.source})));
 assert.equal(doc.pages[0].items.length,40);
 assert.deepEqual(m.splitPageCanvas(m.serializePageCanvas('正文',doc)).canvas,doc);
 for(const kind of ['svg','mermaid','echarts']){
  const source=kind==='svg'?'<svg><rect onload="alert(1)"/></svg>':kind==='mermaid'?'flowchart LR\n A --> B\n click A "https://example.invalid"':'{"series":[{"type":"bar","link":"https://example.invalid"}]}';
  assert.throws(()=>m.validatePageCanvas(create(item('unsafe',{kind:'chart',chartKind:kind,chartSource:source}))));
 }
 assert.throws(()=>m.validatePageCanvas(create(item('a'),item('a'))),/重复/);
 assert.throws(()=>m.validatePageCanvas(create(item('x',{width:Infinity}))),/有限数字/);
 assert.throws(()=>m.validatePageCanvas(create(...Array.from({length:121},(_,i)=>item('c'+i)))),/120/);
});
test('shared metadata strips references’ canonical content and alignment is layout only',()=>{
 const a=item('a',{x:250,ref:{index:0,line:1,hash:'a'.repeat(16)}}),b=item('b',{x:20,ref:{index:1,line:3,hash:'b'.repeat(16)}});
 const input={...create(a,b),shared:true};
 const p=m.alignCanvasItems(input.pages[0],['a','b'],'left');
 assert.equal(p.items[0].x,20);assert.equal(p.items[1].x,20);
 for(const i of m.splitPageCanvas(m.serializePageCanvas('正文',input)).canvas.pages[0].items){assert.equal(i.text,'');assert.ok(i.ref);}
 assert.equal(a.x,250);
});
