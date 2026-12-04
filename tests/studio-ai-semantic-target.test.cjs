const test=require('node:test'),assert=require('node:assert/strict');
const MarkdownIt=require('markdown-it'),md=new MarkdownIt(),parse=s=>md.parse(s,{});
const mod=import('../src/studio/ai-semantic-target.mjs');
const doc=[
 '# 文档原题','','## 一组','','共有词 甲。','','~~~mermaid','sequenceDiagram',' A->>B: 消息','~~~','',
 '## 二组','','共有词 乙。','','~~~echarts','{"series":[{"type":"sankey","name":"分流"}]}','~~~','',
 '~~~echarts','{"series":[{"type":"pie","radius":["30%","60%"]}]}','~~~','',
 '~~~mermaid','flowchart LR',' A --> B','~~~','',
 '~~~js','let x=10','~~~',''
].join('\n');
test('local semantic address intersects title, type, chapter, existing quote, line, ordinal and a real selection',async()=>{
 const {resolveStudioSemanticTarget:r}=await mod;
 const hit=(t,pin=null)=>r(doc,parse,t,pin);
 assert.deepEqual(hit({kind:'title'}),{line:1});
 assert.match(hit({kind:'heading'}).message,/3 个/);
 assert.deepEqual(hit({kind:'paragraph',anchor:'二组',quote:'共有词'}),{line:14});
 assert.deepEqual(hit({kind:'paragraph',quote:'共有词'},5),{line:5});
 assert.deepEqual(hit({kind:'heading',ordinal:2}),{line:3});
 assert.match(hit({kind:'paragraph',quote:'未出现'},5).message,/没有找到/);
 assert.match(hit({kind:'selected'}).message,/点选/);
 assert.deepEqual(hit({kind:'selected'},29),{line:29});
 assert.deepEqual(hit({kind:'text',line:14}),{line:14});
 assert.deepEqual(hit({kind:'component',quote:'分流'}),{line:16});
 for(const [kind,line] of [['sankey',16],['donut',20],['sequence',7],['flow',24],['code',29]])assert.deepEqual(hit({kind},5),{line});
 assert.match(hit({kind:'echarts'}).message,/2 个/);
 assert.match(hit({kind:'document'}).message,/没有指定/);
});
test('all editable diagram families are addressed by their source declaration, not by command wording',async()=>{
 const {resolveStudioSemanticTarget:r}=await mod;
 const declarations={state:'stateDiagram-v2',mindmapDiagram:'mindmap',gantt:'gantt',erDiagram:'erDiagram',classDiagram:'classDiagram',timeline:'timeline',flow:'graph TD',sequence:'sequenceDiagram'};
 for(const [kind,header] of Object.entries(declarations)){
  const source=['# 不要改','','~~~mermaid','%% 注释',header,'~~~'].join('\n');
  assert.deepEqual(r(source,parse,{kind},1),{line:3});
 }
 for(const kind of ['svg','graph','dashboard','qingyue-ui']){
  assert.deepEqual(r('~~~'+kind+'\n{}\n~~~',parse,{kind},null),{line:1});
 }
 assert.match(r('> ~~~mermaid\n> graph TD\n> A --> B\n> ~~~',parse,{kind:'flow'},null).message,/嵌在/);
});
test('child field hints intersect across local candidates and never override a missing explicitly named title or a conflicting old value',async()=>{
 const {resolveStudioSemanticTarget:r}=await mod;
 const source=['~~~dashboard','{"title":"西区指标","metrics":[{"label":"连接峰值"},{"label":"待审核"}]}','~~~','',
  '~~~dashboard','{"title":"东区指标","metrics":[{"label":"温度变化"},{"label":"待审核"}]}','~~~'].join('\n');
 const select=(t,p)=>r(source,parse,t,null,p);
 assert.deepEqual(select({kind:'dashboard',hints:['温度变化','待审核']},'东区有温度变化、待审核两个字段'),{line:5});
 assert.match(select({kind:'dashboard',hints:['待审核']},'改一下待审核指标').message,/2 个/);
 assert.match(select({kind:'dashboard',hints:['温度变化','连接峰值']},'温度变化和连接峰值不对').message,/没有找到/);
 assert.match(select({kind:'dashboard',anchor:'北区面板',hints:['温度变化']},'名为北区面板的图，修改温度变化').message,/没有找到/);
 assert.match(select({kind:'dashboard',quote:'未登记数据',hints:['温度变化']},'请把“未登记数据”改短，同时检查温度变化').message,/没有找到/);
 assert.deepEqual(select({kind:'dashboard',anchor:'东区指标',hints:['不存在的子字段']},'东区指标增加不存在的子字段'),{line:5});
});
test('overloaded chart/field nouns require independent visible evidence; outer IDs are not inferred from an inner ordinal',async()=>{
 const {resolveStudioSemanticTarget:r}=await mod;
 const src=['~~~dashboard','{"title":"设备概览","metrics":[{"label":"拓扑图"}]}','~~~','',
  '~~~echarts','{"series":[{"type":"gauge","data":[{"name":"占用率","value":42}]}]}','~~~'].join('\n');
 assert.deepEqual(r(src,parse,{kind:'graph',anchor:'概览面板'},null,'把概览面板的拓扑图数字调整为 9'),{line:1});
 assert.deepEqual(r(src,parse,{kind:'dashboard',quote:'占用率'},null,'仪表盘上的占用率改成60'),{line:5});
 assert.match(r(src,parse,{kind:'dashboard',line:1,quote:'占用率'},null,'把第1行仪表盘上的占用率改成60').message,/没有找到/);
 assert.match(r(src,parse,{kind:'dashboard',ordinal:2},null,'把第二个面板改名').message,/没有找到/);
});
test('a semantic edit preserves the requested heading/document structure and never mutates another block',async()=>{
 const {guardStudioSemanticReply:guard}=await mod;
 const block={kind:'heading_open',editable:true,id:'b2',text:'## 原来的标题'};
 const replace=(text,target='b2')=>({kind:'edit',summary:'改标题',operations:[{type:'replace',target,text}]});
 const checked=guard(replace('新的标题'),'modify',block,false,parse);
 assert.equal(checked.operations[0].text,'## 新的标题');
 const setext={...block,text:'原标题\n==='};
 assert.equal(guard(replace('新标题'),'modify',setext,false,parse).operations[0].text,'新标题\n===');
 for(const bad of [replace('# 错误层级'),replace('## 正标题\n\n夹带改写'),replace('标题','b1'),{kind:'edit',operations:[{type:'delete',target:'b2'}]}]){
  assert.throws(()=>guard(bad,'modify',block,false,parse));
 }
 assert.throws(()=>guard(replace('## 改写'),'create',block,false,parse));
 const add={kind:'edit',operations:[{type:'append',text:'新正文'}]};
 assert.equal(guard(add,'create',undefined,true,parse),add);
 assert.throws(()=>guard(add,'create',block,false,parse));
});
test('incomplete model address can recover two independent facts from affirmative clauses, but a protected area or a shared field alone cannot select a chart',async()=>{
 const {resolveStudioSemanticTarget:r}=await mod;
 const chart=no=>['~~~echarts',JSON.stringify({series:[{name:'件数',type:'bar',data:[no,31]}],xAxis:{data:['上午','下午']}}),'~~~'].join('\n');
 const doc=['# 早班记录','','## 一车间','',chart(50),'','## 二车间','',chart(67)].join('\n');
 const find=p=>r(doc,parse,{kind:'unknown'},null,p);
 assert.deepEqual(find('二车间的上午件数再补一下。别动一车间。'),{line:11});
 assert.deepEqual(find('一车间照旧。二车间的上午需要补录。'),{line:11});
 assert.match(find('上午的件数需要补录。').message,/没有找到|请/);
 assert.match(find('其他地方照旧，一车间和二车间的上午件数都要调整。').message,/没有找到|请/);
 assert.match(find('下午件数要调整，二车间别动。').message,/没有找到|请/);
 assert.match(find('二车间需要做个调整。').message,/没有找到|请/);
});
test('an actual heading and affirmative context resolve paraphrases with no anchor or with an ordinary section suffix; duplicate old text stays scoped',async()=>{
 const {resolveStudioSemanticTarget:r}=await mod;
 const src='# 任务\n\n## 安装\n\n工单由**王工**复核。\n\n## 验收\n\n工单由**王工**确认。';
 assert.deepEqual(r(src,parse,{kind:'paragraph'},null,'验收那里别写这么啰嗦，正文留一句就行。'),{line:9});
 assert.deepEqual(r(src,parse,{kind:'text',quote:'王工',anchor:'安装小节'},null,'安装小节里的王工改称陈工，验收的人不变。'),{line:5});
 assert.deepEqual(r(src,parse,{kind:'text',quote:'王工'},null,'安装这一章里的王工改称陈工，验收不变。'),{line:5});
 assert.match(r(src,parse,{kind:'text',quote:'王工',anchor:'检修小节'},null,'检修小节里的王工改称陈工，验收不变。').message,/没有找到/);
 assert.match(r(src,parse,{kind:'text',quote:'王工',anchor:'安装小节'},null,'名为安装小节的章节，王工改称陈工。').message,/没有找到/);
});
