const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createStudioAssetStore,validateImage}=require('../electron/studio-assets.cjs');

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

test('Studio SVG imports preserve local gradients, masks and decoded fragment references',()=>{
 const source='<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80"><defs><linearGradient id="gradient"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#123456"/></linearGradient><mask id="visible"><rect width="80" height="80" fill="#fff"/></mask></defs><rect width="80" height="80" fill="url(&#35;gradient)" mask="url( #visible )"/></svg>';
 assert.equal(validateImage(Buffer.from(source),'gradient.svg'),'image/svg+xml');
 assert.equal(validateImage(Buffer.from('<?xml version="1.0" encoding="UTF-8"?>'+source),'gradient.svg'),'image/svg+xml');
});

test('Studio SVG imports reject active content, external resources and XML or CSS obfuscation',()=>{
 const wrapped=content=>'<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80">'+content+'</svg>';
 const cases=[
  wrapped('<script>alert(1)</script>'),
  wrapped('<s:script xmlns:s="http://www.w3.org/2000/svg">alert(1)</s:script>'),
  wrapped('<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">HTML</div></foreignObject>'),
  wrapped('<style>@import "https://example.invalid/style.css";</style>'),
  wrapped('<rect style="fill:url(https://example.invalid/image)"/>'),
  wrapped('<rect onload="alert(1)"/>'),
  wrapped('<image href="https://example.invalid/image.png"/>'),
  wrapped('<use xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="file:///image.svg#item"/>'),
  wrapped('<animate attributeName="href" values="https://example.invalid/image"/>'),
  wrapped('<rect fill="url(https://example.invalid/image)"/>'),
  wrapped('<rect fill="u&#114;l(https://example.invalid/image)"/>'),
  wrapped('<rect fill="u\\72l(https://example.invalid/image)"/>'),
  wrapped('<rect fill="url(#safe) url(https://example.invalid/image)"/>'),
  wrapped('<g xml:base="https://example.invalid/"><rect fill="url(#paint)"/></g>'),
  '<?xml-stylesheet href="https://example.invalid/style.css" type="text/css"?>'+wrapped(''),
  '<!DOCTYPE svg SYSTEM "https://example.invalid/svg.dtd">'+wrapped(''),
  '<!DOCTYPE svg [<!ENTITY external SYSTEM "file:///secret">]>'+wrapped('<text>&external;</text>'),
  '<html><!-- <svg> --></html>',
  '<svg xmlns="https://example.invalid/fake-svg"/>',
  '<svg><g></svg>',
  '<svg/><svg/>',
 ];
 for(const source of cases)assert.throws(()=>validateImage(Buffer.from(source),'unsafe.svg'),/不安全/,source);
 assert.throws(()=>validateImage(Buffer.from([60,115,118,103,62,0xc0,0xaf,60,47,115,118,103,62]),'invalid.svg'),/不安全/);
});

test('Studio SVG imports bound XML depth and element count',()=>{
 assert.throws(()=>validateImage(Buffer.from('<svg>'+'<g>'.repeat(64)+'</g>'.repeat(64)+'</svg>'),'deep.svg'),/不安全/);
 assert.throws(()=>validateImage(Buffer.from('<svg>'+'<path/>'.repeat(50000)+'</svg>'),'wide.svg'),/不安全/);
});

test('Studio asset index preserves concurrent imports and deletion',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'qingyue-assets-concurrent-'));
 const store=createStudioAssetStore(()=>path.join(root,'user-data'),{read:async value=>value});
 try{
  const sources=await Promise.all([1,2,3].map(async value=>{const source=path.join(root,value+'.svg');await fs.writeFile(source,'<svg xmlns="http://www.w3.org/2000/svg"><circle r="'+value+'"/></svg>');return source;}));
  const [first,second]=await Promise.all(sources.slice(0,2).map(source=>store.importFile(source)));
  assert.equal((await store.list()).length,2);
  const [,third]=await Promise.all([store.remove(first.id),store.importFile(sources[2])]);
  assert.deepEqual(new Set((await store.list()).map(item=>item.id)),new Set([second.id,third.id]));
  assert.equal((await store.read(second.id)).id,second.id);
  assert.equal((await store.read(third.id)).id,third.id);
  // A failed operation must not poison the serialized mutation queue.
  await assert.rejects(()=>store.importFile(path.join(root,'missing.svg')),/ENOENT/);
  assert.equal(await store.remove(second.id),true);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('Studio JPEG reimports retain one storage path across extension aliases and delete it completely',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'qingyue-assets-jpeg-'));
 const jpeg=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AL+AD//Z','base64');
 try{
  for(const [originalExtension,renamedExtension] of [['.jpg','.jpeg'],['.jpeg','.jpg']]){
   const userData=path.join(root,'data'+originalExtension),store=createStudioAssetStore(()=>userData,{read:async value=>value});
   const firstPath=path.join(root,'a'+originalExtension),secondPath=path.join(root,'b'+renamedExtension);
   await fs.writeFile(firstPath,jpeg);await fs.writeFile(secondPath,jpeg);
   const first=await store.importFile(firstPath),second=await store.importFile(secondPath);
   assert.equal(second.id,first.id);assert.equal(second.name,path.basename(secondPath));assert.equal(second.createdAt,first.createdAt);
   assert.deepEqual(await store.list(),[second]);
   const directory=path.join(userData,'studio-assets',first.id.slice(0,2));
   assert.deepEqual(await fs.readdir(directory),[first.id+originalExtension],'identical bytes keep their existing file location');
   assert.deepEqual(Buffer.from((await store.read(second.id)).bytes),jpeg);
   assert.equal(await store.remove(second.id),true);
   assert.deepEqual(await fs.readdir(directory),[],'deletion leaves no orphaned alternate extension');
   assert.deepEqual(await store.list(),[]);
  }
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
