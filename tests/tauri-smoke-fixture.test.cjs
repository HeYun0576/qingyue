const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {buildFixture,writeFixture,LOCAL_IMAGES}=require('../scripts/tauri-smoke-fixture.cjs');
const demo=fs.readFileSync(path.join(__dirname,'..','docs','2.0-demo.md'),'utf8').replace(/\r\n?/g,'\n');
test('Windows smoke fixture renders both local images and search text with LF, CRLF or mixed newlines',async()=>{
 const {splitEmbeddedAssets}=await import('../electron/embedded-assets.mjs');
 const md=new (require('markdown-it'))();
 const original=splitEmbeddedAssets(demo);
 for(const source of [demo,demo.replace(/\n/g,'\r\n'),demo.replace(/\n/g,(_,i)=>i%2?'\r\n':'\n')]){
  const parsed=splitEmbeddedAssets(buildFixture(source).text);
  assert.deepEqual([...parsed.assets],[...original.assets]);
  assert.equal((parsed.body.match(/\balpha\b/gi)||[]).length,3);
  const html=md.render(parsed.body);
  for(const [alt]of LOCAL_IMAGES)assert.ok(html.includes('alt="'+alt+'"'),'Markdown renderer lost '+alt);
  assert.ok(html.includes('Alpha <strong>BETA</strong> alpha'));
 }
});
test('incomplete smoke fixture fails immediately',()=>{
 assert.throws(()=>buildFixture('# Missing trailer\r\n\r\nHello'),/missing embedded asset trailer/i);
 assert.throws(()=>buildFixture(demo.replace('<!-- /qingyue:assets -->','')),/missing terminal asset marker/i);
});
test('fixture writes actual image files with Unicode and space-containing paths',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qy-fixture-test-'));
 try{const file=writeFixture(dir,demo.replace(/\n/g,'\r\n'));assert.equal(fs.readFileSync(file,'utf8'),buildFixture(demo).text);
 for(const [,relative]of LOCAL_IMAGES)assert.deepEqual(fs.readFileSync(path.join(dir,relative)),buildFixture(demo).bytes);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
