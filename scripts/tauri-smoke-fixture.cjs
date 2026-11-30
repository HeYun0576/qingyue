// Shared deterministic Windows fixture; normalize generated test text, never user documents.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const START='<!-- qingyue:assets:v1 -->',END='<!-- /qingyue:assets -->';
const LOCAL_IMAGES=[['Local image','relative.png'],['Unicode local image','图像 目录/图像.png']];
function buildFixture(original){
 const source=original.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
 const offset=source.indexOf('\n\n'+START+'\n\n');
 assert.ok(offset>=0,'Smoke fixture missing embedded asset trailer separator');
 assert.equal(source.indexOf(START),source.lastIndexOf(START),'Duplicate asset marker');
 assert.ok(source.trimEnd().endsWith(END),'Smoke fixture missing terminal asset marker');
 const body=source.slice(0,offset),trailer=source.slice(offset);
 const headingEnd=body.indexOf('\n\n');
 assert.ok(headingEnd>0,'Smoke fixture missing first heading separator');
 const png=trailer.match(/data:image\/png;base64,([A-Za-z0-9+/]+={0,2})/)?.[1];
 assert.ok(png,'Smoke fixture missing PNG');
 const links=LOCAL_IMAGES.map(([alt,ref])=>'!['+alt+'](<'+ref+'>)').join('\n\n');
 const text=body.slice(0,headingEnd)+'\n\nAlpha **BETA** alpha'+body.slice(headingEnd)+'\n\nalpha final\n\n'+links+trailer;
 assert.equal((text.slice(0,text.indexOf(START)).match(/\balpha\b/gi)||[]).length,3,'Fixture requires exactly three search hits');
 for(const [alt,ref]of LOCAL_IMAGES)assert.ok(text.includes('!['+alt+'](<'+ref+'>)'),'Fixture missing '+alt);
 assert.ok(text.endsWith(trailer),'Embedded resource trailer changed');
 const bytes=Buffer.from(png,'base64');
 assert.deepEqual([...bytes.subarray(0,8)],[137,80,78,71,13,10,26,10],'Invalid PNG signature');
 return {text,bytes,images:LOCAL_IMAGES};
}
function writeFixture(directory,source){
 const fixture=buildFixture(source);fs.mkdirSync(directory,{recursive:true});
 for(const [,relative]of fixture.images){const file=path.join(directory,relative);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,fixture.bytes);}
 const file=path.join(directory,'demo.md');fs.writeFileSync(file,fixture.text,'utf8');
 assert.equal(fs.readFileSync(file,'utf8'),fixture.text,'Fixture write verification failed');
 console.log(JSON.stringify({fixture:'rich-markdown',localImages:fixture.images.length,searchHits:3,sourceHadCRLF:source.includes('\r\n'),generatedBytes:Buffer.byteLength(fixture.text)}));
 return file;
}
module.exports={buildFixture,writeFixture,LOCAL_IMAGES};
