const test=require('node:test'),assert=require('node:assert/strict'),MarkdownIt=require('markdown-it');
const md=new MarkdownIt({linkify:true});const fence=String.fromCharCode(96).repeat(3);
test('preflight reports exact source positions without network access',async()=>{
  const {checkPublication}=await import('../src/studio/publication-check.mjs');
  const id='qy-image-'+'a'.repeat(64);
  const source=['# H','### Jump','[missing](#not-found)','![remote](https://example.invalid/x.png)','![missing]['+id+']',fence+'echarts','{"series":[{"type":"unsupported"}]}',fence,fence+'json','{}'].join('\n\n');
  const issues=checkPublication(source,md.parse(source,{}),{assetIds:[]});
  assert.ok(issues.some(i=>i.code==='heading-level'&&i.line===3));
  assert.ok(issues.some(i=>i.code==='remote-image'));
  assert.ok(issues.some(i=>i.code==='asset-missing'&&i.severity==='error'));
  assert.ok(issues.some(i=>i.code==='rich-invalid'));
  assert.ok(issues.some(i=>i.code==='unclosed-fence'));
});
test('valid rich document passes structural checks',async()=>{
  const {checkPublication}=await import('../src/studio/publication-check.mjs');
  const source=['# Report','## Data',fence+'echarts','{"series":[{"type":"bar","data":[1]}]}',fence].join('\n\n');
  assert.deepEqual(checkPublication(source,md.parse(source,{})),[]);
});

test('managed image examples in code or escaped text are not reported as missing assets',async()=>{
  const {checkPublication}=await import('../src/studio/publication-check.mjs');
  const id='qy-image-'+'a'.repeat(64),ticks=String.fromCharCode(96);
  const source='# Report\n\n'+ticks+'![example]['+id+']'+ticks+'\n\n\\![literal]['+id+']';
  assert.ok(!checkPublication(source,md.parse(source,{})).some(i=>i.code==='asset-missing'));
});

test('Mermaid checker reports valid/invalid positions and obeys renderer limit',async()=>{
 const {checkPublicationMermaid,combinePublicationIssues}=await import('../src/studio/publication-check.mjs');
 const chart=(line,content)=>({type:'fence',info:'mermaid',content,map:[line-1,line+2]});
 const visited=[];
 const result=await checkPublicationMermaid([chart(3,'flowchart LR\nA --> B'),chart(8,'sequenceDiagram\ninvalid'),...Array.from({length:31},(_,i)=>chart(20+i*4,'flowchart LR\nA --> B'))],async source=>{visited.push(source);return !source.includes('invalid');});
 assert.equal(visited.length,32);
 assert.deepEqual(result.map(x=>[x.line,x.code]),[[8,'mermaid-syntax'],[140,'mermaid-limit']]);
 const crowded=Array.from({length:200},(_,i)=>({line:i+1,code:'a',severity:'warning',message:'warning'}));
 assert.ok(combinePublicationIssues(crowded,result).some(x=>x.code==='mermaid-limit'));
});

test('Mermaid preflight discards a result if the document changed while parsing',async()=>{
 const {checkPublicationMermaid}=await import('../src/studio/publication-check.mjs');
 let alive=true;
 await assert.rejects(checkPublicationMermaid([{type:'fence',info:'mermaid',content:'flowchart LR\n a --> b',map:[0,3]}],async()=>{alive=false;return false;},()=>alive),/正文已变化/);
});
