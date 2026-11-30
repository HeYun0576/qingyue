const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {replaceFolder}=require('../electron/workspace.cjs');
const {writeVersioned}=require('../electron/file-revision.cjs');
async function fixture(fn){const d=await fs.mkdtemp(path.join(os.tmpdir(),'qy-hardening-'));try{await fn(d);}finally{await fs.rm(d,{recursive:true,force:true});}}
test('batch replacement preserves raw original bytes and refuses embedded scene records and binary files',()=>fixture(async d=>{
 const doc=path.join(d,'report.md'),scene=path.join(d,'scene.md'),binary=path.join(d,'image.png');
 const original=Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),Buffer.from('# old\r\n')]);
 await fs.writeFile(doc,original);await fs.writeFile(scene,'old\n\n[qy-studio-scene-'+'a'.repeat(32)+']: #qy-studio-scene-v1-YWJj');await fs.writeFile(binary,Buffer.from([0,111,108,100]));
 const result=await replaceFolder(d,'old','new');assert.deepEqual(result.changed,[doc]);assert.ok(result.skipped.some(s=>s.path===scene));assert.deepEqual(await fs.readFile(path.join(result.backupRoot,'report.md')),original);
 assert.match(await fs.readFile(doc,'utf8'),/new/);assert.match(await fs.readFile(scene,'utf8'),/^old/);assert.deepEqual(await fs.readFile(binary),Buffer.from([0,111,108,100]));
}));
test('a redirected backup directory cannot write outside the selected project',()=>fixture(async d=>{
 const root=path.join(d,'docs'),other=path.join(d,'outside');await fs.mkdir(root);await fs.mkdir(other);
 const file=path.join(root,'a.md');await fs.writeFile(file,'old');
 await fs.symlink(other,path.join(root,'.qingyue-backup'),process.platform==='win32'?'junction':'dir');
 const result=await replaceFolder(root,'old','new');assert.equal(result.changed.length,0);assert.ok(result.skipped.length);assert.equal(await fs.readFile(file,'utf8'),'old');assert.deepEqual(await fs.readdir(other),[]);
}));
test('unguarded writes refuse a directory or redirected destination',()=>fixture(async d=>{
 const target=path.join(d,'target.md'),link=path.join(d,'redirect');await fs.writeFile(target,'original');await fs.mkdir(link);
 await assert.rejects(writeVersioned(link,Buffer.from('changed')),/QY_FILE_CONFLICT/);assert.equal(await fs.readFile(target,'utf8'),'original');
}));
