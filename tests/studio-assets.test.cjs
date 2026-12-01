const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createStudioAssetStore}=require('../electron/studio-assets.cjs');

test('Studio asset store imports, reads, lists and removes a local image',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'qingyue-assets-'));
 const source=path.join(root,'pixel.png'),userData=path.join(root,'user-data');
 const png=Buffer.from([137,80,78,71,13,10,26,10,1,2,3,4]);
 await fs.writeFile(source,png);
 const store=createStudioAssetStore(()=>userData,{read:async value=>value});
 try{
  const item=await store.importFile(source);
  assert.equal(item.mimeType,'image/png');assert.equal(item.size,png.length);
  assert.equal((await store.list()).length,1);
  const loaded=await store.read(item.id);assert.deepEqual(Buffer.from(loaded.bytes),png);
  assert.equal(await store.remove(item.id),true);assert.equal((await store.list()).length,0);
  await assert.rejects(()=>store.read(item.id),/不存在/);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('Studio asset store rejects unsupported, mismatched and unsafe image files',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'qingyue-assets-invalid-'));
 const store=createStudioAssetStore(()=>path.join(root,'user-data'),{read:async value=>value});
 try{
  const fake=path.join(root,'fake.png');await fs.writeFile(fake,'not a png');
  await assert.rejects(()=>store.importFile(fake),/格式|内容/);
  const unsafe=path.join(root,'unsafe.svg');await fs.writeFile(unsafe,'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  await assert.rejects(()=>store.importFile(unsafe),/不安全/);
  await assert.rejects(()=>store.read('../index'),/编号无效/);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
