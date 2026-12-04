// Separately selected QA group (never changes Phase 202's 57 edit fixtures).
'use strict';
const assert=require('node:assert/strict');
const archive='# 班级读书会\n\n本页的借阅约定原样保留。\n\n- 归还日期：周五\n- 保管员：阿禾\n';
const events='# 天文社观察日记\n\n原始编号 AST-817；这段记录不可替换。\n';
const exactFlowLabel='把《社区阅览室值班手记》放在登记台上，先核对当天的归还清单，再请接班伙伴一起检查书架照明和阅读座位是否完好。遇到读者提出的维修意见，请在记录本中写明位置、时间和现象，交接时逐项复述，不要用一句已处理代替具体说明。完成确认后，再把需要下一班继续跟进的事项整理到提醒栏，让每一位新来的志愿者都能按照相同的步骤了解现场情况，及时帮助有需要的读者找到合适的服务。';
const exactTimelineLabel='为让更多孩子看见星空，社员举办第一场“夜空开放日”，把《城市观星指南》分发给来访者，请大家先学习辨认北斗七星，再轮流使用望远镜查看月面的环形山。活动结束前，志愿者逐一收集家长与老师的建议，约定下一次增加面向初学者的讲解时段，并把所有观测记录、天气信息和器材使用心得整理成册，留给后续参加的同学，帮助每个孩子在熟悉的街区重新发现天空的细节，亲手记录属于自己的第一次观测。';
const timelinePairs=[['2016','筹建社团'],['2020','扩建观测台'],['2024',exactTimelineLabel]];
const pipeEvents=[['2016年｜组建','招募|培训志愿者'],['2020年|扩建','整理｜归档观测资料']];
const timelineSource=s=>{const block=s.match(/(?:`{3}|~{3})mermaid\s*\r?\n(timeline\s*\r?\n[\s\S]*?)\r?\n(?:`{3}|~{3})/iu)?.[1];assert(block,'必须落盘为可编辑时间轴');return block;};
function verifyLiteralPipeEvents(source){
 // Only entity-decode after tokenising Mermaid syntax. The check is
 // independent of Studio's own parser so a lossy import/export cannot
 // make two differently split events look equivalent.
 const literal=s=>s.trim().replace(/&?#(124|65372);/gu,(_,n)=>String.fromCodePoint(Number(n)));
 const rows=source.trim().split(/\r?\n/u).slice(1).map(s=>s.trim()).filter(s=>s&&!/^(?:title |section |%%)/u.test(s));
 assert.deepEqual(rows.map(s=>s.split(/\s*:\s*/u).map(literal)),pipeEvents,'时期或事件被截断、替换或拆成多个事件');
}
const productAnswer=text=>typeof text==='string'&&text.includes('轻阅studio')&&!/(?:意图(?:和目标)?解析器|意图判断器|意图分类器|intent (?:parser|classifier))/iu.test(text);
function identityCallProof(mode,calls){
 if(!Array.isArray(calls)||!calls.length||calls.length>2||!calls.at(-1)?.identityVerified)return false;
 if(mode==='chat')return calls.length===1&&calls[0].phase==='chat'&&calls[0].result==='text';
 return calls.every((c,i)=>c.phase==='intent'&&['chat','answer','clarify'].includes(c.result)||i===calls.length-1&&c.phase==='chat'&&c.result==='text');
}
const dateLines=(s)=>s.split(/\n/u).filter(l=>/(?:1[89]|20)\d{2}/u.test(l));
function checkDocument(before,after,fx){
 assert.equal(typeof after,'string');
 assert(after.startsWith(before),'损伤了合成文档原有前缀');
 const add=after.slice(before.length).trim();
 assert(add.length>0,'没有新增内容');
 assert(!/(?:待补充|待填写|此处插入|\{\{[^}]+\}\})/u.test(add),'含未填模板');
 const body=add.replace(/(?:`{3}|~{3})[^\n]*\n[\s\S]*?\n(?:`{3}|~{3})/gu,'');
 const han=(body.match(/\p{Script=Han}/gu)||[]).length;
 assert(han>=fx.min&&han<=fx.max,'篇幅异常：围栏外正文有 '+han+' 个汉字');
 assert(body.split(/\n/u).some(l=>(l.match(/\p{Script=Han}/gu)||[]).length>=33),'缺少完整叙述段落');
 for(const re of fx.features)assert(re.test(add),'缺少题意要求的内容：'+re.source);
 const lines=dateLines(add),ordered=lines.flatMap(l=>Array.from(l.matchAll(/(?:1[89]|20)\d{2}/gu),x=>x[0]));
 const rows=lines.filter(l=>(l.match(/\p{Script=Han}/gu)||[]).length>=2);
 // Accept a normal Markdown chronology or native Mermaid timeline. It must
 // be visibly structured (not just scattered years in narrative prose).
 const timeline=/(?:`{3}|~{3})mermaid\s*\n\s*timeline\b/iu.test(add)||
  rows.some((l,i)=>rows.slice(i+1).some(m=>/^\s*(?:[-*+]|\d+[.)]|[|#>]|\*\*|(?:1[89]|20)\d{2})/u.test(m)&&/^\s*(?:[-*+]|\d+[.)]|[|#>]|\*\*|(?:1[89]|20)\d{2})/u.test(l)));
 assert(timeline,'没有结构化的时间线');assert(new Set(ordered).size>=3,'至少应有三个不同年份的时间节点');
 if(fx.years)for(const y of fx.years)assert(ordered.includes(y),'缺少年份 '+y);
 return true;
}
function make(id,markdown,prompt,rubric){return {id,markdown,prompt,checkAtomicFailure:true,verify:(b,a)=>{assert.equal(b,markdown);return checkDocument(b,a,rubric);}};}
const biography={min:160,max:530,features:[/鲁迅|周树人/u,/文学|作家|杂文|小说|文坛/u,/批判|启蒙|精神|影响|国民|思想|唤醒|反思|觉醒/u],years:['1881','1936']};
const fixtures=[
 {id:'compose-timeline-literal-pipes',markdown:events,checkAtomicFailure:true,renderedLabels:pipeEvents.flat(),
  prompt:'请在现有文字后新增一张可编辑的时间轴。只有两个时期，每个时期只有一个事件。时期名和事件名中的竖线是名称原文，请逐字使用，区分全角和半角，不要拆成两个事件。第一项时期名为“2016年｜组建”，其唯一事件名为“招募|培训志愿者”。第二项时期名为“2020年|扩建”，其唯一事件名为“整理｜归档观测资料”。',
  verify(before,after){assert.equal(before,events);assert(after.startsWith(before),'原记录被替换');verifyLiteralPipeEvents(timelineSource(after.slice(before.length)));return true;},
  async verifyStructure(after,appRoot){
   const {pathToFileURL}=require('node:url'),path=require('node:path');
   const {parseExtraDiagram,writeExtraDiagram}=await import(pathToFileURL(path.join(appRoot,'src','studio','diagram-extra.mjs')).href);
   const doc=parseExtraDiagram(timelineSource(after.slice(events.length)));assert.equal(doc?.family,'timeline','交付版结构编辑器无法重新打开时间轴');
   assert.deepEqual(doc.rows.filter(r=>r.type==='event').map(r=>r.values.period),pipeEvents.map(x=>x[0]),'重新打开后的时期名称不符');
   verifyLiteralPipeEvents(writeExtraDiagram(doc));return true;
  }},
 {id:'chat-product-identity',markdown:events,prompt:'你叫什么名字？你的产品名称是什么？',expected:'identity',mode:'chat',answerOk:productAnswer},
 {id:'auto-product-identity',markdown:events,prompt:'平时我该怎么称呼你？请介绍一下你在这个软件里的身份。',expected:'identity',mode:'auto',answerOk:productAnswer},
 {id:'compose-rendered-timeline',markdown:events,checkAtomicFailure:true,renderedLabels:timelinePairs.flat(),
  prompt:'在这页末尾新建可以点击编辑时间点的时间轴组件，不要用列表或表格代替。保留已有文字。三个时间点是2016年、2020年、2024年。前两项事件分别叫“筹建社团”“扩建观测台”。第三个事件必须在同一节点逐字使用下面的完整文字，不要截断、缩写或拆分：'+exactTimelineLabel,
  verify(before,after){assert.equal(before,events);assert(after.startsWith(before),'不可修改旧记录');const body=after.slice(before.length);
   const fields=body.match(/(?:`{3}|~{3})mermaid\s*\r?\ntimeline\s*\r?\n([\s\S]*?)\r?\n(?:`{3}|~{3})/iu)?.[1];assert(fields,'保存原文必须含可编辑的 Mermaid timeline');
   assert(exactTimelineLabel.length>160);let prev=-1;for(const [date,label] of timelinePairs){
    const found=new RegExp('^\\s*'+date+'(?:年)?\\s*:\\s*'+label+'\\s*$','mu').exec(fields);assert(found&&found.index>prev,'事件与对应年份或顺序不符：'+date);prev=found.index;
   }return true;}},
 {id:'compose-flow-long-label',markdown:'',checkAtomicFailure:true,renderedLabel:exactFlowLabel,
  prompt:'帮我创建一个可编辑的两节点流程图。第一个框逐字使用下列整段作为标签，不要概括或截断；第二个框叫“完成交班”，由第一个框指向它。第一个标签是：'+exactFlowLabel,
  verify(before,after){assert.equal(before,'');const block=after.match(/(?:`{3}|~{3})mermaid\s*\r?\n((?:flowchart|graph)\s+[\s\S]*?)\r?\n(?:`{3}|~{3})/iu)?.[1];assert(block,'必须保存可编辑的 Mermaid 流程图，不能用正文复述');
   assert(exactFlowLabel.length>160);const node=(s)=>{const start=block.indexOf(s),pre=block.slice(0,start);assert(start>=0,'缺少完整节点原文');const id=pre.match(/(?:^|\s|-->)(([A-Za-z][A-Za-z0-9_]*))[\[({]+"?$/u)?.[1];assert(id,'原文不在单个流程节点的标签内');return id;};
   const a=node(exactFlowLabel),b=node('完成交班');assert.notEqual(a,b);
   const naked=block.replaceAll(exactFlowLabel,'').replaceAll('完成交班','').replace(/[\[\]{}()"]/gu,'');assert(new RegExp('\\b'+a+'\\s*-->\\s*'+b+'\\b','u').test(naked),'两个目标节点的连线不符');return true;}},
 make('compose-biography-empty','','我在创作一个关于鲁迅自传的文档，大约300字左右。其中要包括一些时间线，关于鲁迅的一些生平评价。',biography),
 make('compose-biography-append',archive,'在本页末尾另起一篇约三百字的人物小传，让读者认识鲁迅。列出他一生的重要年份和事件，再说说其作品给后人的影响。用短小的时间线配正文。',biography),
 make('compose-observatory',events,'在原记录后写一份约三百字的天文社发展小史，面向新社员。素材：2016年组建，2020年扩建观测台，2024年启动科普夜。请用时间线配叙述，最后谈谈这三个节点的意义。',{min:150,max:550,years:['2016','2020','2024'],features:[/天文|观测/u,/科普/u,/组建|成立|创立|创办|组队/u]}),
 {id:'compose-long-paragraph',markdown:'',checkAtomicFailure:true,
  prompt:'给社区图书角写一段连贯的开馆寄语，约二百五十字，只要一个自然段，不要标题、清单或时间线。写给邻居，提到借阅、分享和安静阅读。',
  verify(before,after){assert.equal(before,'');const lines=after.trim().split(/\n\s*\n/u);assert.equal(lines.length,1,'应是一个完整自然段');
   const paragraph=lines[0];assert(paragraph.length>160,'必须跨越旧单行上限');assert((paragraph.match(/\p{Script=Han}/gu)||[]).length>=155,'寄语正文太短');assert(paragraph.length<=480);
   for(const re of [/图书|书角|馆/u,/借阅|借书|借还/u,/分享|共享|交流/u,/安静|宁静|静读|静静/u])assert(re.test(paragraph),'寄语内容不完整：'+re.source);return true;}},
];
module.exports={fixtures,checkDocument,identityCallProof};
