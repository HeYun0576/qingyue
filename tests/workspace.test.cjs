const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { saveSession, loadSession, saveHistory, listHistory, readHistory, walk, searchFolder, replaceFolder } = require('../electron/workspace.cjs');

test('session and history survive round trips', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'qingyue-session-'));
  const session = { activeTabId: 'one', tabs: [{ id: 'one', name: 'notes.md', content: '# 草稿' }] };
  await saveSession(root, session);
  assert.deepEqual(await loadSession(root), session);
  await saveHistory(root, { identity: 'notes.md', name: 'notes.md', content: '# 第一版' });
  const items = await listHistory(root, 'notes.md');
  assert.equal(items.length, 1);
  assert.equal((await readHistory(root, 'notes.md', items[0].file)).content, '# 第一版');
});

test('folder tree, search and backup-first replacement work together', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'qingyue-project-'));
  await fs.mkdir(path.join(root, 'docs'));
  await fs.writeFile(path.join(root, 'docs', 'a.md'), '# 旧名称\n这里也有旧名称', 'utf8');
  await fs.writeFile(path.join(root, 'ignore.bin'), Buffer.from([0, 1, 2]));
  const tree = await walk(root);
  assert.ok(tree.items.some((item) => item.relative === path.join('docs', 'a.md')));
  assert.equal((await searchFolder(root, '旧名称')).length, 2);
  const result = await replaceFolder(root, '旧名称', '新名称');
  assert.equal(result.changed.length, 1);
  assert.match(await fs.readFile(path.join(root, 'docs', 'a.md'), 'utf8'), /新名称/);
  assert.equal(await fs.readFile(path.join(result.backupRoot, 'docs', 'a.md'), 'utf8'), '# 旧名称\n这里也有旧名称');
});

test('folder search includes Office names and delegates Office content extraction', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'qingyue-project-office-'));
  await fs.writeFile(path.join(root, '会议关键字.docx'), 'placeholder');
  const calls = [];
  const results = await searchFolder(root, '关键字', false, async (filePath) => {
    calls.push(filePath); return [{ officeKind: 'docx', line: 2, column: 1, preview: '正文关键字' }];
  });
  assert.equal(calls.length, 1);
  assert.ok(results.some((item) => item.matchKind === 'filename'));
  assert.ok(results.some((item) => item.matchKind === 'office'));
});

test('recovery and history preserve self-contained images and deduplicate repeated resources', async () => {
  const fs = require('node:fs/promises');
  const os = require('node:os');
  const path = require('node:path');
  const workspace = require('../electron/workspace.cjs');
  const { serializeEmbeddedAssets } = await import('../electron/embedded-assets.mjs');
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'qingyue-assets-test-'));
  try {
    const id='qy-image-'+'a'.repeat(64);
    const uri='data:image/png;base64,YWJj';
    const content=serializeEmbeddedAssets('![a]['+id+']',new Map([[id,uri]]));
    await workspace.saveSession(root,{tabs:[{name:'a.md',dirty:true,content},{name:'b.md',dirty:true,content}]});
    assert.equal((await workspace.loadSession(root)).tabs[1].content,content);
    assert.equal((await fs.readdir(path.join(root,'recovery','assets'))).length,1);
    await workspace.archiveSession(root);
    await workspace.saveSession(root,{tabs:[]});
    assert.equal((await workspace.loadArchivedSession(root)).tabs[0].content,content);
    await workspace.saveHistory(root,{identity:'a',name:'a.md',content});
    await workspace.saveHistory(root,{identity:'a',name:'a.md',content:content.replace('![a]','![b]')});
    const records=await workspace.listHistory(root,'a');
    assert.equal(records.length,2);
    assert.ok((await workspace.readHistory(root,'a',records[0].file)).content.includes(uri));
    const [historyDir]=await fs.readdir(path.join(root,'history'));
    assert.equal((await fs.readdir(path.join(root,'history',historyDir,'assets'))).length,1);
  } finally { await fs.rm(root,{recursive:true,force:true}); }
});

test('folder search finds each occurrence, includes late-line snippets, ignores embedded image bytes and replacement preserves assets',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'qy-search-assets-'));
  try {
    const {serializeEmbeddedAssets}=await import('../electron/embedded-assets.mjs');
    const id='qy-image-'+'a'.repeat(64),uri='data:image/png;base64,'+'QUJD'.repeat(600000);
    const body='# Search\n'+'x'.repeat(300)+' Target target\n![pic]['+id+']';
    const content=serializeEmbeddedAssets(body,new Map([[id,uri]]));
    const file=path.join(root,'example.md');await fs.writeFile(file,content,'utf8');
    const hits=await searchFolder(root,'target');
    assert.equal(hits.length,2);assert.equal(hits[0].column,302);assert.match(hits[0].preview,/Target/);
    assert.equal((await searchFolder(root,'QUJD')).length,0);
    await replaceFolder(root,'target','$&');
    const updated=await fs.readFile(file,'utf8');
    assert.ok(updated.includes('$& $&'));assert.ok(updated.endsWith(content.slice(body.length)));
  }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('ordered recovery saves and archive retain each completed snapshot and its images',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'qy-recovery-queue-'));
 try{
  const {serializeEmbeddedAssets}=await import('../electron/embedded-assets.mjs');
  const samples=Array.from({length:12},(_,i)=>{
   const id='qy-image-'+i.toString(16).repeat(64),uri='data:image/png;base64,'+Buffer.from('local-image-'+i).toString('base64');
   return {activeTabId:'draft-'+i,tabs:[{id:'draft-'+i,dirty:true,content:serializeEmbeddedAssets('# 草稿 '+i+'\n\n![图]['+id+']',new Map([[id,uri]]))}]};
  });
  const calls=samples.slice(0,6).map(x=>saveSession(root,x));
  calls.push(require('../electron/workspace.cjs').archiveSession(root));
  calls.push(...samples.slice(6).map(x=>saveSession(root,x)));
  const finalRead=loadSession(root);
  await Promise.all(calls);
  assert.deepEqual(await finalRead,samples[11]);
  assert.deepEqual(await require('../electron/workspace.cjs').loadArchivedSession(root),samples[5]);
  assert.equal((await fs.readdir(path.join(root,'recovery','assets'))).length,2);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('a save repairs a corrupted same-size image cache using the still-open document bytes',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'qy-recovery-repair-'));
 try{
  const {serializeEmbeddedAssets}=await import('../electron/embedded-assets.mjs');
  const id='qy-image-'+'a'.repeat(64),uri='data:image/png;base64,YWJj';
  const content=serializeEmbeddedAssets('![图]['+id+']',new Map([[id,uri]]));
  const draft={tabs:[{name:'a.md',content,dirty:true}]};
  await saveSession(root,draft);
  const dir=path.join(root,'recovery','assets'),[name]=await fs.readdir(dir),file=path.join(dir,name);
  const original=await fs.stat(file);
  await fs.writeFile(file,uri.replace('YWJj','ZVJj'));
  await fs.utimes(file,new Date(),new Date(original.mtimeMs+1000));
  assert.equal((await loadSession(root)).tabs[0].assetRecoveryWarning,true);
  await saveSession(root,draft);
  assert.deepEqual(await loadSession(root),draft);
  assert.equal(await fs.readFile(file,'utf8'),uri);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('history distinguishes empty from an unreadable history directory',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'qy-history-errors-'));
 try{
  assert.deepEqual(await listHistory(root,'a'),[]);
  await saveHistory(root,{identity:'a',name:'a.md',content:'# draft'});
  const [identity]=await fs.readdir(path.join(root,'history')),dir=path.join(root,'history',identity),[snapshot]=await fs.readdir(dir);
  await fs.writeFile(path.join(dir,snapshot),'invalid JSON');
  await assert.rejects(listHistory(root,'a'),/无法读取有效内容/);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('a damaged image cache does not discard other healthy images or draft text',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'qy-recovery-partial-'));
 try{
  const {serializeEmbeddedAssets,splitEmbeddedAssets}=await import('../electron/embedded-assets.mjs');
  const crypto=require('node:crypto'),broken='qy-image-'+'a'.repeat(64),intact='qy-image-'+'b'.repeat(64);
  const first='data:image/png;base64,YWJj',second='data:image/png;base64,ZGVm';
  const body='# 重要草稿\n\n![A]['+broken+']\n\n![B]['+intact+']';
  await saveSession(root,{tabs:[{content:serializeEmbeddedAssets(body,new Map([[broken,first],[intact,second]])),dirty:true}]});
  const name=crypto.createHash('sha256').update(first).digest('hex')+'.uri';
  await fs.unlink(path.join(root,'recovery','assets',name));
  const restored=(await loadSession(root)).tabs[0];
  assert.equal(restored.assetRecoveryWarning,true);
  const parsed=splitEmbeddedAssets(restored.content);
  assert.equal(parsed.body,body);assert.deepEqual([...parsed.assets],[[intact,second]]);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

for(const threshold of ['count','assets'])test('history retains a locked old snapshot and its image at the '+threshold+' limit',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'qy-history-prune-'));
 try{
  const {serializeEmbeddedAssets}=await import('../electron/embedded-assets.mjs');
  const identity='notes.md',name=identity,id='qy-image-'+'a'.repeat(64);
  const uri='data:image/png;base64,YWJj';
  const original=serializeEmbeddedAssets('original\n\n![图]['+id+']',new Map([[id,uri]]));
  await saveHistory(root,{identity,name,content:original});
  const [key]=await fs.readdir(path.join(root,'history')),dir=path.join(root,'history',key);
  const [old]=await listHistory(root,identity),oldFile=path.join(dir,old.file);
  const [image]=await fs.readdir(path.join(dir,'assets')),imageFile=path.join(dir,'assets',image);
  if(threshold==='count')for(let i=1;i<30;i++)await saveHistory(root,{identity,name,content:'edit '+i});
  const unlink=fs.unlink,stat=fs.stat;
  let locked=true,attempts=0;
  t.mock.method(fs,'unlink',async file=>{
   if(file===oldFile){attempts++;if(locked)throw Object.assign(new Error('fixture: snapshot in use'),{code:'EPERM'});}
   return unlink(file);
  });
  // Simulate the budget without allocating 96 MiB. Metadata and image reads
  // still use the normal filesystem and the actual image bytes.
  if(threshold==='assets')t.mock.method(fs,'stat',async (file,...args)=>{
   const st=await stat(file,...args);
   return file===imageFile?{size:97*1024*1024}:st;
  });
  await saveHistory(root,{identity,name,content:'last'});
  assert.equal(attempts,1);
  const list=await listHistory(root,identity);
  assert.ok(list.some(item=>item.file===old.file));
  assert.equal((await readHistory(root,identity,old.file)).content,original);
  assert.equal((await readHistory(root,identity,list[0].file)).content,'last');
  locked=false;
  await saveHistory(root,{identity,name,content:'retry'});
  assert.equal(attempts,2);
  assert.ok(!(await listHistory(root,identity)).some(item=>item.file===old.file));
  await assert.rejects(fs.access(imageFile),{code:'ENOENT'});
  assert.equal((await listHistory(root,identity)).length,threshold==='count'?30:2);
 }finally{t.mock.restoreAll();await fs.rm(root,{recursive:true,force:true});}
});

test('history does not collect images while a retained manifest cannot be read',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'qy-history-prune-read-'));
 try{
  const {serializeEmbeddedAssets}=await import('../electron/embedded-assets.mjs');
  const identity='notes.md',id='qy-image-'+'b'.repeat(64),uri='data:image/png;base64,ZGVm';
  const original=serializeEmbeddedAssets('![图]['+id+']',new Map([[id,uri]]));
  await saveHistory(root,{identity,name:identity,content:original});
  const [key]=await fs.readdir(path.join(root,'history')),dir=path.join(root,'history',key);
  const [old]=await listHistory(root,identity);
  const locked=path.join(dir,old.file),readFile=fs.readFile;
  t.mock.method(fs,'readFile',async (file,...args)=>{
   if(file===locked)throw Object.assign(new Error('fixture: manifest temporarily unreadable'),{code:'EPERM'});
   return readFile(file,...args);
  });
  await saveHistory(root,{identity,name:identity,content:'new revision'});
  t.mock.restoreAll();
  assert.equal((await readHistory(root,identity,old.file)).content,original);
 }finally{t.mock.restoreAll();await fs.rm(root,{recursive:true,force:true});}
});
