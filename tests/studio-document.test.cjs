const test=require('node:test'),assert=require('node:assert/strict'),MarkdownIt=require('markdown-it');
const md=new MarkdownIt();const parse=s=>md.parse(s,{});
const load=()=>import('../src/studio/document-layout.mjs');
const fence=String.fromCharCode(96).repeat(3);
test('draft reorder, replace, insert and delete preserve other Markdown blocks',async()=>{
  const {scanDocument,arrangeDocument}=await load();
  const original='# A\n\n正文一\n\n## B\n\n'+fence+'echarts\n{"series":[{"type":"bar","data":[1]}]}\n'+fence+'\n\n尾部\n';
  const cards=scanDocument(original,parse);assert.equal(cards.length,5);
  const moved=arrangeDocument(original,parse,{type:'move',index:3,to:1});assert.equal(scanDocument(moved.source,parse)[1].raw,cards[3].raw);
  assert.ok(moved.source.includes('正文一'));
  const updated=arrangeDocument(moved.source,parse,{type:'replace',index:2,snippet:'新正文'});assert.ok(updated.source.includes('新正文'));assert.ok(!updated.source.includes('正文一'));
  const inserted=arrangeDocument(updated.source,parse,{type:'insert',index:2,snippet:'## 新章\n\n新内容'});assert.equal(scanDocument(inserted.source,parse).length,7);
  const deleted=arrangeDocument(inserted.source,parse,{type:'delete',index:3});assert.equal(scanDocument(deleted.source,parse).length,6);
});
test('unmapped reference definitions and unclosed fences cannot be crossed or overwritten',async()=>{
  const {scanDocument,arrangeDocument}=await load();
  const source='# A\n\n[ref]: https://example.com\n\n[text][ref]\n\n'+fence+'json\n{}';
  const cards=scanDocument(source,parse);assert.ok(cards.some(c=>c.kind==='protected'));assert.equal(cards.at(-1).movable,false);
  assert.throws(()=>arrangeDocument(source,parse,{type:'move',index:0,to:2}));
  assert.throws(()=>arrangeDocument(source,parse,{type:'insert',index:null,snippet:'新增正文'}));
  assert.throws(()=>arrangeDocument(source,parse,{type:'delete',index:cards.length-1}));
});
test('three report templates and component library parse and insert without private format',async()=>{
  const {DOCUMENT_TEMPLATES,BLOCK_TEMPLATES,arrangeDocument,scanDocument}=await load();
  for(const template of [...DOCUMENT_TEMPLATES,...BLOCK_TEMPLATES]){
    const result=arrangeDocument('',parse,{type:'insert',index:null,snippet:template.body});assert.ok(scanDocument(result.source,parse).length);
  }
});
test('candidate validation rejects over-limit rich blocks',async()=>{
  const {arrangeDocument}=await load();
  const rich=fence+'dashboard\n{"metrics":[{"label":"x","value":1}]}\n'+fence;
  assert.throws(()=>arrangeDocument(Array.from({length:32},()=>rich).join('\n\n'),parse,{type:'insert',index:null,snippet:rich}));
});
