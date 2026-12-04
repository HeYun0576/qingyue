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

test('asset is retained if removing its index entry fails, and a later removal preserves embedded copies',async(t)=>{
 const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
 const {createStudioAssetStore}=require('../electron/studio-assets.cjs');
 const {addEmbeddedAsset,serializeEmbeddedAssets,splitEmbeddedAssets}=await import('../electron/embedded-assets.mjs');
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'qy-asset-failed-remove-'));
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const source=path.join(root,'sample.png'),bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC0sAAAAASUVORK5CYII=','base64');
 await fs.writeFile(source,bytes);
 const make=()=>createStudioAssetStore(()=>root,{read:async p=>p});
 const store=make(),record=await store.importFile(source);
 const original=fs.rename,idx=path.join(root,'studio-assets','index.json');
 const uri='data:image/png;base64,'+bytes.toString('base64'),assets=new Map();
 const embeddedId='qy-image-'+record.id;addEmbeddedAsset(assets,embeddedId,uri);const markdown=serializeEmbeddedAssets('![sample]['+embeddedId+']',assets);
 const rename=t.mock.method(fs,'rename',async(from,to)=>{
  if(to===idx)throw Object.assign(new Error('fixture rename denied'),{code:'EPERM'});
  return original(from,to);
 });
 await assert.rejects(store.remove(record.id),{code:'EPERM'});
 rename.mock.restore();
 const reopened=make();assert.deepEqual(await reopened.list(),[record]);
 assert.deepEqual(Buffer.from((await reopened.read(record.id)).bytes),bytes);
 assert.deepEqual((await fs.readdir(path.dirname(idx))).filter(n=>n.endsWith('.tmp')),[]);
 assert.equal(await reopened.remove(record.id),true);
 assert.deepEqual(await make().list(),[]);
 await assert.rejects(make().read(record.id),/不存在/);
 assert.equal(splitEmbeddedAssets(markdown).assets.get(embeddedId),uri);
});
