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
  assert.ok(scanDocument(item.body,source=>md.parse(source,{})).length>=4,item.id);
  assert.ok(md.parse(item.body,{}).length>0,item.id);
 }
 assert.ok(BLOCK_TEMPLATES.length>=25);
 assert.equal(new Set(BLOCK_TEMPLATES.map(item=>item.id)).size,BLOCK_TEMPLATES.length);
 for(const block of BLOCK_TEMPLATES){assert.ok(block.name&&block.category&&block.description&&block.body.trim());assert.ok(md.parse(block.body,{}).length>0);}
});
test('template composition preserves indented code and keeps merged image resources at the end',async()=>{
 const {composeTemplateBlocks}=await import('../src/studio/document-layout.mjs');
 const {serializeEmbeddedAssets,splitEmbeddedAssets}=await import('../electron/embedded-assets.mjs');
 const id='qy-image-'+'a'.repeat(64),other='qy-image-'+'b'.repeat(64),uri='data:image/png;base64,YWJj';
 const imported=serializeEmbeddedAssets('# 图像文档\n\n![图片]['+id+']\n',new Map([[id,uri]]));
 const second=serializeEmbeddedAssets('![另一张图片]['+other+']\n',new Map([[other,uri]]));
 const composed=composeTemplateBlocks([{body:imported},{body:'    const sample = 1;\n'},{body:second},{body:'## 后续章节'}]);
 const restored=splitEmbeddedAssets(composed);
 assert.deepEqual(restored.assets,new Map([[id,uri],[other,uri]]));
 assert.ok(restored.body.endsWith('## 后续章节\n'));
 assert.ok(md.render(restored.body).includes('<pre><code>const sample = 1;\n</code></pre>'));
 assert.equal((composed.match(/<!-- qingyue:assets:v1 -->/g)||[]).length,1);
 const conflicting=serializeEmbeddedAssets('冲突',new Map([[id,'data:image/png;base64,ZGVm']]));
 assert.throws(()=>composeTemplateBlocks([{body:imported},{body:conflicting}]),/图片资源标识冲突/);
});
test('template composition leaves bound scene records and references intact',async()=>{
 const {composeTemplateBlocks}=await import('../src/studio/document-layout.mjs');
 const {encodeScene,sceneBindings}=await import('../src/studio/scenes.mjs');
 const {mindMapSnapshot}=await import('../src/studio/studio-spec.mjs');
 const scene={data:{text:'模板场景'},children:[{data:{text:'分支'},children:[]}]};
 const record=encodeScene('mindmap','qy-studio-scene-'+'a'.repeat(32),scene,mindMapSnapshot(scene).markdown);
 const source='# 源文档\n\n'+record.snippet+'\n\n[ref]: https://example.com\n\n[引用][ref]\n';
 const body=composeTemplateBlocks([{body:source},{body:'## 后续内容'}]);
 assert.equal(sceneBindings(body,md.parse(body,{})).length,1);
 assert.ok(md.render(body).includes('href="https://example.com"'));
 assert.ok(body.includes(record.definition));
});
