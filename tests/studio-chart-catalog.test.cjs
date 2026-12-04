const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
const charts=require('../src/studio/rich-examples.json');
const src=fs.readFileSync(path.resolve(__dirname,'../src/studio/chart-catalog-preview.ts'),'utf8');
const exportsBox={};
vm.runInNewContext(ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:exportsBox});
const {chartPreview}=exportsBox;
test('all supported examples have distinct, deterministic and self-contained vector thumbnails',async()=>{
 const images=charts.map(item=>chartPreview(item.id));
 assert.equal(new Set(charts.map(item=>item.id)).size,charts.length);
 assert.equal(new Set(images).size,charts.length);
 for(const svg of images){
  assert.match(svg,/^<svg viewBox="0 0 124 66"[^>]*aria-hidden="true".*<\/svg>$/);
  assert.doesNotMatch(svg,/<(?:script|foreignObject|image)\b|\b(?:href|on\w+)=/i);
  assert.equal((svg.match(/<\/svg>/g)||[]).length,1);
 }
 const {STUDIO_CHARTS}=await import('../src/studio/workspace-insert.mjs');
 for(const [id] of STUDIO_CHARTS)assert.notEqual(chartPreview(id),chartPreview('missing'),'add thumbnail for '+id);
});
