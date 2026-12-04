'use strict';
const kinds='selected document title heading paragraph text code component mermaid flow sequence state gantt erDiagram classDiagram timeline mindmapDiagram mindmap whiteboard svg data echarts graph dashboard qingyue-ui table unknown bar line area pie donut scatter sankey radar heatmap treemap funnel gauge tree sunburst boxplot candlestick pictorialBar parallel map'.split(' ');
const SYSTEM=[
 require('./studio-ai-identity.cjs'),
 require('./studio-ai-capabilities.cjs').productOverview,
 '这一步只看到用户本轮的话，未读过文档。分辨用户想让编辑器实际改动、只是提问、还是缺少信息；不自己生成文稿，不调用工具。问名字或身份是聊天，在 message 中直接回答用户，不解释内部步骤。只返回一个 JSON，不写围栏。',
 '自然语言、口语、间接要求都按语义判断。明确请求编辑返回 {"kind":"edit","action":"modify","target":{"kind":"..."}}。新建/添加用 action=create；此时 target 指插入锚点，不是要创建的内容，没有指定位置就是 document。仅聊天/怎么做/明确不要执行时不返回 edit：一般提问返回 {"kind":"chat","message":"简短回答"}；必须读正文才能回答或意图不清返回 {"kind":"clarify","message":"简短提问"}。',
 'target.kind 取下列之一：'+kinds.join(', ')+ '。主标题=title，小节标题=heading，文字段落=paragraph，电子图的节点属于其图种（例如桑基=sankey、饼图=pie），原生导图=mindmap、Mermaid思维导图=mindmapDiagram。所选项可用 selected；单处修改但种类实在不明用 unknown 而非 document。',
 '先区分容器与容器内的对象：图、指标面板、段落是容器；节点/切片/滑块/坐标/行列/端口/刻度是它的属性或子对象。kind 描述最外层对象，不是其内某个指标的名称；dashboard 指多指标面板，gauge 指刻度盘，graph 指关系网络，qingyue-ui 指可交互计算器。子对象的序号不能用作外层容器的序号。对富元素种类拿不准就用 component，而不是 document 或正文。',
 'target.quote 是用户提供的目标段落或标题的原有字面文字；target.anchor 只用于明确的外层章节名或图表名称/标题（如“南区小节下”），绝不把泛称、比喻或对内容的整体描述填入 anchor。line 仅明确的源行；ordinal 仅整幅图/整段文字的序号。对富图表内部元素可选 hints 数组，取用户原话中 1–4 个可能在该对象中出现的简短现有原值、分支名、旧节点名，每个分别列出。不能把整段自然语言拼成一个必须精确匹配的名称，不得拿新值/不要动的对象作定位，不猜数据。'
].join('\n');
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
function intentMessages(x){
 if(!object(x)||Object.keys(x).length!==1||typeof x.prompt!=='string'||!x.prompt.trim()||x.prompt.length>4000||x.prompt.includes('\0'))throw Error('意图判断只能发送本轮指令。');
 return [{role:'system',content:SYSTEM},{role:'user',content:x.prompt.trim()}];
}
function chinese(n){
 if(n<10)return '零一二三四五六七八九'[n];
 if(n<100)return (n<20?'':'零一二三四五六七八九'[Math.floor(n/10)])+'十'+(n%10?'零一二三四五六七八九'[n%10]:'');
 return '';
}
function parseIntent(content,prompt){
 const clarify=()=>({kind:'clarify',message:'请指明要改的原文字、标题、图名或位置。没有发送正文，也没有写入。'});
 let x;try{x=JSON.parse(content.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i,'$1'));}catch{return clarify();}
 if(!object(x))return clarify();
 if(['clarify','chat'].includes(x.kind)&&typeof x.message==='string'&&x.message.trim()&&x.message.length<=4000)return {kind:x.kind,message:x.message.trim()};
 if(x.kind!=='edit'||!['modify','create'].includes(x.action)||!object(x.target)||!kinds.includes(x.target.kind)||Object.keys(x.target).some(k=>!['kind','quote','anchor','line','ordinal','hints'].includes(k)))return clarify();
 const t={kind:x.target.kind},p=prompt.normalize('NFKC').toLowerCase();
 if(x.target.hints!=null){
  const h=x.target.hints;if(!Array.isArray(h)||h.length>4||h.some(v=>typeof v!=='string'||!v.trim()||v.length>4000||!p.includes(v.trim().normalize('NFKC').toLowerCase())))return clarify();
  if(h.length)t.hints=[...new Set(h.map(v=>v.trim()))];
 }
 for(const k of ['quote','anchor']){const v=x.target[k];if(v==null||v==='')continue;if(typeof v!=='string'||v.length>4000||!v.trim()||!p.includes(v.trim().normalize('NFKC').toLowerCase()))return clarify();t[k]=v.trim();}
 for(const k of ['line','ordinal']){const n=x.target[k];if(n==null)continue;if(!Number.isSafeInteger(n)||n<=0||n>100000)return clarify();
  const digits=String(n)+(chinese(n)?'|'+chinese(n):'')+(n===2?'|两':'');
  const evidenced=k==='line'?new RegExp('(?:第\\s*)?(?<![0-9])(?:'+digits+')\\s*行|\\bline\\s+'+n+'\\b','iu').test(p):
    new RegExp('第\\s*(?:'+digits+')(?![0-9])|(?:^|\\W)'+n+'(?:st|nd|rd|th)\\b','iu').test(p)||
    n===1&&/(?:首[段节章图行]|开头|起首|开篇|最前|\bfirst\b)/iu.test(p)||n===2&&/\bsecond\b/i.test(p)||n===3&&/\bthird\b/i.test(p);
  if(!evidenced)return clarify();t[k]=n;
 }
 return {kind:'edit',action:x.action,target:t};
}
module.exports={intentMessages,parseIntent};
