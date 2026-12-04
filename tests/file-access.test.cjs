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

const directoryLinkType=process.platform==='win32'?'junction':'dir';

test('linked files display the canonical target, cancel without grants and persist only an approved file',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'qy-linked-grants-')),profile=path.join(root,'profile'),project=path.join(root,'project'),outside=path.join(root,'outside');
 try{
  await fs.mkdir(project);await fs.mkdir(outside);
  const target=path.join(outside,'doc.md'),alias=path.join(project,'friendly-folder');await fs.writeFile(target,'outside document');await fs.symlink(outside,alias,directoryLinkType);
  const candidate=path.join(alias,'doc.md'),canonical=await fs.realpath(target),access=createFileAccess(()=>profile);
  await access.selectedFolder(project);
  const before=await fs.readFile(path.join(profile,'file-grants.json'),'utf8');
  let shown;
  assert.equal(await access.linkedFile(candidate,actual=>{shown=actual;return false;}),null);
  assert.equal(shown,canonical);assert.notEqual(shown,candidate);
  await assert.rejects(access.read(target),/未授权/);await assert.rejects(access.read(candidate),/未授权/);
  assert.equal(await fs.readFile(path.join(profile,'file-grants.json'),'utf8'),before,'cancellation must not alter persisted grants');
  assert.equal(await access.linkedFile(candidate,actual=>{assert.equal(actual,canonical);return true;}),canonical);
  assert.equal(await access.read(target),canonical);await assert.rejects(access.write(target),/未授权/);
  const restarted=createFileAccess(()=>profile);await restarted.restore();
  assert.equal(await restarted.linkedFile(candidate,()=>{throw Error('An authorized target must not prompt again');}),canonical);
  await assert.rejects(restarted.write(target),/未授权/,'link approval initially grants read access only');
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('linked project descendants keep folder read grants without becoming individually writable',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'qy-linked-project-')),profile=path.join(root,'profile'),project=path.join(root,'project');
 try{
  await fs.mkdir(project);const file=path.join(project,'doc.md');await fs.writeFile(file,'project document');
  const access=createFileAccess(()=>profile);await access.selectedFolder(project);
  assert.equal(await access.linkedFile(file,()=>{throw Error('Project descendant must not prompt');}),await fs.realpath(file));
  await access.opened(file);await assert.rejects(access.write(file),/未授权/);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(profile,'file-grants.json'),'utf8')).files,[]);
  const restarted=createFileAccess(()=>profile);await restarted.restore();
  assert.equal(await restarted.linkedFile(file,()=>{throw Error('Restored folder authority must not prompt');}),await fs.realpath(file));
  await restarted.opened(file);await assert.rejects(restarted.write(file),/未授权/);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('replacing the displayed canonical directory with a link during confirmation grants neither target',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'qy-linked-swap-')),profile=path.join(root,'profile'),targetDir=path.join(root,'shown'),replacementDir=path.join(root,'replacement'),retainedDir=path.join(root,'retained');
 try{
  await fs.mkdir(targetDir);await fs.mkdir(replacementDir);
  const target=path.join(targetDir,'doc.md'),replacement=path.join(replacementDir,'doc.md'),known=path.join(root,'known.md');
  await fs.writeFile(target,'shown content');await fs.writeFile(replacement,'unapproved content');await fs.writeFile(known,'existing grant');
  const access=createFileAccess(()=>profile);await access.selectedFile(known);
  const before=await fs.readFile(path.join(profile,'file-grants.json'),'utf8'),canonical=await fs.realpath(target);
  await assert.rejects(access.linkedFile(target,async actual=>{
   assert.equal(actual,canonical);await fs.rename(targetDir,retainedDir);await fs.symlink(replacementDir,targetDir,directoryLinkType);return true;
  }),/确认期间发生变化/);
  await assert.rejects(access.read(replacement),/未授权/);await assert.rejects(access.read(target),/未授权/);await assert.rejects(access.read(path.join(retainedDir,'doc.md')),/未授权/);
  assert.equal(await fs.readFile(path.join(profile,'file-grants.json'),'utf8'),before);
  const restarted=createFileAccess(()=>profile);await restarted.restore();
  assert.equal(await restarted.read(known),await fs.realpath(known));await assert.rejects(restarted.read(replacement),/未授权/);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('retargeting the original alias during confirmation cannot authorize its new destination',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'qy-linked-alias-')),profile=path.join(root,'profile'),shownDir=path.join(root,'shown'),otherDir=path.join(root,'other'),alias=path.join(root,'alias');
 try{
  await fs.mkdir(shownDir);await fs.mkdir(otherDir);
  const shown=path.join(shownDir,'doc.md'),other=path.join(otherDir,'doc.md');await fs.writeFile(shown,'approved');await fs.writeFile(other,'unapproved');await fs.symlink(shownDir,alias,directoryLinkType);
  const access=createFileAccess(()=>profile),canonical=await fs.realpath(shown);
  assert.equal(await access.linkedFile(path.join(alias,'doc.md'),async actual=>{
   assert.equal(actual,canonical);await fs.unlink(alias);await fs.symlink(otherDir,alias,directoryLinkType);return true;
  }),canonical);
  assert.equal(await access.read(shown),canonical);await assert.rejects(access.read(other),/未授权/);await assert.rejects(access.read(path.join(alias,'doc.md')),/未授权/);
  const restarted=createFileAccess(()=>profile);await restarted.restore();assert.equal(await restarted.read(shown),canonical);await assert.rejects(restarted.read(other),/未授权/);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
