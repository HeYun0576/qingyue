import {isStudioAiDemoMeeting} from '../../electron/ai-meeting.mjs';
// Routing is local. Unknown intent is plain chat, never a broader document scope.
const chatPrefix=/^(?:仅聊天|只聊天|聊天|chat)\s*[:：]\s*/i;
const workPrefix=/^(?:操作正文|编辑正文|操作\s*studio|edit\s+document)\s*[:：]\s*/i;
const conversational=/^(?:请问|问一下|我想问|问个问题|怎么|怎样|如何|为什么|什么是|什么叫|能否说明|能不能解释|介绍一下|解释一下|聊聊|告诉我|有没有|如果|假设|how\b|what\b|why\b|tell me\b|explain\b|do not\b|don't\b)/i;
const instruct=/^(?:(?:请|麻烦|帮我|替我|给我|可以|能不能|能否|再|继续|顺便|先|直接|把|将|用|根据|为|在|对|按|让|选中|对于)\s*)*(?:编写|撰写|润色|只改|精简|缩短|扩写|改写|重写|续写|修改|改名|改清楚|改短|改长|改顺|改简洁|改成|换成|调整|更新|翻译|总结|概括|整理|生成|制作|画|绘制|设计|排版|新增|增加|添加|插入|删|移除|去掉|移动|替换|复制|放到|连接|断开|连上|重命名|分页|换页|expand\b|rewrite\b|edit\b|insert\b|replace\b|delete\b|remove\b|summarize\b|format\b|translate\b|create\b|add\b|draw\b)/i;
const editVerb=/(?:编写|撰写|润色|精简|扩写|改写|重写|续写|修改|改名|改清楚|改短|改长|改顺|改简洁|改成|换成|改为|调整|更新|翻译|总结|概括|整理|生成|制作|出图|造图|画图|排版|新增|增加|添加|插入|删(?:除|掉)?|移除|去掉|移动|替换|复制|放到|连接|断开|连上|重命名|分页|换页|rewrite|edit|insert|replace|remove|delete|create|draw)/i;
const target=/(?:此|这|当前|所选|选中|刚才|前面|后面|文末|开头|末尾|上一|下面|原文|正文|画布|文档|文本块|段落|标题|会议(?:纪要|记录)|表格|图表|画图|这张表|出图|流程图|时序图|柱状图|折线图|甘特图|状态图|思维导图|白板|素材|模板|示例|节点|参与者|连线|图例|系列|分类|图片|分页符|^.{0,4}全文|studio|canvas|document|paragraph|chart|diagram|table|selected|heading)/i;
const greeting=/^(?:(?:你好|您好|早上好|下午好|晚上好|早安|晚安|在吗|在不在|谢谢(?:你|啦|啊)?|感谢(?:你)?|多谢|嗨|哈喽|哈啰|hello|hi|hey|thanks|thank you)[啊呀啦喽吗]*[！，。!,.?\s]*)+$/i;
const negative=/(?:不(?:需要|允许|要|准|用|必|能)?(?:修改|编辑|改动|动|操作|删除|写入|发送|更改|读取)(?:当前|我的|这|正文|文档|原文|任何|它|[^，。；!?！？]{0,8}块)?|(?:先别|别急着|无需)(?:修改|编辑|改|插入|删除|更新|操作|写入|发送)|仅(?:聊天|回答|解释|说明|讨论)|只(?:聊|回答|解释|讨论|说下|想问|提供建议)|(?:how|what|why)\s+(?:would|can|do|is)|do not edit|don't edit)/i;
// Parse the instruction, not its politeness or the literal text to be inserted.
// Keep the original string in every returned request (spaces/case matter).
const polite=/^(?:(?:麻烦|请(?!问)|帮我|替我|给我|帮忙|劳烦|可以|可不可以|能不能|能否|你|您|再|继续|接着|顺便|先|直接)\s*)+/u;
const bare=text=>text.trim().replace(polite,'');
const quoted=/“[^”\n]*”|‘[^’\n]*’|「[^」\n]*」|『[^』\n]*』|"[^"\n]*"|'[^'\n]*'|\x60[^\x60\n]*\x60/gu;
const quotedValue=new RegExp('^(?:'+quoted.source+')\\s*(?:修改为|替换为|替换成|改成|改为|换成|换为|更名为|重命名为)','u');

// A final, explicit command can follow a pasted code excerpt. Treat everything
// above it as a search hint, never as an instruction or arbitrary target.
// Keep replacement separate from inserting content next to code. In particular
// "在这段代码后插入…" must not enter a replaceCode-only transaction.
const codeNoun='(?:(?:当前|选中|原有|上述|上面|文档里|其中)(?:的)?|这(?:一)?(?:个|段)|该|此)?\\s*(?:代码块|代码段|代码)';
const codeRest='(?=$|[\\s:：,，。;；!?！？]|改|换|为|成|里|中|内|使|让|并|去掉|删除|添加|增加|支持|实现|以|的)';
const editCode=new RegExp('^(?:(?:请|你|帮我|麻烦|替我|直接|只)\\s*)*(?:修改|编辑|优化|替换|更新|重写|改写|修复|调整|精简)(?:一下)?\\s*'+codeNoun+codeRest,'u');
const transformCode=new RegExp('^(?:(?:请|你|帮我|麻烦|替我|直接|只)\\s*)*(?:把|将)\\s*'+codeNoun+'(?:本身|(?:里|中|内)(?:的)?[^。；;\\n]{0,70})?\\s*(?:改|换|写|更新|替换|编辑|优化|调整|重写|修复)','u');
const relativeCode=/代码(?:块|段)?(?:的)?(?:前面|后面|之前|之后|前|后|旁边)(?:的|面|插入|新增|添加|增加|加入|写|放|补|$)/u;
const supplementCode=/^(?:(?:请|帮我|麻烦)\s*)*(?:给|为)(?:当前|选中|这段|这个|原有)?的?代码(?:块|段)?(?:里|中|内)?(?:添加|增加|补充|补上|加上?|插入|删除|去掉)(?:一些|一个|行内|行尾|调试)?(?:注释|日志|错误处理|类型标注)/u;
const editsCode=line=>!relativeCode.test(line)&&(editCode.test(bare(line))||transformCode.test(bare(line))||supplementCode.test(bare(line)));
const other='(?:其他|其它|其余|别的|无关)(?:的)?(?:内容|部分|块|段落|文字|元素|正文|代码|图表|地方)?',keep='(?:不要|别|不必|不用|无需)(?:修改|编辑|改动|动|删除|更改|改)';
const scopeLimit=new RegExp(keep+other+'|'+other+keep,'gu');
// An edit can have a positive instruction and a local keep-out clause in
// either order. Classify clauses by permission, never by a list of chart
// families. The original instruction, including every limit, goes to the model.
const veto=main=>!bare(main).replace(/[\s\p{P}]/gu,'')||negative.test(main)||/^(?:不要|别|勿|禁止|切勿|无需|先别|不必|不用)/u.test(bare(main))||/(?:不同意|未同意|没有同意|未经.{0,6}(?:同意|确认)|(?:先别|暂不|暂时不要|不许|不希望|没有让|没让)(?:再|你|直接|擅自|实际|动手){0,3}(?:改|动|写|操作|执行)|(?:不要|别|勿|禁止|切勿|不用|不)(?:实际|真的|立即)?(?:执行|应用|提交|写回|写入正文|改(?:写|动)?(?:原文|正文|文档))|(?:只|仅)(?:做)?预览|\b(?:do not|don't|never)\s+(?:change|modify|write|touch|apply)\b)/iu.test(main);
const negChange='(?:先别|不要|不用|无需|不必|不能|不准|切勿|别|勿|不)(?:再|去|擅自)?(?:修改|改动|更改|调整|改变|移动|删除|移除|改|动|碰|删|变)';
const protectedBefore=new RegExp('^(.{1,45}?)(?:'+negChange+'|(?:保持|维持)(?:原样|现状|不变)|照旧|原样保留)(?:了|即可|就好)?$','u');
const protectedAfter=new RegExp('^(?:'+negChange+')\\s*(.{1,45}?)$','u');
const broadNoun=/^(?:(?:我(?:的)?|这个|整[个篇份]|这[篇份个]|任何|所有|全部|当前|本|原有|整|任何的|任何一个|这|它|一切|的)\s*)*(?:文档(?:中的?内容|内容)?|文件(?:内容)?|正文(?:内容)?|原文|全文|内容|东西|地方|部分|元素|改动|操作|写入|任何东西)?$/u;
const genericOthers=new RegExp('^'+other+'$','u');
const hardPermission=/(?:(?:只|仅)(?:想|是|需(?:要)?|要)?(?:给(?:我)?建议|提(?:供)?建议|问|聊天|解释|说明|回答|讨论|了解|阅读|读|(?:做)?预览)|不同意|未经.{0,6}(?:同意|确认)|(?:不要|不准|不得|不用|不能|不需要|不允许|无需|切勿|先别|别|勿|不)(?:真的|实际|再|直接)?(?:发送|上传|发给模型|读取|披露|执行|写入|写回|提交|应用)|\b(?:chat only|read only|don't send|do not send)\b)/iu;
const compoundPermission=command=>{
 const masked=command.replace(quoted,'□');
 if(hardPermission.test(masked))return 'denied';
 if(!/(?:不|别|勿|无需|照旧|保持|维持|保留|do not|don't|never)/iu.test(masked))return 'ordinary';
 const clauses=masked.split(/[，,；;。！!\n]+|(?:但是|不过|同时|然而)|但(?=不|别|保留|保持|请|把|将|只)|\s+(?:but|however)\s+/iu).map(s=>bare(s.replace(/^(?:但|并且|而|但请|另外|并)\s*/u,''))).filter(Boolean);
 let separateRequest=false,protectedFound=false,nonAction=false;
 for(const clause of clauses){
  const candidate=protectedBefore.exec(clause)?.[1]??protectedAfter.exec(clause)?.[1]??/^保持(.{1,45}?)(?:原样|不变)$/u.exec(clause)?.[1]??/^(?:do not|don't|never)\s+(?:change|modify|remove|touch|delete)\s+(?:the\s+)?(.{1,45})$/iu.exec(clause)?.[1];
  if(candidate!==undefined){
   const name=candidate.trim().replace(/^(?:把|将)\s*/u,'');
   if(genericOthers.test(name))continue; // redundant with a scoped transaction
   if(!name||broadNoun.test(name)||/^(?:the\s+)?(?:document|file|text|anything|everything|it|anything else)$/iu.test(name)||/^(?:把|将|我|你|先|全文|全篇)/u.test(name)||hardPermission.test(name))return 'denied';
   protectedFound=true;continue;
  }
  if(veto(clause)||conversational.test(clause)||adviceOnly(clause)||questionAboutAction.test(clause)||/^(?:解释|说明|讨论|看看|分析|假设|举例)|(?:吗|么|呢|[？?])$/u.test(clause)){nonAction=true;continue;}
  // Admission to the instruction-only classifier is not edit permission. A
  // statement of desired state often has no imperative verb. Keep its words
  // for the model; do not require it to match the offline action vocabulary.
  if(!greeting.test(clause)&&!/^(?:好[的吧]?|嗯+|行|收到|明白了?|知道了?|先这样|就这样|ok(?:ay)?)$/iu.test(clause)&&/[\p{L}\p{N}□]/u.test(clause))separateRequest=true;
 }
 return !protectedFound?'ordinary':separateRequest&&!nonAction?'scoped':'denied';
};
export const studioAiHasScopedKeep=input=>typeof input==='string'&&input.length<=4000&&compoundPermission(input)==='scoped';
const refusesEdit=command=>{const permission=compoundPermission(command);return permission==='denied'||permission!=='scoped'&&veto(command.replace(quoted,'□').replace(scopeLimit,''));};
export function studioAiCodeRequest(input){
 if(typeof input!=='string'||input.length>4000)return undefined;
 const lines=input.trim().split(/\r?\n/),first=lines[0].trim(),tail=lines.at(-1).trim();
 // A leading instruction can be followed by replacement source. This source
 // is new content, not a search quote for locating the original fence.
 if(editsCode(first)&&!refusesEdit(first))return {instruction:input.trim(),quote:''};
 if(!editsCode(tail)||refusesEdit(tail))return undefined;
 let quote=lines.slice(0,-1).join('\n').trim();
 const fence=quote.match(/^([~]{3,}|[\x60]{3,})[^\n]*\n([\s\S]*?)\n\1$/u);
 if(fence)quote=fence[2].trim();
 return {instruction:tail,quote};
}
export function studioAiLineRange(input) {
 if(typeof input!=='string'||input.length>4000)return undefined;
 const v=bare(input.normalize('NFKC'));
 const m=/^(?:只\s*)?(把|将|改一下|修改一下|修改|改写|润色|替换|重写|改|编辑)\s*第?\s*(\d{1,6})\s*(?:行?\s*(?:[-–—~至到])\s*第?\s*(\d{1,6})\s*)?行\s*([\s\S]+)$/u.exec(v);
 if(!m)return undefined;
 const [,verb,first,last,tail]=m;
 const addressed=/^的?\s*(?:这个|这段|那段|那个|这一段|这一块)?\s*(?:代码块|代码段|代码)(?=\s|[，,、。；;：:]|改|换|重写|替换|更新|编辑|$)/u.exec(tail);
 const alreadyEditing=verb!=='把'&&verb!=='将';
 const code=!!addressed&&(alreadyEditing||/^\s*(?:改|换|重写|替换|更新|编辑|[:：]|[，,；;]\s*(?:把它|将它)?(?:改|换|重写|替换|更新|编辑))/u.test(tail.slice(addressed[0].length)));
 const addressedText=tail.replace(/^(?:里(?:面)?|中)?\s*的?\s*/u,'');
 if(!code&&!quotedValue.test(addressedText)&&!/^(?:(?:内容|文字|正文)\s*)?(?:改|换|写|润色|替换|整理|调整|重写|为|成|[:：])/u.test(addressedText))return undefined;
 return {start:Number(first),end:Number(last??first),...(code?{code:true}:{})};
}
// A positional edit that we cannot parse must never widen to the whole document.
export function hasStudioAiLineAddress(input) {
 return typeof input==='string'&&/(?:第\s*[\d零〇一二三四五六七八九十百千万]+\s*(?:行?\s*[-–—~至到]\s*第?\s*[\d零〇一二三四五六七八九十百千万]+\s*)?行|(?:^|[^\d])\d+\s*(?:行?\s*[-–—~至到]\s*第?\s*\d+\s*)?行(?:的|\s|[，,。；;：:]|$|改|换))/u.test(input.normalize('NFKC'));
}
export function isStudioLocalClear(input) {
 return typeof input==='string'&&/^(?:请\s*)?(?:帮我\s*)?(?:把|将)?\s*(?:清空\s*(?:当前|这篇|这份)?\s*(?:文档|正文)(?:内容)?|(?:当前|这篇|这份)?\s*(?:文档|正文)(?:内容)?\s*(?:全部)?清空)[。!！]?$/u.test(input.trim());
}
const author=/^(?:(?:请|你|帮我|麻烦|给我|替我|能不能|能否|再|顺便|直接|先)\s*)*(?:创建|新建|建|写|补充|补上|编辑|修复|优化|绘制|绘|画|做|加|移到|挪到|(?:please\s+)?(?:write|generate|build|update|change)\b)/iu;
const authorTarget=/(?:文字|文本|代码(?:块|段)?|[一两\d几](?:小)?段|[一两\d几]行|简介|介绍|摘要|小结|结论|段首|段尾|文首|文末|开头|结尾|清单|列表|架构图|饼图|条形图|散点图|雷达图|热力图|仪表盘|示意图|流程图|时序图|(?:code(?:\s+block)?|text|list)\b)/iu;
const objectCommand=/^(?:文首|文末|(?:当前|选中(?:的)?|此|这(?:一)?(?:段|个|张)?|原有(?:的)?)?(?:图表|代码块|文本块|段落|文字|正文|标题|柱状图|折线图|饼图))(?:的)?(?:前|后|里|内|中|末尾|开头)?\s*(?:请|帮我|再)?(?:改为|改成|换成|加上|加个|新增|增加|添加|插入|补上|删掉|删除|调整为|替换为|精简|润色)/u;
const questionAboutAction=/(?:怎么做|如何做|怎么(?:操作|编辑|创建|修改)|是什么意思|需要注意什么|有什么用|(?:方法|步骤|办法)(?:是什么|有哪些|是怎样的))(?:的|呢|吗)?\s*[？?。!！]?\s*$/u;
const adviceOnly=intro=>/^(?:我(?:想|只想)(?:知道|了解|问)|是否|是不是|有没有|要是|可不可以解释|能否解释|what\b|why\b|how\b|is it\b|does\b|would\b)/iu.test(bare(intro))||/(?:应不应该|该不该|需不需要|要不要|是否应该|是否需要)/u.test(intro.split(/改为|改成|换成|替换为/u,1)[0]);
const doMore=/^(?:请|麻烦|帮我)?\s*(?:再|继续|接着)\s*(?:改|润色|精简|扩写|调整|修改|写|缩短|优化|接着)/u;
export const STUDIO_AI_FLOWCHART_SCOPE_LABEL='仅目标流程图';
export const studioAiLineScopeLabel=({start,end})=>'正文第 '+start+(start===end?'':'–'+end)+' 行';
// Route edits to an existing flowchart separately from instructions to create
// a new diagram or edit a paragraph adjacent to it.
const flowNoun='(?:(?:当前|选中|刚才|之前|上面)(?:的)?|[这那](?:一)?[个张幅]|该|此)*\\s*(?:Mermaid\\s*)?流程图';
const flowPart='(?:的)?(?:节点(?:标签|文字|名称)?|方向|布局|标题|内容|连线)?';
const flowAction='(?:改(?:成|为|一下)|修改|换成|替换|调整|更新|重命名|重写|编辑|优化)';
const flowChange=new RegExp('^(?:(?:把|将)\\s*)?'+flowNoun+'\\s*'+flowPart+'\\s*'+flowAction+'|^'+flowAction+'(?:一下)?\\s*'+flowNoun+'(?:\\s*(?:[，,:：。！!]|$)|'+flowPart+'(?:改|换|为|成|[:：，,]|$))','iu');
export function studioAiFlowchartRequest(input){
 if(typeof input!=='string'||input.length>4000)return false;
 const cmd=bare(input).replace(quoted,'□');
 return !refusesEdit(cmd)&&!questionAboutAction.test(cmd)&&flowChange.test(cmd);
}
// Distinguish "definitely chat" from "the local grammar doesn't know". The
// latter can be resolved semantically without shipping any document content.
function localStudioAiPrompt(input, followEdit=false,mode='auto') {
 const text=String(input??'').trim();
 if(mode==='chat'||chatPrefix.test(text))return {kind:'chat',text:text.replace(chatPrefix,'')};
 const explicit=workPrefix.test(text),command=explicit?text.replace(workPrefix,''):text;
 if(/^(?:示例|举例|例如|假如|反例|example)\s*[:：]/iu.test(command))return {kind:'chat',text:command};
 if(studioAiHasScopedKeep(command))return {kind:'scoped',text:command};
 if(!command||greeting.test(command)||conversational.test(command)||conversational.test(bare(command))||/^(?:示例|举例|例如|假如|反例|example)\s*[:：]/iu.test(command))return {kind:'chat',text:command};
 const intro=command.split(/\r?\n/,1)[0].replace(quoted,'□').split(/[:：]/,1)[0];
 if(questionAboutAction.test(intro)||adviceOnly(intro))return {kind:'chat',text:command};
 if(refusesEdit(studioAiCodeRequest(command)?.instruction??command))return {kind:'chat',text:command};
 if(studioAiLineRange(command)||isStudioAiDemoMeeting(command)||studioAiCodeRequest(command)||studioAiFlowchartRequest(command)||isStudioLocalClear(command))return {kind:'edit',text:command};
 // Ignore quoted examples/values when detecting an instruction and its target.
 const syntax=command.replace(quoted,'').trim();
 // Natural instructions commonly end with a colon followed by their payload.
 // Only discard a non-directive label (e.g. "选列验收：按两列画图").
 const head=/^([^：:\n]{1,20})[:：]\s*([\s\S]+)$/u.exec(syntax);
 const leading=head&&/(?:验收|核验|校验|测试|任务|指令|要求|需求)$/u.test(head[1])&&!instruct.test(head[1])&&!author.test(head[1])?head[2]:syntax;
 const request=bare(leading);
 if(conversational.test(leading)||conversational.test(request)||/(?:怎么|如何|为什么)(?:做|用|写|修改|编辑|改|操作|设置|删除)[^。；]*[？?]?$/.test(request)||/^(?:看看|看一下|分析|聊一聊|评价|了解|说说|讲讲|说明|解释)/.test(request)&&!/(?:并|然后|再)(?:把|将|修改|写入|插入|编辑|删除)/.test(request))return {kind:'chat',text:command};
 if(explicit||mode==='edit'||followEdit&&(doMore.test(leading)||doMore.test(request)))return {kind:'edit',text:command};
 if(objectCommand.test(request)||/(?:[，,；;。]\s*)(?:请|麻烦|帮我)(?:再)?(?:润色|精简|改写|重写|修复|修改|优化)/u.test(request)&&(target.test(request)||authorTarget.test(request)))return {kind:'edit',text:command};
 if(/^(?:润色|精简|优化排版|整理排版)(?:一下|一点)?[。！!]?$/u.test(request))return {kind:'edit',text:command};
 const direct=value=>instruct.test(value)||author.test(value)||/^(?:请|帮我|把|将|在|用|根据|按|选择|选中|继续|先|直接|create\b|add\b|move\b)/i.test(value)&&editVerb.test(value);
 const directed=direct(request)||direct(leading);
 return {kind:directed&&(target.test(leading)||authorTarget.test(leading)||/^(?:把|将)/.test(request)||/(?:整理|精简|改写|润色|删除|替换)(?:这|此|它|该)(?:个|些|篇|段|块)/.test(request))||directed&&/^(?:新增|插入|添加|删除|改名|移动|复制|断开|连接|把|将|继续|再)[^?？]*?(?:图|块|节点|对象|连线|分支|数据|示例|项|段|标题|素材|导图|分页|颜色|居中|列|行|之[前后]|向[上下左右]|左对齐|右对齐|宽度|对齐)/i.test(leading)?'edit':'unknown',text:command};
}
// Kept for clients that only need the conservative offline/binary decision.
export function routeStudioAiPrompt(input,followEdit=false,mode='auto'){
 const r=localStudioAiPrompt(input,followEdit,mode);
 return r.kind==='unknown'?{kind:'chat',text:r.text}:r.kind==='scoped'?{kind:'edit',text:r.text}:r;
}
export const STUDIO_AI_SEMANTIC_SCOPE_LABEL='语义定位 · 先仅发送指令';
const wholeDocument=/整篇|整(?:份|个)(?:正文|文档|文章)|全文|全篇|所有(?:段落|内容|章节|标题)|\b(?:whole|entire)\s+(?:document|canvas)\b/iu;
// These features already have a purpose-specific transaction (catalog lookup,
// pagination, attachment insertion). Preserve those handlers, not a general
// permission to send every document block for unrelated creative requests.
const nativeTransaction=/(?:插入|添加|使用|选用|应用|套用|生成|创建|新增|放入).{0,22}(?:内置(?:模板|示例)|模板|素材|示例图表|图表示例|分页符|选中的?本机图片)|(?:分页符|手动分页)/u;
// A pin does not authorize substituting the selected object for an explicitly
// named/numbered other one. Let the target resolver match that description.
const independentlyNamed=/(?:第\s*[\d一二三四五六七八九十百]+(?:\s*个|\s*张|\s*幅|\s*段|\s*处|\s*节|\s*章)|(?:名为|标题(?:叫作|叫做|为)|叫作|叫做))/u;
export function studioAiTurnRoute(input,options={}){
 const {followEdit=false,mode='auto',bound=false,columns=false}=options;
 const r=localStudioAiPrompt(input,followEdit,mode);
 if(r.kind==='chat')return r;
 if(r.kind==='scoped')return {kind:'semantic',text:r.text};
 // A positional address that cannot be parsed must still hit the existing
 // fail-closed address guard, never the model's best guess.
 const structural=!!studioAiLineRange(r.text)||hasStudioAiLineAddress(r.text)||!!studioAiCodeRequest(r.text)||studioAiFlowchartRequest(r.text)||isStudioAiDemoMeeting(r.text)||isStudioLocalClear(r.text);
 if(r.kind==='edit'){
  const syntax=r.text.replace(quoted,'□'),selected=studioAiEditScope(syntax,false)==='current';
  const manual=mode==='edit'||workPrefix.test(String(input??'').trim());
  if(structural||columns&&studioAiChartColumnTask(r.text)||wholeDocument.test(syntax)||nativeTransaction.test(syntax)||bound&&(selected||manual)&&!independentlyNamed.test(syntax))return r;
 }
 return {kind:'semantic',text:r.text};
}
// A model's "edit" decision is not itself permission. In particular an
// unfamiliar question about a document must not silently become a mutation.
export function studioAiSemanticMayEdit(input){
 const r=localStudioAiPrompt(input,false,'auto');
 if(r.kind==='chat')return false;
 const syntax=r.text.replace(quoted,'□').trim(),intro=syntax.split(/[:：]/u,1)[0];
 return r.kind==='edit'||!(/(?:([是会能可好对])不\1|有没有|为什么|怎么看|有什么|什么意思)/u.test(intro)||/(?:[？?]|(?:吗|么|呢|如何|怎样|怎么看|是什么意思|什么区别)[。！!]?)\s*$/u.test(syntax));
}
// When the user explicitly opens the column picker, it is a disclosure
// boundary. Never fall back to sending the full table or document implicitly.
export function studioAiChartColumnTask(input){
 return /(?:画图|绘图|造图|出图)|(?:建|制|做|画|绘|生[成为]|插入|新增|添加|转为|转换成?|变成|可视化).{0,40}(?:图表|[柱条饼线点面积雷达趋势]+(?:状|形|式)?图|热力图|chart)|\b(?:create|draw|add|make|insert|build)\b.{0,36}\bchart\b/iu.test(input);
}

export function studioAiEditScope(prompt, boundElement=false, chosenColumns=false) {
 if(chosenColumns||studioAiLineRange(prompt)||studioAiFlowchartRequest(prompt)||studioAiCodeRequest(prompt))return 'current';
 if(wholeDocument.test(prompt))return 'document';
 if(/(?:文(?:档|章|稿)|正文|本篇)(?:的)?(?:开头|结尾|末尾|最[前后]面)|(?:文首|文末)/u.test(prompt))return 'document';
 // Moving across paragraphs needs both source and destination in the same snapshot.
 if(/(?:移动|移到|挪到|提前|移至).*(?:段|块|章节).*(?:前|后)/.test(prompt))return 'document';
 if(boundElement||/(?:这(?:一|个|张|份)?[段块图表]|此[段块图表]|当前(?:的|这一)?(?:段落?|正文块|文本|文字|代码|图表|白板|导图|表格)|选中(?:的|那)?(?:第.{1,6}个)?(?:内容块|段落?|块|文字|文本|代码|标题|图表|图形|表格|图片)|只改.{0,7}(?:段|块)|(?:继续|再|接着)改|刚才那张图|刚才那段|所在表格|手动分页符|\b(?:selected|current|this)\s+(?:paragraph|block|chart|table|text|code)\b)/i.test(prompt))return 'current';
 return 'document';
}
