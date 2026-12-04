const test=require('node:test'),assert=require('node:assert/strict');
const helpers=import('../src/studio/ai-editor-target.mjs');
const defaults={pinned:null,prompt:'',recent:3,marked:4,writing:5,visual:false,cursor:8};

test('explicit click overrides previous AI result, visual anchor and split editor cursor; deleted pin never widens',async()=>{
 const {resolveStudioEditorTarget:resolve}=await helpers;
 for(const visual of [true,false]){
  assert.equal(resolve({...defaults,visual,pinned:12,prompt:'继续改刚才的图'}),12);
  assert.equal(resolve({...defaults,visual,pinned:0,prompt:'继续改'}),0);
  assert.equal(resolve({...defaults,visual,recent:0,prompt:'继续改'}),0);
 }
 assert.equal(resolve({...defaults,prompt:'再改一次'}),3);
 assert.equal(resolve({...defaults,visual:true}),4);
 assert.equal(resolve({...defaults,visual:true,marked:0}),5);
 assert.equal(resolve(defaults),8);
 assert.equal(resolve({...defaults,cursor:0}),0);
});
test('a selected block follows insertions above; deleted, replaced and split lines cannot authorize the next block',async()=>{
 const {studioAiTrackedLine:read}=await helpers;
 const range={startLineNumber:9,endLineNumber:9,startColumn:1,endColumn:11},fence='~~~mermaid';
 assert.equal(read(fence,range,n=>n===9?fence:''),9);
 assert.equal(read(fence,{...range,endColumn:1},()=>fence),0);
 assert.equal(read(fence,{...range,endLineNumber:10},()=>fence),0);
 assert.equal(read(fence,range,()=>'~~~python'),0);
 assert.equal(read(fence,null,()=>fence),0);
});
test('LF offsets from verified plans address exact Monaco lines and UTF-16 columns in CRLF files',async()=>{
 const {studioAiMonacoEdits:convert}=await helpers;
 const source='摘要😀\n\n~~~js\nlet a = 1;\n~~~\n尾行',start=source.indexOf('let'),end=source.indexOf(';')+1;
 const plan=[{start:2,end:4,text:'说明'},{start,end,text:'let a = 2;\nprint(a);'},{start:source.length,end:source.length,text:'\n文末'}];
 for(const eol of ['\n','\r\n']){
  const out=convert(source,plan,eol);
  assert.deepEqual(out.map(e=>Object.values(e.range)),[[1,3,1,5],[4,1,4,11],[6,3,6,3]]);
  assert.equal(out[1].text,'let a = 2;'+eol+'print(a);');
  const rows=source.split('\n'),native=rows.join(eol),offset=(line,col)=>rows.slice(0,line-1).reduce((n,row)=>n+row.length+eol.length,0)+col-1;
  const actual=[...out].reverse().reduce((s,{range:r,text})=>s.slice(0,offset(r.startLineNumber,r.startColumn))+text+s.slice(offset(r.endLineNumber,r.endColumn)),native);
  assert.equal(actual,['摘要说明','','~~~js','let a = 2;','print(a);','~~~','尾行','文末'].join(eol));
 }
 for(const bad of [[4,2],[0,source.length+1],[-1,1]])assert.throws(()=>convert(source,[{start:bad[0],end:bad[1],text:'x'}],'\n'));
});
test('a request about the flowchart does not select the previous code, column chart or Sankey diagram',async()=>{
 const {studioAiFlowchartTarget:resolve}=await helpers;
 const t=(info,content,start,level=0)=>({type:'fence',info,content,map:[start,start+4],level});
 const mixed=[t('js','const selected=true;',0),t('echarts','{"series":[{"type":"bar"}]}',6),
  t('mermaid','sankey-beta\nsource,target,23',12),t('mermaid','%% 注释\nflowchart LR\n A --> B',18),t('mermaid','sequenceDiagram\n A->>B: hi',25)];
 assert.deepEqual(resolve(mixed,2),{line:19});
 assert.deepEqual(resolve(mixed,null),{line:19});
 const extra=t('mermaid','graph TD\n A --> C',32),two=[...mixed,extra];
 assert.match(resolve(two,2).message,/2 张流程图.*第 19、33 行/);
 assert.deepEqual(resolve(two,35),{line:33});
 const nested=t('mermaid','flowchart TB\n D --> E',32,1);
 assert.match(resolve([...mixed,nested],34).message,/嵌在引用或列表/);
 assert.match(resolve([...mixed,nested],null).message,/2 张流程图/);
 assert.match(resolve(mixed.filter(x=>x.map[0]!==18),2).message,/没有找到/);
});
