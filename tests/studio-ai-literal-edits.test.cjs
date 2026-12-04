const test=require('node:test'),assert=require('node:assert/strict');
const md=new(require('markdown-it'))({html:false}),parse=s=>md.parse(s,{});
const modules=Promise.all([import('../src/studio/ai-literal-edits.mjs'),import('../src/studio/ai-operations.mjs'),import('../src/studio/ai-flow.mjs')]);
const linePrompt='你再帮我把33行的“后续行动”改成“后续计划”。';
const flowPrompt='再帮我把那个流程图改成：需求确认一、原型设计一、功能开发一、测试验收二、发布归档二。';
const labels=['需求确认一','原型设计一','功能开发一','测试验收二','发布归档二'];
async function prepare(source,prompt,line,selection,scope='current'){
 const [literal,ops,f]=await modules;
 const components={describeAiComponent:(kind,s)=>kind==='mermaid'?f.describeAiFlow(s):undefined,applyAiComponent:(_kind,s,c)=>f.applyAiFlow(s,c)};
 const state=ops.buildStudioAiContext(source,parse,{scope,line,components});
 const request=typeof prompt==='string'?literal.studioLiteralRequest(prompt):prompt;
 assert.ok(request);
 const reply=literal.planStudioLiteralEdit(request,source,parse,state,selection);
 return {reply,state,apply:(marks=[])=>ops.applyStudioAiPlan(source,parse,state,reply,marks)};
}
test('the two reported natural requests are fully parsed, retaining numerals in labels and literal punctuation',async()=>{
 const [o]=await modules;
 assert.deepEqual(o.studioLiteralRequest(linePrompt),{kind:'text',line:33,oldText:'后续行动',newText:'后续计划'});
 assert.deepEqual(o.studioLiteralRequest(flowPrompt),{kind:'flow',labels});
 assert.deepEqual(o.studioLiteralRequest('请把第３３行的「old, old」替换为「new.」。'),{kind:'text',line:33,oldText:'old, old',newText:'new.'});
 assert.deepEqual(o.studioLiteralRequest('请帮忙把 第 ３３ 行 里面 的 \x60 A \x60 改为 \x60 B \x60'),{kind:'text',line:33,oldText:' A ',newText:' B '});
 for(const p of ['不要把33行的“甲”改成“乙”','怎么把流程图改成：A、B？','把“甲”改成“乙”并删除后文','请创建一个流程图：甲、乙'])assert.equal(o.studioLiteralRequest(p),undefined);
 assert.equal(o.studioLiteralRequest('请把流程图改成：甲、、乙').kind,'clarify');
 assert.equal(o.studioLiteralRequest('请把流程图改成：甲、乙，同时删除第三个节点').kind,'clarify');
});
test('literal line substitution preserves every surrounding byte of a formatted heading and marks on untouched lines',async()=>{
 const source='**后续行动**：其他地方提过\n'+'\n'.repeat(31)+'  ##  **后续行动**  ##  \n\n- 后续行动\n';
 const p=await prepare(source,linePrompt,33);
 assert.equal(p.reply.kind,'edit'); const r=p.apply([1,35]),i=source.indexOf('后续行动',source.indexOf('##'));
 assert.equal(r.source,source.slice(0,i)+'后续计划'+source.slice(i+4));
 assert.deepEqual(r.edits,[{start:i,end:i+4,text:'后续计划'}]);assert.equal(r.steps[0].line,33);assert.equal(r.steps[0].endLine,33);
 assert.deepEqual([...r.lineMap],[[1,1],[35,35]]);assert.throws(()=>p.apply([33]),/书签/);
});
test('exact selection can choose one duplicate without guessing; mismatches, cross-line selection, stale source and protected blocks fail closed',async()=>{
 const source='甲甲甲\n后续行动\n后续行动',prompt='把“后续行动”改成“后续计划”';
 assert.equal((await prepare(source,prompt,2)).reply.kind,'clarify');
 const at=source.lastIndexOf('后续行动');
 const p=await prepare(source,prompt,3,{start:at,end:at+4});
 assert.equal(p.apply([1,2]).source,source.slice(0,at)+'后续计划');
 assert.equal((await prepare(source,'把第2行的“甲甲”换为“乙”',2)).reply.kind,'clarify');
 assert.equal((await prepare(source,'把“甲甲”换为“乙”',1)).reply.kind,'clarify');
 assert.equal((await prepare(source,prompt,3,{start:at,end:at+2})).reply.kind,'clarify');
 assert.equal((await prepare('~~~py\n后续行动\n~~~',prompt,2)).reply.kind,'clarify');
 assert.equal((await prepare('## 标题','把“##”换为“#”',1)).reply.kind,'clarify');
 assert.equal((await prepare('普通文字',prompt,1,undefined,'document')).reply.kind,'clarify');
 const [,ops]=await modules;
 assert.throws(()=>ops.applyStudioAiPlan(source+'x',parse,p.state,p.reply),/已变/);
 p.reply.operations[0].text='替换整块的伪造提案';assert.throws(()=>p.apply(),/变化/);
});
test('renames five nodes in directed chain order, regardless of declaration/edge ordering, while preserving decoration and all edges byte-for-byte',async()=>{
 const before='~~~mermaid\nflowchart LR\n  E[发布]\n    C{"开发"}\n A["需求"]\n  D(验收)\n B[原型]\n B  -->|同意|   C\n D -.-> E\n A  ==>   B\n C --> D\n%% qy-studio-accent: #466ade\n~~~';
 const source='## 图\n\n'+before+'\n\n收尾不动。',p=await prepare(source,flowPrompt,4);
 assert.deepEqual(p.reply.operations[0].commands.map(c=>c.id),['n-A','n-B','n-C','n-D','n-E']);
 const r=p.apply(),expected=source.replace('E[发布]','E[发布归档二]').replace('C{"开发"}','C{"功能开发一"}').replace('A["需求"]','A["需求确认一"]').replace('D(验收)','D(测试验收二)').replace('B[原型]','B[原型设计一]');
 assert.equal(r.source,expected);assert.equal(r.steps[0].componentKind,'flow');
});
test('handles common Studio meeting flowchart, inline and implicit declarations; does not rename an edge label equal to a node label',async()=>{
 const originals=['需求确认','原型设计','功能开发','测试验收','发布归档'];
 const common='~~~mermaid\nflowchart TD\n'+originals.map((s,i)=>' n'+i+'["'+s+'"]').join('\n')+'\n'+originals.slice(1).map((_,i)=>' n'+i+' --> n'+(i+1)).join('\n')+'\n~~~';
 const r=(await prepare(common,flowPrompt,1)).apply().source;
 assert.equal(r,originals.reduce((s,x,i)=>s.replace('["'+x+'"]','["'+labels[i]+'"]'),common));
 const bare='~~~mermaid\nflowchart TD\n A -->|同名| B[同名]\n~~~';
 assert.equal((await prepare(bare,'把流程图改成：起点、终点',1)).apply().source,bare.replace(' A -->',' A["起点"] -->').replace('B[同名]','B[终点]'));
});
test('branches, cycles, disconnected paths, undirected edges, mismatch and absent/unauthorized flow return clarification',async()=>{
 for(const [graph,prompt] of [
  ['A --> B\n A --> C','A、B、C'],['A --> B\n B --> A','A、B'],['A --> B\n C --> D','A、B、C、D'],['A --- B','A、B'],['A --> B','A、B、C'],
 ]){
  const p=await prepare('~~~mermaid\nflowchart TD\n '+graph+'\n~~~','把流程图改成：'+prompt,1);assert.equal(p.reply.kind,'clarify');
 }
 const s='普通段落\n\n~~~mermaid\nflowchart TD\n A --> B\n~~~';
 assert.equal((await prepare(s,'把流程图改成：A、B',1)).reply.kind,'clarify');
 assert.equal((await prepare(s,'把流程图改成：A、B',3,undefined,'document')).reply.kind,'clarify');
});
test('compact chained arrows support lossless renames only: declaration order, simultaneous names, inline shapes, edge labels and spacing stay intact',async()=>{
 const [, , f]=await modules,prompt='把流程图改成：新甲、新乙、新丙';
 for(const [body,expected] of [
  ['flowchart LR\n   C(["末端"]);  \n A[甲];\n   A-->B{"乙"}-.->|甲|C;','flowchart LR\n   C(["新丙"]);  \n A[新甲];\n   A-->B{"新乙"}-.->|甲|C;'],
  ['graph TB\n A["甲"]-->|乙|B((乙)) ==> C','graph TB\n A["新甲"]-->|乙|B((新乙)) ==> C["新丙"]'],
  ['flowchart RL\n  B-->C\n A --> B\n A[[甲]]\n B[(乙)]\n C((丙))','flowchart RL\n  B-->C\n A --> B\n A[[新甲]]\n B[(新乙)]\n C((新丙))'],
 ]){
  const doc='~~~mermaid\n'+body+'\n~~~',p=await prepare(doc,prompt,1);
  assert.equal(p.apply().source,'~~~mermaid\n'+expected+'\n~~~');
  for(const cmd of [{type:'set',id:'e1',field:'to',value:'C'},{type:'addNode',id:'D',shape:'rect',label:'额外'},{type:'set',id:'n-A',field:'shape',value:'circle'}])
   assert.throws(()=>f.applyAiFlow(body,[cmd]),/只支持原位修改节点名称/);
 }
});
test('compact scanner refuses malformed or non-linear graphs, subgraphs, CSS, directives and ambiguous grammar',async()=>{
 const [,,f]=await modules;
 for(const body of [
  'A-->B-->C\n A-->D','A-->B-->A','A-->B\n C-->D','A--->B','A-->B;;;C','A-->B\n classDef ok fill:red',
  'subgraph one\n A-->B\n end','A[甲]-->|未闭合 B','A[甲-->B','A-->B\n style A fill:red','A-->B\n end',
  'A-->B\n C[新]','A-->B\n click A "https://example.invalid/"',
 ]){
  let projection;try{projection=f.describeAiFlow('flowchart TD\n '+body);}catch{/* rejects external links before inspecting shape */}
  assert.equal(projection,undefined,body);
 }
});
