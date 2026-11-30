const test=require('node:test'),assert=require('node:assert/strict'),MarkdownIt=require('markdown-it');
const md=new MarkdownIt({linkify:true});const fence=String.fromCharCode(96).repeat(3);
test('preflight reports exact source positions without network access',async()=>{
  const {checkPublication}=await import('../src/studio/publication-check.mjs');
  const id='qy-image-'+'a'.repeat(64);
  const source=['# H','### Jump','[missing](#not-found)','![remote](https://example.invalid/x.png)','![missing]['+id+']',fence+'echarts','{"series":[{"type":"unsupported"}]}',fence,fence+'json','{}'].join('\n\n');
  const issues=checkPublication(source,md.parse(source,{}),{assetIds:[]});
  assert.ok(issues.some(i=>i.code==='heading-level'&&i.line===3));
  assert.ok(issues.some(i=>i.code==='remote-image'));
  assert.ok(issues.some(i=>i.code==='asset-missing'&&i.severity==='error'));
  assert.ok(issues.some(i=>i.code==='rich-invalid'));
  assert.ok(issues.some(i=>i.code==='unclosed-fence'));
});
test('valid rich document passes structural checks',async()=>{
  const {checkPublication}=await import('../src/studio/publication-check.mjs');
  const source=['# Report','## Data',fence+'echarts','{"series":[{"type":"bar","data":[1]}]}',fence].join('\n\n');
  assert.deepEqual(checkPublication(source,md.parse(source,{})),[]);
});

test('managed image examples in code or escaped text are not reported as missing assets',async()=>{
  const {checkPublication}=await import('../src/studio/publication-check.mjs');
  const id='qy-image-'+'a'.repeat(64),ticks=String.fromCharCode(96);
  const source='# Report\n\n'+ticks+'![example]['+id+']'+ticks+'\n\n\\![literal]['+id+']';
  assert.ok(!checkPublication(source,md.parse(source,{})).some(i=>i.code==='asset-missing'));
});
