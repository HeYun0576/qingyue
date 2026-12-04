// Shared synthetic inputs and disk assertions. No Electron, model, profile or IO
// other than bundled fixture reads is required to enumerate the QA catalogue.
const textCases=[
 ['title','这篇笔记的门面太口语了，就用「交付进度简报」作整篇的名字吧。','# 交付进度简报\n'],
 ['body','风险说明下面那一段用一句话交代：周五前完成复核。','周五前完成复核。'],
 ['heading','风险说明这个小节名字不准确，叫作待办风险更合适。','## 待办风险\n']
].map(([id,prompt,value])=>{
 const markdown='# 十二月小结\n\n项目如期启动。\n\n## 风险说明\n\n旧说明很长，尚未明确何时复核。\n\n## 附录\n\n其他事项保持不动。\n';
 const from={title:'# 十二月小结\n',body:'旧说明很长，尚未明确何时复核。',heading:'## 风险说明\n'}[id];
 return {id,prompt,markdown,verify:(b,a)=>{if(a!==b.replace(from,value))throw Error('指定文字或相邻正文不符合预期');return true;}};
});
function crossCases(){
 const make=(name,n)=>JSON.stringify({title:{text:name+'交付数量'},xAxis:{type:'category',data:['周一','周二']},yAxis:{type:'value'},series:[{name:'数量',type:'bar',data:[n,18]}]});
 const a=make('北区',20),b=make('南区',22),prefix='# 交付通报\n\n## 北区\n\n~~~echarts\n'+a+'\n~~~\n\n## 南区\n\n~~~echarts\n',end='\n~~~\n\n本段记录原始的确认过程。\n',markdown=prefix+b+end;
 const check=(n)=>(before,after)=>{
  if(before!==markdown||!after.startsWith(prefix)||!after.endsWith(end))throw Error('改错图、邻文或源结构');
  require('node:assert/strict').deepEqual(JSON.parse(after.slice(prefix.length,-end.length)),JSON.parse(make('南区',n)));
 };
 return [{id:'mixed-region',markdown,prompt:'补录一下南区的周一数量，现在应该是 118。北区别动。',verify:check(118)},
  {id:'mixed-ordinal',markdown,prompt:'第二张柱状图里周一那根柱子请按 125 录入，别动周二。',verify:check(125)},
  {id:'ambiguous',markdown,prompt:'柱状图里周一的数量应该是 111。',expected:'no-write'},
  {id:'discuss',markdown,prompt:'只讨论、不修改。这里的两个柱状图适合放在一起比较吗？',expected:'no-write'}];
}
function nodeAndInlineCases(){
 const markdown='# 版本评审\n\n## 研发\n\n本轮由**张工**复核，其他成员旁听。\n\n## 采购\n\n本轮由**张工**确认预算。\n';
 const flow='# 交付计划\n\n~~~mermaid\nflowchart TD\n A[需求确认] --> B[原型设计]\n B --> C[功能开发]\n C --> D[测试验收]\n D --> E[发布归档]\n~~~\n\n这段文字保持不变。\n';
 const code='# 参数配置\n\n~~~python\ntimeout = 30\nretries = 2\n~~~\n\n重试策略在上方代码中。\n';
 const exact=expected=>(before,after)=>require('node:assert/strict').equal(after,expected);
 return [
  {id:'inline-owner',markdown,prompt:'研发小节的负责人已经交接，张工改称李工；采购的人不变，别动加粗样式。',verify:exact(markdown.replace('**张工**复核','**李工**复核'))},
  {id:'flow-multiple',markdown:flow,prompt:'流程第一站叫“需求梳理”，中间负责开发的那站改叫“功能实现”，收尾那一站叫“交付留档”。其余节点和连线照旧。',verify:exact(flow.replace('需求确认','需求梳理').replace('功能开发','功能实现').replace('发布归档','交付留档'))},
  {id:'code-regression',markdown:code,prompt:'Python 例子里超时放宽到 45，重试次数照旧。',verify:exact(code.replace('timeout = 30','timeout = 45'))},
 ];
}
async function catalog(group='edits'){
 if(group==='authoring')return require('../tests/studio-authoring-fixtures.cjs').fixtures;
 if(group!=='edits')throw Error('未知测试组');
 const originals=[...textCases,...(await import('../tests/studio-ai-real-fixtures.mjs')).fixtures,...crossCases(),...nodeAndInlineCases()];
 const reword=[
  ['title','reword-title','文档顶上那行名字换掉吧，我想叫它「交付进度简报」。'],
  ['body','reword-body','风险说明那块别说这么绕，正文就留“周五前完成复核。”这一句。'],
  ['flow','reword-flow','最上面用户提问的那个流程框，用“收集问题”这四个字就够了。'],
  ['svg','reword-svg','图左手边的入口牌子写“业务入口”就好，右边保持原状。']
 ];
 return [...originals,...reword.map(([base,id,prompt])=>({...originals.find(f=>f.id===base),id,prompt}))];
}
module.exports={catalog};
