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
test('visual boundary places new content after the entire styled chart, never inside its fence or hidden record',async()=>{
 const {resolveStudioAnchor,planStudioInsert}=await tools;
 const {changeWorkspaceBlock}=await import('../src/studio/workspace-blocks.mjs');
 const start='# 图表\n\n'+chart+'\n\n结尾\n';
 const sized=changeWorkspaceBlock(start,parse,{type:'style',line:3,width:58,align:'left',id:'0'.repeat(32)});
 const result=planStudioInsert(sized,parse,resolveStudioAnchor(sized,parse,3,false,true),'图注：测试。');
 assert.match(result.candidate,/qy-studio-width-v1-58-left\n\n图注：测试。\n\n结尾/);
 assert.equal(resolveStudioAnchor(sized,parse,4,false,true),null);
});

test('a reused template preserves two independently editable copies of its source scene',async()=>{
 const {resolveStudioAnchor,planStudioInsert}=await tools;
 const {encodeScene,sceneBindings}=require('../src/studio/scenes.mjs');
 const {mindMapSnapshot}=require('../src/studio/studio-spec.mjs');
 const data={layout:'fishbone',data:{text:'模板主题'},children:[{data:{text:'分支'},children:[]}]};
 const template=encodeScene('mindmap','qy-studio-scene-'+'a'.repeat(32),data,mindMapSnapshot(data).markdown).snippet;
 const source='# 已有正文\n\n以下保留。\n';
 const anchor=resolveStudioAnchor(source,parse,1);
 const one=planStudioInsert(source,parse,anchor,template).candidate;
 const two=planStudioInsert(one,parse,resolveStudioAnchor(one,parse,1),template).candidate;
 const bindings=sceneBindings(two,parse(two));
 assert.equal(bindings.length,2);assert.equal(new Set(bindings.map(s=>s.id)).size,2);
 assert.ok(bindings.every(s=>s.source.data.text==='模板主题'));
 assert.ok(two.endsWith('以下保留。\n'));
});

test('ordinary editing can append or insert after a chosen paragraph in long documents',async()=>{
 const {resolveStudioAnchor,planStudioInsert}=await tools;
 const source=Array.from({length:510},(_,i)=>'测试段落 '+(i+1)).join('\n\n');
 const appended=planStudioInsert(source,parse,{index:null,offset:source.length,label:'文档末尾'},'新增普通段落。');
 assert.equal(appended.candidate,source+'\n\n新增普通段落。\n');
 const anchored=planStudioInsert(source,parse,resolveStudioAnchor(source,parse,1003),'段落之间。');
 assert.match(anchored.candidate,/测试段落 502\n\n段落之间。\n{2,}测试段落 503/);
 const openFence=source+'\n\n~~~text\n未闭合代码';
 assert.throws(()=>planStudioInsert(openFence,parse,{index:null,offset:openFence.length,label:'文档末尾'},'不能插入代码块'),/结构/);
});
