const test=require('node:test');
const assert=require('node:assert/strict');
const {validateImage}=require('../electron/studio-assets.cjs');
test('Studio built-in visual asset library provides searchable local SVG collections',async()=>{
 const {BUILTIN_ASSETS,ASSET_CATEGORIES,assetSvgDataUri}=await import('../src/studio/asset-library.mjs');
 assert.ok(BUILTIN_ASSETS.length>=50);
 assert.equal(new Set(BUILTIN_ASSETS.map(item=>item.id)).size,BUILTIN_ASSETS.length);
 for(const category of ['图标','插画','背景','图解'])assert.ok(ASSET_CATEGORIES.includes(category));
 for(const item of BUILTIN_ASSETS){
  assert.ok(item.name&&item.description&&item.category&&item.tags.length);
  assert.match(item.svg,/^<svg\b/);
  assert.equal(validateImage(Buffer.from(item.svg),item.id+'.svg'),'image/svg+xml');
  assert.ok(assetSvgDataUri(item).startsWith('data:image/svg+xml'));
 }
});
