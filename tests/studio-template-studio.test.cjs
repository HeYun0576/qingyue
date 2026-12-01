const test=require('node:test');
const assert=require('node:assert/strict');
const MarkdownIt=require('markdown-it');
const md=new MarkdownIt({html:false});
test('document template catalog offers complete, categorized standard documents',async()=>{
 const {DOCUMENT_TEMPLATES,TEMPLATE_CATEGORIES,BLOCK_TEMPLATES,scanDocument}=await import('../src/studio/document-layout.mjs');
 assert.ok(DOCUMENT_TEMPLATES.length>=9);
 assert.ok(TEMPLATE_CATEGORIES.length>=6);
 assert.equal(new Set(DOCUMENT_TEMPLATES.map(item=>item.id)).size,DOCUMENT_TEMPLATES.length);
 for(const item of DOCUMENT_TEMPLATES){
  assert.ok(item.body.startsWith('# '),item.id);
  assert.ok(item.structure.length>=4,item.id);
  assert.ok(scanDocument(item.body,source=>md.parse(source)).length>=4,item.id);
  assert.ok(md.parse(item.body).length>0,item.id);
 }
 assert.ok(BLOCK_TEMPLATES.length>=25);
 assert.equal(new Set(BLOCK_TEMPLATES.map(item=>item.id)).size,BLOCK_TEMPLATES.length);
 for(const block of BLOCK_TEMPLATES){assert.ok(block.name&&block.category&&block.description&&block.body.trim());assert.ok(md.parse(block.body).length>0);}
});
