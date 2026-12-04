const test=require('node:test'),assert=require('node:assert/strict');
const md=new(require('markdown-it'))({html:false,linkify:true}),parse=s=>md.parse(s,{});
const api=import('../src/studio/ai-operations.mjs');
function plan(ops,source,options,operations,prompt='',marks=[]){
 const state=ops.buildStudioAiContext(source,parse,{scope:'current',...options});
 return ops.applyStudioAiPlan(source,parse,state,{kind:'edit',summary:'更新正文',operations},marks,undefined,prompt);
}
const code={type:'insertCode',language:'python',text:'if value < 3:\n    print(value)'};
const chart={type:'insertChartFromPrompt',chart:'bar',columns:['区域','成交量'],rows:[['华东',12],['华南',18]],title:'成交量'};
const request='写一段总结、一个 Python 示例和柱状图。数据：华东：12，华南：18。';
test('a blank document composes prose, an inert code example and an editable native chart in proposal order as one editor change',async()=>{
 const ops=await api, result=plan(ops,'',{},[{type:'append',text:'# 销售总结\n\n> 今年 2 < 3。'},code,chart],request);
 assert.deepEqual(result.steps.map(s=>s.type),['append','insertCode','insertChartFromPrompt']);
 assert.deepEqual(result.edits,[{start:0,end:0,text:result.source}]);
 assert.deepEqual(result.steps.map(s=>s.editIndex),[0,0,0]);
 assert.deepEqual(result.changedLines,[1,5,10]);
 const blocks=parse(result.source);
 assert.equal(blocks[3].type,'blockquote_open');
 const [example,visual]=blocks.filter(t=>t.type==='fence');
 assert.equal(example.content,code.text+'\n');
 assert.equal(visual.info,'echarts');
 assert.deepEqual(JSON.parse(visual.content).xAxis.data,['华东','华南']);
 assert.deepEqual(JSON.parse(visual.content).series[0].data,[12,18]);
});
test('targeted insertion before code and edits of selected code preserve boundaries, whitespace and adjacent bookmarks',async()=>{
 const ops=await api,source='私密前文\n\n~~~sql\nSELECT 1;\n~~~\n\n不受影响。';
 const state=ops.buildStudioAiContext(source,parse,{scope:'current',line:4});
 assert.deepEqual(state.provider.blocks.map(b=>[b.kind,b.line]),[['display_code',3]]);
 const [b]=state.provider.blocks;
 const insert=plan(ops,source,{line:4},[{type:'insertBefore',target:b.id,text:'## 示例说明'},{...code,target:b.id,side:'before'}],'',[7]);
 assert.ok(insert.source.startsWith('私密前文\n\n## 示例说明\n\n~~~python\n'));
 assert.ok(insert.source.endsWith('~~~sql\nSELECT 1;\n~~~\n\n不受影响。'));
 assert.equal(insert.edits.length,1);
 assert.equal(insert.source.split('\n')[insert.lineMap.get(7)-1],'不受影响。');
 const body='  开头缩进\n~~~\n中间演示围栏\n~~~~\n尾部保留空格  \n';
 const replace=plan(ops,source,{line:4},[{type:'replaceCode',target:b.id,language:'md',text:body}]);
 assert.equal(parse(replace.source).find(t=>t.type==='fence').content,body+'\n');
 assert.equal(parse(replace.source).find(t=>t.type==='fence').markup,'~~~~~');
 for(const bad of [{type:'replace',target:b.id,text:'覆盖代码'}, {...code,language:'echarts',target:b.id}, {...code,language:'js other',target:b.id}]){
  assert.throws(()=>plan(ops,source,{line:4},[bad]),/受保护|格式/);
 }
 assert.throws(()=>plan(ops,source,{line:1},[{type:'replaceCode',target:b.id,language:'js',text:'1'}]),/授权/);
 assert.throws(()=>plan(ops,source,{line:4},[{type:'replaceCode',target:b.id,language:'js',text:'1'}],'',[4]),/书签/);
});
test('prompt charts bind each category and number to typed evidence, never reassign values, and honor scope',async()=>{
 const ops=await api;
 const make=(c,p)=>plan(ops,'',{},[c],p);
 for(const bad of [chart.rows.map(([k,n])=>[k,30-n]),[['华东',120],['华南',18]],[['华东',12],['捏造',18]],[['华东',12],['华东',12]]])
  assert.throws(()=>make({...chart,rows:bad},request),/指令中找不到/);
 for(const bad of ['华东:120，华南:18','华东:12.75，华南:18','华东:12,000，华南:18'])assert.throws(()=>make(chart,bad),/指令中找不到/);
 assert.doesNotThrow(()=>make(chart,'用下表创建柱状图：\n| 华东 | 12 |\n| 华南 | 18 |'));
 assert.throws(()=>make({...chart,chart:'__proto__'},request),/当前支持/);
 assert.throws(()=>make({...chart,side:'before'},request),/有效/);
 assert.throws(()=>plan(ops,'未授权正文',{},[chart],request),/授权/);
 assert.throws(()=>plan(ops,'~~~python\n没有关闭',{},[code],request),/授权/);
});
test('ordered groups on both sides and at end preserve unselected content and independent marks',async()=>{
 const ops=await api,source='A\n\nB\n\nC',opsAt=(type,target,text)=>({type,target,text});
 const result=plan(ops,source,{scope:'document',line:3},[
  opsAt('insertBefore','b2','前1'),opsAt('insertAfter','b2','后1'),
  opsAt('insertBefore','b2','前2'),opsAt('insertAfter','b2','后2'),
  {type:'append',text:'尾1'},{type:'append',text:'尾2'},
 ],'',[1,3,5]);
 assert.equal(result.source,['A','前1','前2','B','后1','后2','C','尾1','尾2'].join('\n\n'));
 assert.deepEqual(result.edits.map(e=>e.start),[3,4,7]);
 assert.deepEqual(result.steps.map(s=>s.editIndex),[0,0,1,1,2,2]);
 for(const [line,mark] of [[1,'A'],[3,'B'],[5,'C']])assert.equal(result.source.split('\n')[result.lineMap.get(line)-1],mark);
 assert.throws(()=>plan(ops,source,{line:3},[opsAt('replace','b2','1'),opsAt('replace','b2','2')]),/重叠/);
});
const flow={type:'insertFlowchart',direction:'LR',nodes:[{id:'start',label:'提交'},{id:'end',label:'审批'}],edges:[{from:'start',to:'end',label:'受理'}]};
test('compose an original native flowchart, resolve its new objects, then rename a node and add a real node/connection',async()=>{
 const ops=await api, f=await import('../src/studio/ai-flow.mjs');
 const result=plan(ops,'',{},[{type:'append',text:'# 审批流程'},flow]);
 const [heading,created]=result.steps;
 assert.equal(heading.editIndex,created.editIndex);
 assert.equal(created.line,3);assert.equal(created.componentKind,'flow');
 const fence=parse(result.source).find(t=>t.info==='mermaid');
 assert.equal(fence.content,created.diagramSource+'\n');
 const components={describeAiComponent:(kind,body)=>kind==='mermaid'?f.describeAiFlow(body):undefined,applyAiComponent:(_kind,body,commands)=>f.applyAiFlow(body,commands)};
 const state=ops.buildStudioAiContext(result.source,parse,{scope:'current',line:created.line,components});
 const [b]=state.provider.blocks;
 assert.equal(b.component.kind,'flow');
 const node=b.component.objects.find(o=>o.fields.some(x=>x.key==='label'&&x.value==='审批'));
 const next=ops.applyStudioAiPlan(result.source,parse,state,{kind:'edit',summary:'增加复核环节',operations:[{type:'editComponent',target:b.id,commands:[
  {type:'set',id:node.id,field:'label',value:'部门审批'},
  {type:'addNode',id:'review',label:'复核',shape:'rect'},
  {type:'addEdge',from:node.id.slice(2),to:'review',label:'通过',style:'-->'},
 ]}]});
 const desc=f.describeAiFlow(parse(next.source).find(t=>t.info==='mermaid').content);
 assert.equal(desc.objects.length,6);assert.ok(desc.objects.some(o=>o.fields.some(x=>x.value==='部门审批')));
 assert.match(next.source,/qy2 -->\|通过\| review/);
 assert.ok(next.source.startsWith('# 审批流程\n\n'));
});
test('flow creation refuses extra fields, active syntax, bad links and limits before modifying any other block',async()=>{
 const ops=await api;
 const invalid=[
  {...flow,direction:'evil'}, {...flow,source:'flowchart TD'}, {...flow,nodes:[]},
  {...flow,nodes:Array.from({length:21},(_,i)=>({id:'n'+i,label:'n'}))},
  {...flow,nodes:[flow.nodes[0],flow.nodes[0]]},
  {...flow,nodes:[{id:'start',label:'A" ]\nclick A'}]}, {...flow,nodes:[{id:'start',label:'%%{init}%%'}]},
  {...flow,nodes:[{id:'start',label:'<img>'},flow.nodes[1]]},
  {...flow,edges:[{from:'start',to:'unknown'}]}, {...flow,edges:[...flow.edges,...flow.edges]},
  {...flow,edges:[{from:'start',to:'end',label:'yes| invalid'}]},
 ];
 for(const op of invalid)assert.throws(()=>plan(ops,'',{},[{type:'append',text:'不会提前写入'},op]));
});
