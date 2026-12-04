const test=require('node:test');
const assert=require('node:assert/strict');
const MarkdownIt=require('markdown-it');
const md=new MarkdownIt({html:false,linkify:true});
const parse=text=>md.parse(text,{});
const modules=import('../src/studio/ai-operations.mjs');
const edit=operations=>({kind:'edit',summary:'已完成',operations});
const snapshot=(ops,source,options={})=>ops.buildStudioAiContext(source,parse,{scope:'current',...options});
const apply=(ops,source,state,plan,marks)=>ops.applyStudioAiPlan(source,parse,state,plan,marks);

test('no current selection never sends an open document; blank document can append without a selection',async()=>{
 const ops=await modules,original='私人段落。';
 const state=snapshot(ops,original,{line:0});
 assert.deepEqual(state.provider.blocks,[]);
 assert.equal(state.provider.canAppend,false);
 assert.throws(()=>apply(ops,original,state,edit([{type:'append',text:'新段落。'}])),/授权/);
 const out=apply(ops,'',snapshot(ops,'',{line:0}),edit([{type:'append',text:'# 新报告\n\n内容。'}]));
 assert.equal(out.source,'# 新报告\n\n内容。');
 assert.deepEqual(out.changedLines,[1]);
});
test('duplicate headings use unique capability refs; selected scope cannot edit the other block or stale revision',async()=>{
 const ops=await modules,original='## 周报\n\n第一段。\n\n## 周报\n\n第二段。';
 const state=snapshot(ops,original,{line:5});
 assert.deepEqual(state.provider.blocks.map(x=>[x.id,x.line]),[['b3',5]]);
 assert.throws(()=>apply(ops,original,state,edit([{type:'replace',target:'b1',text:'越界'}])),/授权/);
 const out=apply(ops,original,state,edit([{type:'replace',target:'b3',text:'## 更新后的周报'}]));
 assert.equal(out.source,'## 周报\n\n第一段。\n\n## 更新后的周报\n\n第二段。');
 assert.equal(out.steps[0].originalLine,5);
 assert.throws(()=>apply(ops,original+'\n',state,edit([{type:'delete',target:'b3'}])),/已变/);
});
test('atomic plan refuses unsupported payloads, overlapping targets and protected fences',async()=>{
 const ops=await modules,original='## 标题\n\n提示语。\n\n~~~text\n固定代码\n~~~\n\n末段。';
 const state=snapshot(ops,original,{scope:'document'});
 for(const text of ['前言\n\n~~~html\n<div>不允许</div>\n~~~','[外链](https://example.invalid)','<img src="https://example.invalid">','[ref]: https://example.invalid','坏内容\u0000']){
  assert.throws(()=>apply(ops,original,state,edit([{type:'replace',target:'b2',text}])),/AI|支持/);
 }
 assert.throws(()=>apply(ops,original,state,edit([{type:'delete',target:'b3'}])),/授权/);
 assert.throws(()=>apply(ops,original,state,edit([{type:'delete',target:'b2'},{type:'replace',target:'b2',text:'另一个结果'}])),/重叠/);
 assert.throws(()=>apply(ops,original,state,'{"kind":"edit",'),/完整/);
 assert.equal(state.provider.blocks.some(x=>x.text.includes('固定代码')),false);
});
test('does not clear a whole existing document; preserves a literal dotted source span and stable unrelated marks',async()=>{
 const ops=await modules,original='要保留标题\n\n要改段落\n\n保留尾段\n';
 const state=snapshot(ops,original,{scope:'document'});
 assert.throws(()=>apply(ops,original,state,edit([{type:'delete',target:'b1'},{type:'delete',target:'b2'},{type:'delete',target:'b3'}])),/清空/);
 const out=apply(ops,original,state,edit([{type:'replace',target:'b2',text:'新段。\n\n第二句。'}]),[1,5]);
 assert.equal(out.source,'要保留标题\n\n新段。\n\n第二句。\n\n保留尾段\n');
 assert.deepEqual([...out.lineMap],[[1,1],[5,7]]);
 assert.throws(()=>apply(ops,original,state,edit([{type:'delete',target:'b2'}]),[3]),/书签|批注/);
});
test('template and component data are not sent to provider, trusted example inserts with explicit example trace',async()=>{
 const ops=await modules,original='结果如下。';
 const catalog=[{id:'metric-example',title:'内置图示',kind:'example',markdown:'~~~mermaid\nflowchart TD\n A --> B\n~~~'}];
 const state=snapshot(ops,original,{line:1,catalog});
 assert.deepEqual(state.provider.catalog,[{id:'metric-example',title:'内置图示',kind:'example'}]);
 const out=apply(ops,original,state,edit([{type:'insertExample',id:'metric-example',target:'b1'}]));
 assert.match(out.source,/flowchart TD/);
 assert.equal(out.steps[0].detail,'内置图示（内置示例数据）');
 assert.throws(()=>apply(ops,original,state,edit([{type:'insertTemplate',id:'metric-example',target:'b1'}])),/匹配/);
});
test('chart uses exact selected table rows and rejects absent/invalid or model-fabricated data',async()=>{
 const ops=await modules,table='| 月份 | 完成量 |\n| --- | --- |\n| 五月 | 14 |\n| 六月 | 21 |';
 const state=snapshot(ops,table,{line:3});
 assert.deepEqual(state.provider.data,{id:'selected-table',columns:['月份','完成量'],rows:[['五月',14],['六月',21]]});
 const op={type:'insertChart',id:'selected-table',target:'b1',chart:'bar'};
 const out=apply(ops,table,state,edit([op]));
 const code=parse(out.source).find(token=>token.type==='fence');
 assert.deepEqual(JSON.parse(code.content).series[0].data,[14,21]);
 assert.throws(()=>apply(ops,table,state,edit([{...op,rows:[[99,100]]}])),/参数/);
 const broken=table.replace('21','没有数字');
 assert.throws(()=>apply(ops,broken,snapshot(ops,broken,{line:3}),edit([op])),/不会编造/);
});
test('table to area, donut, pie and scatter preserves original row order and validates chart meanings',async()=>{
 const ops=await modules;
 const table='| 类别 | 收入 |\n| --- | --- |\n| 四月 | 2.5 |\n| 三月 | 0 |\n| 六月 | 14 |';
 const plot=(markdown,chart)=>{
  const out=apply(ops,markdown,snapshot(ops,markdown,{line:1}),edit([{type:'insertChart',id:'selected-table',target:'b1',chart}]));
  assert.ok(out.source.startsWith(markdown+'\n\n'));
  return JSON.parse(parse(out.source).find(token=>token.type==='fence').content);
 };
 const area=plot(table,'area');
 assert.deepEqual(area.xAxis.data,['四月','三月','六月']);
 assert.deepEqual(area.series[0].data,[2.5,0,14]);
 assert.equal(area.series[0].type,'line');
 assert.ok(area.series[0].areaStyle);
 for(const chart of ['pie','donut']){
  const result=plot(table,chart);
  assert.deepEqual(result.series[0].data,[{name:'四月',value:2.5},{name:'三月',value:0},{name:'六月',value:14}]);
  assert.equal(result.series[0].type,'pie');
  assert.equal(Array.isArray(result.series[0].radius),chart==='donut');
  assert.equal(result.legend.show,true);
 }
 assert.throws(()=>plot(table.replace('2.5','-2.5'),'pie'),/非负/);
 assert.throws(()=>plot(table.replace('2.5','0').replace('14','0'),'donut'),/大于零/);
 assert.throws(()=>plot(table.replace('三月','四月'),'pie'),/分类名称不能重复/);
 assert.throws(()=>plot(table,'scatter'),/数值 X/);
 const xy=table.replace('四月','2.75').replace('三月','-1').replace('六月','2.75');
 assert.deepEqual(plot(xy,'scatter').series[0].data,[[2.75,2.5],[-1,0],[2.75,14]]);
 assert.throws(()=>plot(table,'__proto__'),/当前支持/);
});
test('explicit column-only scope withholds other fields and authorizes one native chart insertion',async()=>{
 const ops=await modules;
 const table='| 月份 | 完成 | 内部 |\n| --- | --- | --- |\n| 五月 | 14 | 隐藏值 |\n| 六月 | 21 | 其他值 |';
 const explicitData={id:'two-columns',columns:['月份','完成'],rows:[['五月',14],['六月',21]]};
 const state=snapshot(ops,table,{line:1,explicitData,dataOnly:true,catalog:[{id:'demo',title:'示例',kind:'template',markdown:'正文'}]});
 assert.deepEqual(state.provider.data,explicitData);
 assert.equal(state.provider.canAppend,false);
 assert.deepEqual(state.provider.catalog,[]);
 assert.equal(state.provider.blocks[0].editable,false);
 assert.doesNotMatch(JSON.stringify(state.provider),/内部|隐藏值|其他值/u);
 const chart={type:'insertChart',id:'two-columns',target:'b1',chart:'bar'};
 assert.ok(apply(ops,table,state,edit([chart])).source.startsWith(table));
 for(const op of [{...chart,target:'b2'},{...chart,target:undefined},{type:'replace',target:'b1',text:'覆盖'}])
  assert.throws(()=>apply(ops,table,state,edit([op])),/仅授权/);
 assert.throws(()=>apply(ops,table,state,edit([chart,chart])),/仅授权/);
 assert.throws(()=>snapshot(ops,table,{scope:'document',line:1,explicitData,dataOnly:true}),/重新选择/);
});
test('catalog append is only available at an authorized document end, and a projection cannot authorize it',async()=>{
 const ops=await modules,catalog=[{id:'intro',title:'起草模板',kind:'template',markdown:'## 标题\n\n新内容。'}];
 const command=edit([{type:'insertTemplate',id:'intro'}]);
 const original='第一段。\n\n第二段。';
 const unauthorized=snapshot(ops,original,{line:1,catalog});
 unauthorized.provider.canAppend=true;
 assert.throws(()=>apply(ops,original,unauthorized,command),/授权/);
 const allowed=snapshot(ops,original,{line:3,catalog});
 assert.equal(apply(ops,original,allowed,command).source,original+'\n\n## 标题\n\n新内容。');
 assert.equal(apply(ops,'',snapshot(ops,'',{line:0,catalog}),command).source,catalog[0].markdown);
});
test('native bar ⇄ line switch changes only type spelling; keeps data, title, colors, width and unrelated bookmark lines',async()=>{
 const ops=await modules;
 const width='[qy-studio-width-aaaa1111aaaa1111aaaa1111aaaa1111]: #qy-studio-width-v1-65-right';
 const original='说明。\n\n~~~echarts\n{\n "title": {"text":"采购记录"},\n "color":["#7788aa"],\n "xAxis":{"type":"category","data":[10,25,"六月"]},\n "yAxis":{"type":"value"},\n "series":[{\n    "type": "bar",\n    "name":"实际金额",\n    "data":[-0,1.500,2e3]\n }]\n}\n~~~\n\n'+width+'\n\n尾注。';
 const options={line:3}, state=snapshot(ops,original,options);
 assert.equal(state.provider.blocks[0].chartType,'bar');
 assert.equal(state.provider.blocks[0].editable,false);
 assert.equal(JSON.stringify(state.provider).includes('实际金额'),false);
 const type=chart=>edit([{type:'changeChartType',target:'b2',chart}]);
 const out=apply(ops,original,state,type('line'),[1,3,11,12,17,19]);
 assert.equal(out.source,original.replace('"type": "bar"','"type": "line"'));
 assert.deepEqual(out.edits,[{start:original.indexOf('"bar"')+1,end:original.indexOf('"bar"')+4,text:'line'}]);
 assert.equal(out.steps[0].line,3);
 assert.deepEqual([...out.lineMap],[[1,1],[3,3],[11,11],[12,12],[17,17],[19,19]]);
 assert.equal(apply(ops,out.source,snapshot(ops,out.source,options),type('bar')).source,original);
 assert.throws(()=>apply(ops,original,state,type('line'),[10]),/书签|批注/);
 assert.throws(()=>apply(ops,original,state,type('pie')),/简单/);
 assert.throws(()=>apply(ops,original,state,edit([{type:'delete',target:'b2'}])),/保护/);
 assert.throws(()=>apply(ops,original,snapshot(ops,original,{line:1}),type('line')),/授权/);
 const stacked=original.replace('"name":"实际金额"','"stack":"累计","name":"实际金额"');
 assert.equal(snapshot(ops,stacked,options).provider.blocks[0].chartType,undefined);
 assert.throws(()=>apply(ops,stacked,snapshot(ops,stacked,options),type('line')),/简单/);
});

test('the actionable stock catalog really inserts all chart examples, documents and safe text placeholders', async()=>{
 const {buildStudioAiContext,applyStudioAiPlan}=await import('../src/studio/ai-operations.mjs');
 const {DOCUMENT_TEMPLATES,BLOCK_TEMPLATES}=await import('../src/studio/document-layout.mjs');
 const Markdown=require('markdown-it'),md=new Markdown(),parse=text=>md.parse(text,{});
 const examples=require('../src/studio/rich-examples.json');
 const catalog=[
  ...examples.map(e=>({id:e.id,title:e.title,kind:'example',markdown:'~~~'+e.kind+'\n'+e.source+'\n~~~'})),
  ...DOCUMENT_TEMPLATES.map(t=>({id:'doc-'+t.id,title:t.name,kind:'template',markdown:t.body})),
  ...BLOCK_TEMPLATES.map(t=>({id:'block-'+t.id,title:t.name,kind:'template',markdown:t.body})),
 ];
 const source='# 验收\n\n保留原正文。\n',scope=buildStudioAiContext(source,parse,{line:3,scope:'current',catalog});
 for(const e of catalog){
  const result=applyStudioAiPlan(source,parse,scope,{kind:'edit',summary:'插入样例',operations:[{type:e.kind==='example'?'insertExample':'insertTemplate',id:e.id,target:'b2'}]});
  assert.ok(result.source.includes('保留原正文。')&&result.source.includes(e.markdown.trim()),e.id);
 }
});

test('SVG edits use only the selected graph, preserve its width and adjacent content, refuse conflicting edits and stale context',async()=>{
 const ops=await modules,fragment='<svg><text>图一</text></svg>',second='<svg><text>图二</text></svg>';
 const width='[qy-studio-width-0123456789abcdef0123456789abcdef]: #qy-studio-width-v1-75-left';
 const source='前文\n\n~~~svg\n'+fragment+'\n~~~\n\n'+width+'\n\n~~~svg\n'+second+'\n~~~\n\n尾段';
 let reads=[];
 const svg={
  describeAiSvg(s){reads.push(s);return {box:[0,0,100,100],objects:[{id:'n1',labels:['图一'],kind:'text',connect:true}],links:[]};},
  applyAiSvg(s,commands){assert.equal(s,fragment);assert.deepEqual(commands,[{type:'rename',id:'n1',index:0,label:'更新'}]);return {source:s.replace('图一','更新'),detail:['原图改名'],removals:0,disconnects:0};},
 };
 const state=snapshot(ops,source,{line:3,scope:'document',svg});
 assert.deepEqual(reads,[fragment]);
 const [target]=state.provider.blocks.filter(b=>b.diagram).map(b=>b.id);
 const other=state.provider.blocks.find(b=>b.kind==='fence'&&!b.diagram).id;
 const op={type:'editSvg',target,commands:[{type:'rename',id:'n1',index:0,label:'更新'}]};
 const out=apply(ops,source,state,edit([op]),[1,7,13]);
 assert.equal(out.source,source.replace('图一','更新'));
 assert.deepEqual(out.changedLines,[3]);
 assert.equal(out.steps[0].detail,'原图改名');
 assert.throws(()=>apply(ops,source,state,edit([{...op,target:other}])),/选中/);
 assert.throws(()=>apply(ops,source,state,edit([op,op])),/重叠/);
 assert.throws(()=>apply(ops,source,state,edit([op]),[4]),/书签|批注/);
 assert.throws(()=>apply(ops,source+'\n',state,edit([op])),/已变/);
});

test('AI block move uses authorized identities and keeps bookmarks remapped instead of attached to duplicate text',async()=>{
 const ops=await modules,source='# 开头\n\n同名第一段\n\n同名第一段\n\n## 保留';
 const state=snapshot(ops,source,{scope:'document',line:5});
 const plan=edit([{type:'layoutBlock',action:'move',target:'b3',destination:'b1',side:'before'}]);
 const out=ops.applyStudioAiPlan(source,parse,state,plan,[3,5],undefined,'把第二个同名段落移动到标题之前');
 assert.equal(out.source,'同名第一段\n\n# 开头\n\n同名第一段\n\n## 保留');
 assert.deepEqual([...out.lineMap],[[3,5],[5,1]]);
 assert.equal(out.steps[0].line,1);
 const narrow=snapshot(ops,source,{line:5});
 assert.throws(()=>ops.applyStudioAiPlan(source,parse,narrow,plan,[],undefined,'把段落移动到标题之前'),/当前文档/);
 assert.throws(()=>ops.applyStudioAiPlan(source,parse,state,plan,[],undefined,'介绍这段话'),/明确要求/);
 assert.throws(()=>ops.applyStudioAiPlan(source,parse,state,edit([...plan.operations,{type:'delete',target:'b1'}]),[],undefined,'移动块'),/分轮/);
});

test('AI media resize requires explicit registered width and does not rewrite the native chart or adjacent prose',async()=>{
 const ops=await modules,source='头部\n\n~~~svg\n<svg></svg>\n~~~\n\n尾段';
 const state=snapshot(ops,source,{line:3}),[b]=state.provider.blocks;
 assert.deepEqual(b.layout,{media:true,width:100,align:'center'});
 const apply=(plan,prompt)=>ops.applyStudioAiPlan(source,parse,state,edit([plan]),[],undefined,prompt);
 const style={type:'layoutBlock',target:b.id,action:'style',width:65,align:'right'};
 const out=apply(style,'调整图表宽度到65%，靠右对齐');
 assert.match(out.source,/~~~svg\n<svg><\/svg>\n~~~\n\n\[qy-studio-width-[a-f0-9]{32}\]: #qy-studio-width-v1-65-right\n\n尾段/);
 assert.throws(()=>apply(style,'靠右对齐'),/宽度百分比/);
 const duplicate=apply({type:'layoutBlock',target:b.id,action:'duplicate'},'复制一下这个图表');
 assert.equal((duplicate.source.match(/<svg>/g)||[]).length,2);
});

test('AI duplicate rekeys original mindmap binding into a separately editable copy',async()=>{
 const ops=await modules,scenes=await import('../src/studio/scenes.mjs'),{mindMapSnapshot}=await import('../src/studio/studio-spec.mjs');
 const data={data:{text:'中心'},children:[{data:{text:'分支'},children:[]}]};
 const binding=scenes.encodeScene('mindmap','qy-studio-scene-'+'b'.repeat(32),data,mindMapSnapshot(data).markdown);
 const source='# 开头\n\n'+binding.snippet+'\n\n尾部',state=snapshot(ops,source,{line:3});
 const out=ops.applyStudioAiPlan(source,parse,state,edit([{type:'layoutBlock',target:state.provider.blocks[0].id,action:'duplicate'}]),[],undefined,'请复制这张导图');
 const items=scenes.sceneBindings(out.source,parse(out.source));
 assert.equal(items.length,2);assert.equal(items[0].id,binding.id);assert.notEqual(items[0].id,items[1].id);
 assert.deepEqual(items[0].source,items[1].source);
});

test('AI may choose a registered native scene without naming it in the prompt; the selected boundary and explicit veto still hold',async()=>{
 const ops=await modules,scenes=await import('../src/studio/scenes.mjs'),spec=await import('../src/studio/studio-spec.mjs');
 const source='原文甲\n\n原文乙';
 const catalog=[{id:'editable-map-fishbone',title:'鱼骨图',kind:'mindmap'}];
 const state=snapshot(ops,source,{line:3,catalog});
 const [anchor]=state.provider.blocks;
 assert.deepEqual(state.provider.catalog,catalog);
 const plan=edit([{type:'insertScene',target:anchor.id,id:'editable-map-fishbone',side:'before'}]);
 const board=async(ref)=>{
  assert.equal(ref.title,'鱼骨图');const id='qy-studio-scene-'+'e'.repeat(32),data={layout:'fishbone',data:{text:'原因'},children:[]};
  return {id,source:scenes.encodeScene('mindmap',id,data,spec.mindMapSnapshot(data).markdown).snippet};
 };
 const auto=await ops.prepareStudioAiSceneInsertion(source,state,plan,'请随便选一个图',board);
 const chosenSource=ops.applyStudioAiPlan(source,parse,state,plan,[],auto.token).source;
 assert.equal(scenes.sceneBindings(chosenSource,parse(chosenSource)).length,1);
 await assert.rejects(ops.prepareStudioAiSceneInsertion(source,state,plan,'不要插入鱼骨图',board),/不插入/);
 await assert.rejects(ops.prepareStudioAiSceneInsertion(source,state,edit([{...plan.operations[0],target:'b1'}]),'插入鱼骨图',board),/位置不在/);
 const prepared=await ops.prepareStudioAiSceneInsertion(source,state,plan,'在当前选中段前插入鱼骨图',board);
 const result=ops.applyStudioAiPlan(source,parse,state,plan,[3],prepared.token);
 assert.equal(result.steps[0].line,3);
 assert.match(result.source,/^原文甲\n\n(?:~~~|```)graph/u);
 assert.ok(result.source.endsWith('原文乙'));
 assert.equal(scenes.sceneBindings(result.source,parse(result.source)).length,1);
 assert.equal(result.source.split('\n')[result.lineMap.get(3)-1],'原文乙');
 assert.throws(()=>ops.applyStudioAiPlan(source,parse,state,structuredClone(plan),[],prepared.token),/准备校验/);
});
test('native insertion in blank document uses only the known catalog and forbids mixing plans',async()=>{
 const ops=await modules,scenes=await import('../src/studio/scenes.mjs'),spec=await import('../src/studio/studio-spec.mjs'),source='';
 const known={id:'editable-map-mindMap',title:'双向导图',kind:'mindmap'};
 const context=snapshot(ops,source,{catalog:[known]});
 const op={type:'insertScene',id:known.id,side:'after'},id='qy-studio-scene-'+'c'.repeat(32);
 let preparedCount=0;
 const prepare=async()=>{preparedCount++;const data={data:{text:'主题'}};return {id,source:scenes.encodeScene('mindmap',id,data,spec.mindMapSnapshot(data).markdown).snippet};};
 await assert.rejects(ops.prepareStudioAiSceneInsertion(source,context,edit([op,{type:'append',text:'另加一块'}]),'插入双向导图',prepare),/单独一轮/);
 await assert.rejects(ops.prepareStudioAiSceneInsertion(source,context,edit([{...op,id:'arbitrary-file'}]),'插入双向导图',prepare),/已登记/);
 assert.equal(preparedCount,0);
 const record=edit([op]),p=await ops.prepareStudioAiSceneInsertion(source,context,record,'插入双向导图',prepare);
 const out=ops.applyStudioAiPlan(source,parse,context,record,[],p.token);
 assert.equal(out.changedLines[0],1);assert.equal(scenes.sceneBindings(out.source,parse(out.source))[0].id,id);
});

test('selected local image uses only an opaque session catalog handle, preserves the anchor and rejects unselected media',async()=>{
 const ops=await modules,source='放置图片的段落。\n\n另一个段落。';
 const id='qy-image-'+'b'.repeat(64),uri='data:image/png;base64,iVBORw0KGgo=';
 const docParse=s=>md.parse(s,{references:{[id.toUpperCase()]:{href:uri,title:''}}});
 const handle={id:'chosen-local-image',title:'当前选中的本机图片',kind:'localImage'};
 const state=ops.buildStudioAiContext(source,docParse,{scope:'current',line:1,catalog:[handle]});
 assert.deepEqual(state.provider.catalog,[handle]);
 const op={type:'insertLocalImage',id:handle.id,side:'after',target:state.provider.blocks[0].id};
 const plan=edit([op]);let reads=0;
 const prep=async()=>{reads++;return {source:'![秘密\\[复核\\].png]['+id+']',asset:{id,uri}};};
 const a=ops.buildStudioAiContext(source,docParse,{scope:'current',line:1});
 await assert.rejects(ops.prepareStudioAiSceneInsertion(source,a,plan,'插入选中的图片',prep),/先在/);
 await assert.rejects(ops.prepareStudioAiSceneInsertion(source,state,plan,'不要插入选中的图片',prep),/明确要求/);
 assert.equal(reads,0);
 const prepared=await ops.prepareStudioAiSceneInsertion(source,state,plan,'插入选中的图片',prep);
 const applied=ops.applyStudioAiPlan(source,docParse,state,plan,[3],prepared.token);
 assert.equal(applied.steps[0].type,'insertLocalImage');
 assert.equal(applied.steps[0].line,3);
 assert.equal(applied.source.split('\n')[applied.lineMap.get(3)-1],'另一个段落。');
 assert.match(applied.source,/秘密\\\[复核\\\]/u);
 assert.equal(reads,1);
 await assert.rejects(ops.prepareStudioAiSceneInsertion(source,state,edit([{...op,target:'b2'}]),'插入选中的图片',prep),/本次授权范围/);
});

test('AI inserts exactly one registered page break at a whole-block boundary and leaves ordinary content/marks intact',async()=>{
 const ops=await modules;
 const engine=new MarkdownIt({html:false});
 const marker='<!-- qy-page-break -->';
 engine.block.ruler.before('hr','qy_page_break',(s,line,_end,silent)=>{
  if(s.blkIndent!==0||s.sCount[line]>3||s.src.slice(s.bMarks[line]+s.tShift[line],s.eMarks[line]).trimEnd()!==marker)return false;
  if(silent)return true;const tok=s.push('qy_page_break','div',0);tok.map=[line,line+1];s.line=line+1;return true;
 },{alt:['paragraph']});
 const parsePage=v=>engine.parse(v,{});
 const source='第一段\n\n第二段';
 const context=ops.buildStudioAiContext(source,parsePage,{scope:'current',line:3}),target=context.provider.blocks[0].id;
 const plan=edit([{type:'layoutBlock',action:'pageBreakBefore',target}]);
 const result=ops.applyStudioAiPlan(source,parsePage,context,plan,[1,3],undefined,'在第二段之前插入分页符');
 assert.equal(result.source,'第一段\n\n'+marker+'\n\n第二段');
 assert.deepEqual([...result.lineMap],[[1,1],[3,5]]);
 assert.deepEqual(result.changedLines,[3]);
 const after=ops.buildStudioAiContext(result.source,parsePage,{scope:'document',line:5});
 const [page]=after.provider.blocks.filter(x=>x.layout?.pageBreak===true);
 assert(page);assert(!page.text.includes('<!--'));
 const repeat=ops.applyStudioAiPlan(result.source,parsePage,after,
  edit([{type:'layoutBlock',action:'pageBreakBefore',target:after.provider.blocks.find(b=>b.line===5).id}]),[],undefined,'在第二段之前插入分页符');
 assert.match(repeat.message,/已有分页符/);
 assert.throws(()=>ops.applyStudioAiPlan(result.source,parsePage,after,
  edit([{type:'layoutBlock',action:'removePageBreak',target:after.provider.blocks[0].id}]),[],undefined,'移除分页符'),/不能用这个操作移除正文/);
 assert.throws(()=>ops.applyStudioAiPlan(result.source,parsePage,after,edit([{type:'delete',target:page.id}]),[],undefined,'删除当前块'),/授权范围/);
 const removed=ops.applyStudioAiPlan(result.source,parsePage,after,edit([{type:'layoutBlock',action:'removePageBreak',target:page.id}]),
  [5],undefined,'移除分页符');
 assert(!removed.source.includes(marker));assert.equal(removed.source.split('\n')[removed.lineMap.get(5)-1],'第二段');
 assert.throws(()=>ops.applyStudioAiPlan(source,parsePage,context,plan,[],undefined,'不要插入分页符'),/不允许/);
});

test('bounded document scope keeps late selected and terminal blocks and counts omissions accurately',async()=>{
 const ops=await modules;
 const parts=Array.from({length:85},(_,i)=>'正文段落 '+(i+1)+'，独立文本。');
 const source=parts.join('\n\n');
 const state=snapshot(ops,source,{scope:'document',line:139});
 const {provider}=state,ids=provider.blocks.map(e=>e.id);
 assert.deepEqual(provider.coverage,{total:85,sent:48,withText:48});
 assert.equal(ids.length,48);
 assert.equal(ids[0],'b1');assert.equal(ids.at(-2),'b70');assert.equal(ids.at(-1),'b85');
 assert.equal(provider.canAppend,true);
 assert.equal(ids.includes('b69'),false);
 assert.deepEqual(provider.blocks.map(e=>e.line),provider.blocks.map(e=>e.line).sort((a,b)=>a-b));
 assert.equal(apply(ops,source,state,edit([{type:'replace',target:'b70',text:'只修改末段'}])).source,parts.map((v,i)=>i===69?'只修改末段':v).join('\n\n'));
 assert.throws(()=>apply(ops,source,state,edit([{type:'replace',target:'b69',text:'不在范围'}])),/授权/);
 assert.equal(snapshot(ops,source,{line:139}).provider.coverage,undefined);
});
