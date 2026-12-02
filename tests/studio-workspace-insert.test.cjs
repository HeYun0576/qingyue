const {test}=require('node:test');
const assert=require('node:assert/strict');
const md=new (require('markdown-it'))();
const parse=source=>md.parse(source,{});
const tools=import('../src/studio/workspace-insert.mjs');
const fence=String.fromCharCode(96).repeat(3);
const chart=fence+'echarts\n{"title":"regression"}\n'+fence;
const original='# 周报\n\n相同检索词，上方\n\n相同检索词，下方\n';
test('workspace plans one byte-preserving insertion between existing paragraphs',async()=>{
 const {resolveStudioAnchor,planStudioInsert}=await tools;
 const anchor=resolveStudioAnchor(original,parse,3);
 assert.equal(anchor.offset,original.indexOf('\n\n相同检索词，下方'));
 const result=planStudioInsert(original,parse,anchor,chart);
 assert.equal(result.line,5);
 assert.equal(result.candidate.slice(0,result.start)+result.candidate.slice(result.caret),original);
 assert.match(result.candidate,/上方\s+`{3}echarts[\s\S]+下方/);
});
test('workspace supports the first boundary and an empty draft',async()=>{
 const {resolveStudioAnchor,planStudioInsert}=await tools;
 for(const [source,before] of [[original,true],['',false]]){
  const result=planStudioInsert(source,parse,resolveStudioAnchor(source,parse,1,before),chart);
  assert.ok(result.candidate.startsWith(chart));
  assert.equal(result.line,1);
 }
});
test('workspace rejects fenced content and a stale/forged offset without appending',async()=>{
 const {resolveStudioAnchor,planStudioInsert}=await tools;
 assert.equal(resolveStudioAnchor('# H\n\n'+fence+'text\ninside\n'+fence+'\n',parse,4),null);
 assert.equal(resolveStudioAnchor('- item\n\n  '+fence+'text\n  inside\n  '+fence+'\n',parse,4),null);
 const anchor=resolveStudioAnchor(original,parse,3);
 assert.throws(()=>planStudioInsert(original,parse,{...anchor,offset:2},chart),/无法在原位置/);
});
test('workspace keeps the per-document chart cap at a middle insertion',async()=>{
 const {resolveStudioAnchor,planStudioInsert}=await tools;
 const full=original+'\n'+Array(32).fill(chart).join('\n\n');
 assert.throws(()=>planStudioInsert(full,parse,resolveStudioAnchor(full,parse,3),chart),/32/);
});
