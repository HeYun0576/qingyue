const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createFileAccess}=require('../electron/file-access.cjs');
test('native grants distinguish selected files, project folders and save targets; sessions cannot grant access',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'qy-grants-')),profile=path.join(root,'profile'),project=path.join(root,'project'),secret=path.join(root,'secret.md');
 try{
  await fs.mkdir(project);const doc=path.join(project,'doc.md');await fs.writeFile(doc,'doc');await fs.writeFile(secret,'secret');
  const a=createFileAccess(()=>profile);
  await assert.rejects(a.read(secret));await assert.rejects(a.write(secret));await assert.rejects(a.folder(project));
  await a.selectedFile(doc);assert.equal(await a.read(doc),await fs.realpath(doc));await assert.rejects(a.write(doc));
  await a.opened(doc);assert.equal(await a.write(doc),await fs.realpath(doc));await assert.rejects(a.read(secret));
  const recovered=await a.recover({projectRoot:root,tabs:[{kind:'text',path:secret,dirty:true,content:'draft'}]},async()=>{});
  assert.equal(recovered.tabs[0].path,null);assert.equal(recovered.tabs[0].content,'draft');assert.equal(recovered.projectRoot,null);await assert.rejects(a.read(secret));
  const target=path.join(project,'out.md');await assert.rejects(a.write(target));await a.saveSelection(target);await fs.writeFile(await a.write(target),'output');await a.written(target,true);
  const b=createFileAccess(()=>profile);await b.restore();assert.equal(await b.read(doc),await fs.realpath(doc));assert.equal(await b.write(target),await fs.realpath(target));await assert.rejects(b.read(secret));
  await b.selectedFolder(project);const newFile=path.join(project,'new.md');await fs.writeFile(newFile,'new');assert.equal(await b.read(newFile),await fs.realpath(newFile));await assert.rejects(b.write(newFile));await assert.rejects(b.read(secret));
  await b.opened(newFile);await assert.rejects(b.write(newFile),'Reading a project file must not grant writes');
  const c=createFileAccess(()=>profile);await c.restore();assert.equal(await c.read(newFile),await fs.realpath(newFile));await assert.rejects(c.write(newFile),'Project reads must stay read-only after restart');
  await c.selectedFile(newFile);await c.opened(newFile);assert.equal(await c.write(newFile),await fs.realpath(newFile),'Explicitly selecting the same file still allows editing');
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
