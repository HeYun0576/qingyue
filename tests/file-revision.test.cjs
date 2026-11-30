const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {digest,writeVersioned}=require('../electron/file-revision.cjs');
async function fixture(fn){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'qy-revision-'));try{await fn(path.join(dir,'doc.md'),dir);}finally{await fs.rm(dir,{recursive:true,force:true});}}
test('raw byte revision rejects external same-size edits even if timestamp restored',()=>fixture(async(file,dir)=>{
  await fs.writeFile(file,'old');const old=digest(Buffer.from('old')),st=await fs.stat(file);
  await fs.writeFile(file,'new');await fs.utimes(file,st.atime,st.mtime);
  await assert.rejects(writeVersioned(file,Buffer.from('bad'),old),/QY_FILE_CONFLICT/);
  assert.equal(await fs.readFile(file,'utf8'),'new');assert.deepEqual(await fs.readdir(dir),['doc.md']);
  const result=await writeVersioned(file,Buffer.from('safe'),digest(Buffer.from('new')));
  assert.equal(result.revision,digest(Buffer.from('safe')));assert.equal(await fs.readFile(file,'utf8'),'safe');
}));
test('missing original cannot be silently recreated by guarded save',()=>fixture(async(file,dir)=>{
  await assert.rejects(writeVersioned(file,Buffer.from('bad'),digest(Buffer.from('old'))),/QY_FILE_CONFLICT/);
  assert.deepEqual(await fs.readdir(dir),[]);
  await writeVersioned(file,Buffer.from('new'));assert.equal(await fs.readFile(file,'utf8'),'new');
}));
test('in-process simultaneous saves on one revision allow only one winner',()=>fixture(async(file)=>{
  await fs.writeFile(file,'old');const old=digest(Buffer.from('old'));
  const results=await Promise.allSettled([writeVersioned(file,Buffer.from('a'),old),writeVersioned(file,Buffer.from('b'),old)]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  assert.match(String(results.find(x=>x.status==='rejected').reason),/QY_FILE_CONFLICT/);
  assert.equal(await fs.readFile(file,'utf8'),'a');
}));
