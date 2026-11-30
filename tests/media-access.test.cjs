const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createMediaAccess}=require('../electron/media-access.cjs');
test('local media is restricted to authorized document folders and selected media',async()=>{
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'qy-media-'));
  try {
    const doc=path.join(base,'docs'),outside=path.join(base,'outside');
    await fs.mkdir(doc);await fs.mkdir(outside);
    const image=path.join(doc,'test.png'),secret=path.join(outside,'secret.png'),text=path.join(doc,'secret.txt');
    for(const name of [image,secret,text])await fs.writeFile(name,'test');
    const access=createMediaAccess();
    const url=file=>'qingyue-file://asset/'+encodeURIComponent(file);
    await assert.rejects(access.resolve(url(image)));
    await access.allowDocument(path.join(doc,'readme.md'));
    assert.equal(await access.resolve(url(image)),await fs.realpath(image));
    await assert.rejects(access.resolve(url(secret)));
    await assert.rejects(access.resolve(url(text)));
    await assert.rejects(access.resolve(url(image),'POST'));
    await assert.rejects(access.resolve(url(image).replace('://asset/','://other/')));
    await fs.symlink(outside,path.join(doc,'escape'),process.platform==='win32'?'junction':'dir');
    await assert.rejects(access.resolve(url(path.join(doc,'escape','secret.png'))));
    await access.allowMedia(secret);
    assert.equal(await access.resolve(url(secret)),await fs.realpath(secret));
  } finally { await fs.rm(base,{recursive:true,force:true}); }
});
