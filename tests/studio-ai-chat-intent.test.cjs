const test=require('node:test'),assert=require('node:assert/strict');
test('greetings, questions, samples and negative instructions do not enter document operation',async()=>{
 const {routeStudioAiPrompt:route}=await import('../src/studio/ai-chat-intent.mjs');
 for(const text of ['你好啊','谢谢！','hi','这段不准发送','如何修改当前文档的图表？','请问怎么操作画布？','帮我解释如何修改正文','编辑正文怎么做？','“删除当前正文”是什么意思？','请不要删除正文','只给我解释一下图表','聊天：把当前段落改短','操作正文：你好','选中一个图表之后怎么修改？'])
  assert.equal(route(text).kind,'chat',text);
});
test('explicit document actions are distinct from chat',async()=>{
 const {routeStudioAiPrompt:route}=await import('../src/studio/ai-chat-intent.mjs');
 for(const text of ['把当前段落改写一遍','请在此段后插入一个白板','选列验收：按两列画图','帮我润色所选段落','用这张表生成柱状图','把刚才那张图换成折线','请删除这个节点','改成右对齐的图表','删除这一段','Rewrite the selected paragraph','操作正文：换成蓝色'])
  assert.equal(route(text).kind,'edit',text);
 assert.equal(route('操作正文：换成蓝色').text,'换成蓝色');
});

test('editing uses the document by default without overrides, but explicit selection stays scoped',async()=>{
 const {studioAiEditScope:scope}=await import('../src/studio/ai-chat-intent.mjs');
 assert.equal(scope('重新整理章节标题'),'document');
 assert.equal(scope('把整篇文档的首尾两段分别改写',true),'document');
 assert.equal(scope('润色当前段落'),'current');
 assert.equal(scope('换成蓝色',true),'current');
 assert.equal(scope('用我选的两列画图',false,true),'current');
 assert.equal(scope('移动当前段落到保留段之前'),'document');
});

test('ordinary Studio authoring commands preserve the instruction, including a colon and literal content',async()=>{
 const {routeStudioAiPrompt:route}=await import('../src/studio/ai-chat-intent.mjs');
 for(const text of ['插入代码块：print("hello")','创建一个段落：项目背景','生成一个 Python 代码块','在代码块后添加文字','帮我写一段介绍','创建一张饼图','编辑图表标题：月度销量','更新图表标题，不要修改其他内容','写一段文字，其余部分不要编辑','Generate a Python code block','文末新增代码块','这张图表换成折线图','这段文字太长了，帮我精简一下']){
  assert.deepEqual(route(text),{kind:'edit',text});
 }
 for(const text of ['示例：删除正文','“插入代码块”是什么意思？','新增代码块应该怎么做？','修改代码块需要注意什么？','把第 3 行改成标题，但不要发送正文','只讨论怎么编辑代码块','在当前文档里有哪些图表？']){
  assert.equal(route(text).kind,'chat',text);
 }
});

test('an explicit mode resolves ambiguous authoring but does not override a refusal or explicit chat',async()=>{
 const {routeStudioAiPrompt:route}=await import('../src/studio/ai-chat-intent.mjs');
 const terse='更紧凑一点';
 assert.equal(route(terse,false,'auto').kind,'chat');
 assert.equal(route(terse,false,'edit').kind,'edit');
 for(const text of ['不要删除正文','不要修改其他内容','聊天：修改图表标题','如何修改当前代码块？'])assert.equal(route(text,false,'edit').kind,'chat',text);
 for(const text of ['编辑正文：更新标题','插入代码块：示例','把文档内容清空','修改第 1 行：标题'])assert.equal(route(text,false,'chat').kind,'chat',text);
});

test('distinguishes editing code in place from creating code, inserting a neighbor, and pasted replacement text',async()=>{
 const {studioAiCodeRequest:code}=await import('../src/studio/ai-chat-intent.mjs');
 for(const text of ['帮我修改代码块，去掉调试日志','编辑这段代码：改用循环','给这段代码添加注释','把代码块里的日志改成调试级别'])assert.deepEqual(code(text),{instruction:text,quote:''},text);
 for(const text of ['插入一个代码块','在代码块后增加说明','修改代码块后面的说明文字','请问如何修改代码块？'])assert.equal(code(text),undefined,text);
 const replacement='修改代码块：\nconsole.log("new")';assert.deepEqual(code(replacement),{instruction:replacement,quote:''});
 const quoted='~~~js\nconsole.log("old")\n~~~\n修改这段代码：改用箭头函数';
 assert.deepEqual(code(quoted),{instruction:'修改这段代码：改用箭头函数',quote:'console.log("old")'});
});

test('anchored editing stays local, explicit document destinations take priority; selector only allows chart creation',async()=>{
 const {studioAiEditScope:scope,studioAiChartColumnTask:chart}=await import('../src/studio/ai-chat-intent.mjs');
 for(const text of ['编辑选中的文字','编辑选中的代码块','修改当前的文本'])assert.equal(scope(text),'current',text);
 assert.equal(scope('调整整个图表的布局',true),'current');
 assert.equal(scope('在文末添加代码块',true),'document');
 for(const text of ['选列验收：按两列画图','选中数据生成一张折线图','依据表格创建柱状图'])assert.equal(chart(text),true,text);
 for(const text of ['插入一段正文','修改图表标题','更新代码块'])assert.equal(chart(text),false,text);
});

test('reported follow-ups are document edits even without conversation history',async()=>{
 const ai=await import('../src/studio/ai-chat-intent.mjs');
 const flow='再帮我把那个流程图改成：需求确认一、原型设计一、功能开发一、测试验收二、发布归档二。';
 const line='你再帮我把33行的“后续行动”改成“后续计划”。';
 for(const text of [flow,line,'您再帮忙把那个图表标题改成：工作日程']){
  assert.deepEqual(ai.routeStudioAiPrompt(text),{kind:'edit',text},text);
  assert.equal(ai.routeStudioAiPrompt(text,false,'chat').kind,'chat',text);
 }
 assert.equal(ai.studioAiFlowchartRequest(flow),true);
 assert.equal(ai.studioAiEditScope(flow), 'current');
 assert.deepEqual(ai.studioAiLineRange(line),{start:33,end:33});
 assert.equal(ai.studioAiLineScopeLabel({start:33,end:33}),'正文第 33 行');
 for(const text of ["麻烦你再帮我将 第 33 行 的 'A' 替换为 'B'。",'请把 ３３ 行里的「 A 」改为「 B 」','把第 33 行中的 "A" 换成 "B"','把 33 行的『后续行动』改成『新标题』']){
  assert.deepEqual(ai.studioAiLineRange(text),{start:33,end:33},text);
 }
});

test('existing flow target excludes neighbors, new diagrams, explanations and refusals',async()=>{
 const ai=await import('../src/studio/ai-chat-intent.mjs');
 for(const text of ['创建一个流程图','在流程图后插入一段文字','把那个流程图之后的段落改成标题','怎么把那个流程图改成横向？','别把那个流程图改成横向','把标题“流程图”改成“图”'])assert.equal(ai.studioAiFlowchartRequest(text),false,text);
 for(const text of ['你再解释一下怎么把第33行改成标题？','你再帮我看看怎么把那个流程图改成横向','请别把第 33 行的“甲”改成“乙”','再帮我把那个流程图改成横向，但不要发送正文','把那个流程图改成：甲、乙、丙，但不要执行','把第33行“甲”换成“乙”，只做预览','仅聊天：你再帮我把33行的“甲”改成“乙”']){
  assert.equal(ai.routeStudioAiPrompt(text,false,'edit').kind,'chat',text);
 }
 assert.equal(ai.studioAiLineRange('再帮我把第33行之后的第48行的“甲”改成“乙”'),undefined);
});

test('turn dispatch hands unfamiliar language and ungrounded known verbs to the same document-free semantic gate',async()=>{
 const {studioAiTurnRoute:route}=await import('../src/studio/ai-chat-intent.mjs');
 for(const text of ['开头那几句太像通知了，想要更像同事之间说话','那个绿色的家伙，给它瘦个身','图上的颜色有点闷','把第二张图表改成折线图','请把名为“交付风险”的图表标题缩短','润色标题','写一段背景介绍','今晚吃什么？']){
  assert.deepEqual(route(text),{kind:'semantic',text},text);
 }
 assert.equal(route('把第二张图表改成折线图',{bound:true,mode:'edit'}).kind,'semantic');
 assert.equal(route('把当前段落改写一遍',{bound:true}).kind,'edit');
 assert.equal(route('把当前段落改写一遍',{bound:false}).kind,'semantic');
 for(const text of ['帮我改写整篇文档','改写第3行：短一些','把代码块改成示例代码','请在这里插入分页符','请插入一个内置模板'])assert.equal(route(text).kind,'edit',text);
 assert.equal(route('按两列画图',{columns:true}).kind,'edit');
});

test('positive and negative local authorities precede the semantic gate',async()=>{
 const {studioAiTurnRoute:route,studioAiSemanticMayEdit:mayEdit}=await import('../src/studio/ai-chat-intent.mjs');
 for(const text of ['你好','如何使用图表？','聊天：把第二张图表改成折线图','示例：改写我的文档','请不要修改图表','我不同意你动这张图','还是先别擅自改这个标题','把流程图改成横向，但是不要执行']){
  assert.equal(route(text,{mode:'edit',bound:true}).kind,'chat',text);
  assert.equal(mayEdit(text),false,text);
 }
 for(const text of ['这处是不是应该留白？','这张图呢','我想知道段落的作用','是否该换种顺序','看下这张图要不要改','这段会不会读起来很奇怪'])assert.equal(mayEdit(text),false,text);
 for(const text of ['把第二张图表标题改为“为什么？”','前言太像通知了，想让它读起来像同事在说话'])assert.equal(mayEdit(text),true,text);
 assert.equal(route('开头几句不太顺',{mode:'chat'}).kind,'chat');
 assert.equal(route('你再帮我把33行的“后续行动”改成“后续计划”。').kind,'edit');
});

test('permission is clause-scoped: an explicit edit plus a named keep-out goes through intent-only routing, in either order',async()=>{
 const {studioAiHasScopedKeep:constrained,studioAiTurnRoute:route,studioAiSemanticMayEdit:mayEdit}=await import('../src/studio/ai-chat-intent.mjs');
 const pairs=[
  ['请将甘特图图片资源分组的存储设计任务重命名为资源设计','时间安排不用动'],
  ['请把双轴图一月份的流量值由 32 调整为 36','不动折线'],
  ['请把纠错示意图里发送端这个标签改叫发送设备','接收端不要动'],
  ['请把陌生插件上三角旗帜换成“晴天”','不改分岔基准'],
  ['请修改六月的标签','所有日期保持不变'],
  ['rename the upstream beacon','do not change the downstream beacon'],
 ];
 for(const [action,keep] of pairs)for(const text of [action+'，'+keep+'。',keep+'；'+action+'。']){
  assert.equal(constrained(text),true,text);assert.equal(mayEdit(text),true,text);
  assert.deepEqual(route(text,{bound:true,mode:'edit'}),{kind:'semantic',text},text);
  assert.equal(route(text,{mode:'chat'}).kind,'chat',text);
 }
 assert.equal(route('请把左标签改叫新标签但不动边栏').kind,'semantic');
 for(const text of ['只给建议，不需要执行，看下标题怎么改','请求只问尚未授权编辑，不动右边，左边修改为置顶']){
  assert.equal(route(text,{mode:'edit',bound:true}).kind,'chat');assert.equal(mayEdit(text),false);
 }
 for(const text of ['时间安排不用动','不改分岔基准','发送端保持不变','改右侧标题，文档不要动','不要改正文；修改右侧标题','把标题换了，但只聊天','接收端不要动，给我解释如何修改发送端','请把接收端改叫网关，原文保持不变','接收端不要动，修改另一侧的标题吗？','不要修改任何东西，左侧标题改短','右侧不要动，先别，左侧请改名','示例：请修改左侧名，右侧不动']){
  assert.equal(route(text,{bound:true,mode:'edit'}).kind,'chat',text);assert.equal(mayEdit(text),false,text);
 }
});
