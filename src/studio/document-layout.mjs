import {PAGE_BREAK_MARKDOWN} from './pagination-plan.mjs';
import {sceneCandidates} from './scenes.mjs';
import {splitEmbeddedAssets,serializeEmbeddedAssets,addEmbeddedAsset} from '../../electron/embedded-assets.mjs';
// The draft is a reversible source transformation, not an HTML-to-Markdown converter.
const editable=new Set(['heading_open','paragraph_open','bullet_list_open','ordered_list_open','blockquote_open','table_open','fence','code_block','hr']);
const rich=new Set(['echarts','graph','dashboard','qingyue-ui','svg']);
const normal=s=>s.replace(/\r\n?/g,'\n');
const stripTail=s=>s.replace(/(?:\n[ \t]*)+$/,'');
const MAX_SOURCE=1024*1024,MAX_BLOCKS=500,MAX_WORKSPACE_BLOCKS=5000;
export function composeTemplateBlocks(blocks){
  const assets=new Map();
  const bodies=blocks.map(block=>{
    const parsed=splitEmbeddedAssets(block.body);
    for(const [id,uri] of parsed.assets)addEmbeddedAsset(assets,id,uri);
    // Leading indentation can be Markdown code; remove only blank separator lines.
    return normal(parsed.body).replace(/^(?:[ \t]*\n)+/,'').replace(/(?:\n[ \t]*)+$/,'');
  }).filter(body=>body.trim());
  return serializeEmbeddedAssets(bodies.join('\n\n')+'\n',assets);
}
function validateSize(source){if(new TextEncoder().encode(source).length>MAX_SOURCE)throw Error('文档编排最多支持 1 MiB 正文');}
function closedFence(raw){
  const lines=raw.split('\n'),a=lines[0].match(/^ {0,3}(\x60{3,}|~{3,})/),b=lines.at(-1).match(/^ {0,3}(\x60{3,}|~{3,})[ \t]*$/);
  return !!(lines.length>=2&&a&&b&&a[1][0]===b[1][0]&&b[1].length>=a[1].length);
}
function label(raw,kind,info){
  const first=raw.split('\n').find(s=>s.trim())?.trim()||'';
  if(kind==='qy_page_break')return '分页符';
  if(kind==='fence')return (info||'代码块')+' · '+(raw.split('\n')[1]||'').trim().slice(0,50);
  return first.replace(/^#{1,6}\s+/,'').slice(0,90)||kind;
}
export function scanDocument(source,parse,options={}){
  const scope=options.scope==='workspace'?'workspace':'arranger';
  const maxBlocks=scope==='workspace'?MAX_WORKSPACE_BLOCKS:MAX_BLOCKS;
  source=normal(source);validateSize(source);
  const lines=source.split('\n'),offsets=[0];for(let i=0;i<lines.length;i++)offsets.push(offsets[i]+lines[i].length+(i<lines.length-1?1:0));
  const tokens=options.tokens??parse(source),ranges=[];
  const boundLines=new Set(sceneCandidates(source,tokens).map(scene=>scene.startLine));
  for(const t of tokens){
    if(t.level!==0||!t.map||t.type==='inline'||t.type.endsWith('_close'))continue;
    const [a,b]=t.map;
    if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<=a||b>lines.length)continue;
    ranges.push({start:offsets[a],end:offsets[b],kind:t.type,info:t.info?.trim()||'',line:a+1,overlap:false});
  }
  ranges.sort((a,b)=>a.start-b.start||b.end-a.end);
  const merged=[];
  for(const r of ranges){
    const last=merged.at(-1);
    if(last&&r.start<last.end){if(r.start===last.start&&r.end===last.end)continue;last.end=Math.max(last.end,r.end);last.overlap=true;}else merged.push(r);
  }
  const cards=[];let cursor=0,lineCursor=0;
  function append(card){
    if(cards.length>=maxBlocks){
      if(scope==='workspace')throw Error('当前文档超过 5000 个内容块，暂不可使用块操作，请在 Markdown 源码中编辑');
      throw Error('文档编排最多支持 500 个内容块');
    }
    cards.push(card);
  }
  function gap(end){
    const raw=source.slice(cursor,end);
    if(raw.trim()){
      while(lineCursor+1<lines.length&&offsets[lineCursor+1]<=cursor)lineCursor++;
      append({start:cursor,end,raw,kind:'protected',info:'',line:lineCursor+1,movable:false,label:'受保护内容 · '+raw.trim().slice(0,55)});
    }
  }
  for(const r of merged){
    if(r.start<cursor)throw Error('无法安全识别文档结构');
    gap(r.start);const raw=stripTail(source.slice(r.start,r.end)),end=r.start+raw.length;
    if(raw.trim()){
      const movable=(r.kind==='qy_page_break'&&raw.trim()===PAGE_BREAK_MARKDOWN)||!boundLines.has(r.line)&&!r.overlap&&editable.has(r.kind)&&!(r.kind==='fence'&&!closedFence(raw))&&!/<!--|<\/?audio\b|^\s*\[[^\]\n]+\]:/mi.test(raw);
      append({start:r.start,end,raw,kind:r.kind,info:r.info,line:r.line,movable,label:boundLines.has(r.line)?'可编辑创作场景 · 请在原文打开编辑器':label(raw,r.kind,r.info)});
    }
    cursor=end;
  }
  gap(source.length);
  return cards;
}
function signature(card){return JSON.stringify([card.kind,card.info,card.kind==='protected'?card.raw.trim():card.raw,card.movable]);}
function check(source,parse,expected,options){
  const next=scanDocument(source,parse,options);
  if(next.length!==expected.length||next.some((c,i)=>signature(c)!==signature(expected[i])))throw Error('操作可能改变 Markdown 的结构或引用边界，已取消。可在源码模式手动处理。');
  if(parse(source).filter(t=>t.type==='fence'&&rich.has(t.info?.trim().split(/\s+/)[0])).length>32)throw Error('每篇文档最多 32 个富图表');
  return source;
}
function snippetCards(snippet,parse){
  const content=normal(snippet).replace(/^(?:[ \t]*\n)+/,'').replace(/(?:\n[ \t]*)+$/,'');
  if(!content.trim())throw Error('请输入内容');
  const cards=scanDocument(content,parse);
  if(!cards.length||cards.some(c=>!c.movable))throw Error('新内容包含不可安全编排的结构');
  return {content,cards};
}
export function arrangeDocument(source,parse,operation,options){
  source=normal(source);const cards=scanDocument(source,parse,options),expected=[...cards];
  const index=operation.index;
  const requireCard=()=>{if(!Number.isInteger(index)||!cards[index]?.movable)throw Error('该内容受保护，不允许修改或移动');return cards[index];};
  let candidate,selected=index;
  if(operation.type==='move'){
    requireCard();const to=operation.to;
    if(!Number.isInteger(to)||to<0||to>=cards.length)throw Error('目标位置无效');
    if(to===index)return {source,selected:index};
    const lo=Math.min(index,to),hi=Math.max(index,to);
    if(cards.slice(lo,hi+1).some(c=>!c.movable))throw Error('不能跨越受保护内容');
    const [item]=expected.splice(index,1);expected.splice(to,0,item);
    candidate=source.slice(0,cards[lo].start);
    for(let i=lo;i<=hi;i++)candidate+=expected[i].raw+(i<hi?source.slice(cards[i].end,cards[i+1].start):'');
    candidate+=source.slice(cards[hi].end);selected=to;
  }else if(operation.type==='replace'){
    const card=requireCard(),next=snippetCards(operation.snippet,parse);
    if(next.cards.length!==1)throw Error('单块编辑只允许一个独立内容块；多个块请使用插入');
    expected[index]=next.cards[0];candidate=source.slice(0,card.start)+next.content+source.slice(card.end);
  }else if(operation.type==='delete'){
    const card=requireCard();expected.splice(index,1);candidate=source.slice(0,card.start)+source.slice(card.end);selected=Math.min(index,expected.length-1);
  }else if(operation.type==='insert'){
    const next=snippetCards(operation.snippet,parse);
    let offset,position;
    if(index===null){offset=source.length;position=cards.length;}
    else if(index===-1&&cards[0]?.movable){offset=cards[0].start;position=0;}
    else{const card=requireCard();offset=card.end;position=index+1;}
    const before=source.slice(0,offset),after=source.slice(offset);
    const prefix=before.length?(before.endsWith('\n\n')?'':before.endsWith('\n')?'\n':'\n\n'):'';
    candidate=before+prefix+next.content+(after.length?'\n\n':'\n')+after;
    expected.splice(position,0,...next.cards);selected=position;
  }else throw Error('未知编排操作');
  return {source:check(candidate,parse,expected,options),selected};
}

const fence=String.fromCharCode(96).repeat(3);
// The templates are arrays of Markdown blocks, but a GFM table is one
// block. Its header, delimiter and ordinary rows must be adjacent lines.
const tableRow=value=>/^ {0,3}\|[^\n]*\|[ \t]*$/.test(value);
const templateMarkdown=blocks=>blocks.reduce((body,block,i)=>body+(i?(tableRow(blocks[i-1])&&tableRow(block)?'\n':'\n\n'):'')+block,'');
const doc=(id,name,category,description,structure,body,tags=[])=>({id,name,category,description,structure,tags,body:templateMarkdown(body).trim()+'\n'});
export const TEMPLATE_CATEGORIES=['全部','项目管理','产品研发','数据分析','教学研究','会议协作','个人知识'];
export const DOCUMENT_TEMPLATES=[
doc('meeting-minutes','会议纪要','会议协作','记录议题、决策与责任到人的行动项',['会议基本信息','议题与结论','决策记录','行动清单','待确认事项'],[
'# 会议纪要','> 以结论、决策和行动为主，不必逐字记录讨论过程。','## 一、会议基本信息','- **会议主题：** [主题]','- **时间 / 地点：** [日期、地点或会议方式]','- **主持人 / 记录人：** [姓名]','- **参会人员：** [姓名或团队]','## 二、会议目标','[本次会议需要解决的问题或形成的决策。]','## 三、议题与讨论结论','### 议题一：[议题名称]','- 背景：[必要背景]','- 关键观点：[主要共识或分歧]','- 结论：[明确结论]','### 议题二：[议题名称]','- 背景：[必要背景]','- 关键观点：[主要共识或分歧]','- 结论：[明确结论]','## 四、决策记录','| 决策事项 | 决策内容 | 决策依据 | 生效时间 |','| --- | --- | --- | --- |','| [事项] | [结论] | [依据] | [日期] |','## 五、行动清单','| 行动项 | 负责人 | 截止时间 | 验收标准 | 状态 |','| --- | --- | --- | --- | --- |','| [行动] | [姓名] | [日期] | [可验证结果] | 待开始 |','## 六、待确认事项','- [事项]：由 [责任人] 于 [日期] 前确认。','## 七、下次会议','- **时间：** [日期]','- **重点议题：** [议题]'
],['会议','协作','决策']),
doc('weekly-report','项目周报','项目管理','快速同步本周成果、下周计划和风险事项',['本周概览','已完成事项','进行中事项','下周计划','风险与协同'],[
'# 项目周报','- **周期：** [起止日期]','- **负责人：** [姓名]','- **整体状态：** [正常 / 关注 / 阻塞]','## 一、本周概览','[用 2–3 句话概括最重要的进展和变化。]','## 二、本周已完成','| 事项 | 完成结果 | 关联目标 | 负责人 |','| --- | --- | --- | --- |','| [事项] | [可验证结果] | [目标] | [姓名] |','## 三、进行中事项','| 事项 | 当前进度 | 下一节点 | 预计完成 |','| --- | --- | --- | --- |','| [事项] | [进度] | [下一步] | [日期] |','## 四、下周计划','1. [任务] — 负责人：[姓名]，完成标准：[标准]。','2. [任务] — 负责人：[姓名]，完成标准：[标准]。','## 五、风险与阻塞','| 风险 / 阻塞 | 影响 | 需要的支持 | 责任人 |','| --- | --- | --- | --- |','| [事项] | [影响] | [支持] | [姓名] |','## 六、需要协调或决策','- [事项]：希望 [对象] 在 [日期] 前提供 [支持 / 决策]。'
],['周报','进度','团队']),
doc('project-plan','项目实施方案','项目管理','覆盖背景、目标、范围、路径、进度、风险与验收',['项目背景','建设目标','实施范围','总体方案','实施计划','风险控制','验收标准'],[
'# 项目实施方案','> 版本：[版本号] · 编制日期：[日期] · 编制人：[姓名]','## 一、项目背景与现状','[描述业务背景、现有问题、建设必要性和约束条件。]','## 二、建设目标','### 2.1 总体目标','[用可验证的结果描述总体目标。]','### 2.2 分项目标','- [目标一]：衡量指标为 [指标]。','- [目标二]：衡量指标为 [指标]。','## 三、实施范围','- **包含范围：** [本项目负责的工作]','- **不包含范围：** [明确排除项]','- **依赖条件：** [系统、人员、数据或环境]','## 四、总体实施方案','### 4.1 总体思路','[说明采用的实施路径及原因。]','### 4.2 关键工作包','| 工作包 | 主要内容 | 交付物 | 负责人 |','| --- | --- | --- | --- |','| [工作包] | [内容] | [交付物] | [姓名] |','## 五、实施计划','| 阶段 | 主要任务 | 开始时间 | 完成时间 | 里程碑 |','| --- | --- | --- | --- | --- |','| 准备 | [任务] | [日期] | [日期] | [成果] |','| 实施 | [任务] | [日期] | [日期] | [成果] |','| 验收 | [任务] | [日期] | [日期] | [成果] |','## 六、资源与职责','| 角色 | 职责 | 投入要求 |','| --- | --- | --- |','| 项目负责人 | [职责] | [投入] |','## 七、风险与应对','| 风险 | 可能性 | 影响 | 应对措施 |','| --- | --- | --- | --- |','| [风险] | [高 / 中 / 低] | [影响] | [措施] |','## 八、验收标准','- 功能验收：[可测试的功能标准]','- 性能验收：[指标与测试方法]','- 安全验收：[检查项]','- 文档验收：[交付材料]'
],['实施方案','项目计划','交付']),
doc('product-prd','产品需求文档 PRD','产品研发','从用户问题到功能交互、指标和验收的完整需求结构',['需求背景','目标用户','核心场景','需求范围','功能设计','指标与验收'],[
'# 产品需求文档（PRD）','> 产品 / 功能：[名称] · 版本：[版本] · 状态：[草稿 / 评审 / 已确认]','## 一、需求背景','[说明用户遇到的问题、当前解决方式及其不足。]','## 二、目标用户与核心场景','- **目标用户：** [用户群体]','- **核心场景：** [触发条件与使用环境]','- **用户诉求：** [用户希望完成的任务]','## 三、产品目标与非目标','### 产品目标','- [目标一]','- [目标二]','### 非目标','- [本期明确不解决的事项]','## 四、需求范围与优先级','| 需求 | 用户价值 | 优先级 | 本期范围 |','| --- | --- | --- | --- |','| [需求] | [价值] | P0 / P1 / P2 | 是 / 否 |','## 五、功能与交互设计','### 功能一：[名称]','- 入口：[入口位置]','- 前置条件：[条件]','- 操作流程：[步骤]','- 系统反馈：[成功 / 失败 / 加载状态]','- 异常处理：[异常与恢复方式]','### 功能二：[名称]','- 操作流程：[步骤]','- 系统反馈：[反馈]','## 六、关键状态','| 状态 | 用户操作 | 系统表现 | 可执行动作 |','| --- | --- | --- | --- |','| 初始态 | [操作] | [表现] | [动作] |','| 加载态 | [操作] | [表现] | [动作] |','| 错误态 | [操作] | [表现] | [恢复方式] |','## 七、数据与成功指标','| 指标 | 定义 / 口径 | 基线 | 目标 |','| --- | --- | --- | --- |','| [指标] | [口径] | [基线] | [目标] |','## 八、验收标准','- [ ] 正常流程可完成。','- [ ] 空状态、加载状态和错误状态有明确反馈。','- [ ] 关键操作可撤销或有安全确认。','- [ ] 权限、性能和兼容性符合要求。','## 九、风险与待确认问题','- [问题]：负责人 [姓名]，确认时间 [日期]。'
],['PRD','产品设计','需求']),
doc('data-analysis','数据分析报告','数据分析','围绕业务问题、数据口径、发现、解释和建议形成可复核报告',['分析问题','数据口径','核心发现','原因分析','建议与验证'],[
'# 数据分析报告','> 分析主题：[主题] · 数据周期：[周期] · 数据版本：[版本]','## 一、分析问题','[明确本次分析要回答的业务问题，以及结论将支持什么决策。]','## 二、数据范围与口径','- **数据来源：** [系统 / 表 / 文件]','- **统计周期：** [开始日期—结束日期]','- **统计对象：** [对象范围]','- **指标口径：** [定义、过滤条件、去重规则]','- **数据限制：** [缺失、延迟、抽样或偏差]','## 三、核心发现','| 指标 | 当前值 | 对比值 | 变化 | 解释 |','| --- | ---: | ---: | ---: | --- |','| [指标一] | [数值] | [数值] | [变化率] | [解释] |','| [指标二] | [数值] | [数值] | [变化率] | [解释] |','## 四、原因分析','1. **现象：** [观察到的变化]','   - 证据：[数据或事实]','   - 可能原因：[原因假设]','2. **现象：** [观察到的变化]','   - 证据：[数据或事实]','   - 可能原因：[原因假设]','## 五、结论与建议','- **结论：** [基于证据得出的判断]。','- **建议：** [建议采取的行动]。','- **验证：** [如何判断建议有效]。','## 六、后续验证计划','| 验证事项 | 观测指标 | 时间窗口 | 责任人 |','| --- | --- | --- | --- |','| [事项] | [指标] | [周期] | [姓名] |','## 七、附录','[补充查询条件、计算过程、样本说明和口径变更记录。]'
],['数据报告','指标','分析']),
doc('lesson-plan','课堂教学设计','教学研究','把学情、目标、教学活动、师生活动和评价安排在同一份教案中',['学情分析','教学目标','重点难点','教学流程','学习评价','课后反思'],[
'# 课堂教学设计','- **课题：** [课题名称]','- **学段 / 年级：** [学段、年级]','- **课时：** [课时]','- **设计者：** [姓名]','## 一、学情分析','[描述学生已有经验、认知特点、学习困难及差异化支持需求。]','## 二、教学目标','1. **知识与理解：** [学生能够理解或识别什么]。','2. **过程与方法：** [学生能够运用什么方法完成任务]。','3. **态度与行动：** [学生能够形成什么认识或行动]。','## 三、教学重点与难点','- **重点：** [重点内容]','- **难点：** [学生可能遇到的理解或迁移困难]','## 四、教学准备','- 教师准备：[材料、课件、设备]','- 学生准备：[经验、材料或预习任务]','## 五、教学流程','| 环节 | 时间 | 教师活动 | 学生活动 | 设计意图 |','| --- | ---: | --- | --- | --- |','| 导入 | [分钟] | [引导方式] | [参与方式] | [目的] |','| 探究 | [分钟] | [任务与提问] | [讨论与实践] | [目的] |','| 展示 | [分钟] | [组织反馈] | [表达与互评] | [目的] |','| 总结 | [分钟] | [归纳迁移] | [反思行动] | [目的] |','## 六、学习评价','- **过程评价：** [观察什么行为或作品]','- **结果评价：** [用什么标准判断目标达成]','- **反馈方式：** [如何帮助学生改进]','## 七、课后反思','[记录目标达成情况、学生真实反应、需要调整的环节和下一次改进方向。]'
],['教案','课堂活动','教学设计']),
doc('research-proposal','课题研究方案','教学研究','适用于教育研究与项目研究的完整设计框架',['问题提出','概念界定','研究目标','研究内容','研究方法','实施步骤','实践成果'],[
'# 课题研究方案','- **课题名称：** [名称]','- **研究周期：** [起止时间]','- **研究对象：** [对象范围]','- **负责人：** [姓名]','## 一、问题提出','[从现实背景、已有研究和实践问题出发，说明研究的必要性与价值。]','## 二、核心概念界定','| 概念 | 本研究中的含义 | 研究边界 |','| --- | --- | --- |','| [概念一] | [界定] | [边界] |','## 三、研究目标','1. [目标一]','2. [目标二]','3. [目标三]','## 四、研究内容','### 研究内容一：[名称]','[研究重点、关键问题与预期观察点。]','### 研究内容二：[名称]','[研究重点、关键问题与预期观察点。]','## 五、研究方法与证据来源','| 方法 | 主要用途 | 资料 / 证据 | 分析方式 |','| --- | --- | --- | --- |','| 文献研究 | [用途] | [资料] | [方法] |','| 问卷 / 访谈 | [用途] | [资料] | [方法] |','| 行动研究 | [用途] | [资料] | [方法] |','## 六、研究对象与实施步骤','| 阶段 | 时间 | 主要任务 | 阶段成果 |','| --- | --- | --- | --- |','| 准备阶段 | [时间] | [任务] | [成果] |','| 实施阶段 | [时间] | [任务] | [成果] |','| 总结阶段 | [时间] | [任务] | [成果] |','## 七、评价与质量控制','[说明评价指标、测量工具、资料复核、伦理保护和偏差控制方式。]','## 八、预期实践成果','- [工具 / 活动方案 / 课程资源 / 操作指南]','- [应用场景与推广方式]','## 九、完成条件与保障','[说明团队分工、时间安排、组织支持和风险应对。]'
],['课题','研究设计','教育']),
doc('reading-notes','深度阅读笔记','个人知识','从摘要、观点、证据和个人思考形成可复用的阅读记录',['书籍信息','内容摘要','关键观点','证据摘录','个人思考','行动应用'],[
'# 深度阅读笔记','## 一、书籍 / 文章信息','- **标题：** [书名 / 文章名]','- **作者：** [作者]','- **来源：** [出版社 / 期刊 / 链接]','- **阅读日期：** [日期]','## 二、内容摘要','[用自己的话概括作者试图回答的核心问题和主要论证。]','## 三、关键观点','### 观点一：[观点名称]','[观点解释与适用条件。]','### 观点二：[观点名称]','[观点解释与适用条件。]','## 四、重要证据与摘录','> [摘录原文，注明页码或章节。]','## 五、个人思考与质疑','- 我认同的部分：[理由]','- 我有疑问的部分：[问题]','- 与已有知识的联系：[联系]','## 六、行动应用','1. [可以尝试的行动]','2. [需要进一步查证的问题]','## 七、一句话总结','[这次阅读最值得保留的一条认识。]'
],['读书笔记','知识管理','学习']),
doc('technical-design','技术设计说明','产品研发','面向开发与评审，说明架构、数据流、接口、异常和测试策略',['设计背景','架构概览','模块设计','数据与接口','异常与安全','测试策略'],[
'# 技术设计说明','- **系统 / 模块：** [名称]','- **版本：** [版本]','- **作者：** [姓名]','- **评审状态：** [待评审 / 已确认]','## 一、设计背景与约束','[说明需求来源、现状、技术约束、兼容要求和本次不包含的内容。]','## 二、总体架构',fence+'mermaid\nflowchart LR\n  A[用户 / 调用方] --> B[接入层]\n  B --> C[业务服务]\n  C --> D[数据 / 外部依赖]\n  D --> C\n  C --> E[结果返回]\n'+fence,'## 三、模块职责','| 模块 | 职责 | 输入 | 输出 |','| --- | --- | --- | --- |','| [模块一] | [职责] | [输入] | [输出] |','| [模块二] | [职责] | [输入] | [输出] |','## 四、数据结构与接口','### 数据结构','[关键字段、类型、约束、默认值和兼容策略。]','### 接口约定','| 接口 | 方法 | 请求 | 响应 | 错误码 |','| --- | --- | --- | --- | --- |','| [接口] | [GET / POST] | [结构] | [结构] | [错误码] |','## 五、异常处理与安全','- 超时与重试：[策略]','- 幂等与并发：[策略]','- 权限与凭据：[策略]','- 日志与脱敏：[策略]','## 六、性能与容量','[给出并发、吞吐、延迟、内存和数据规模目标及依据。]','## 七、测试策略','- 单元测试：[范围]','- 集成测试：[范围]','- 兼容测试：[范围]','- 压力与故障测试：[范围]','## 八、上线与回滚','[部署步骤、监控指标、灰度策略、回滚触发条件。]'
],['技术方案','架构','开发']),
doc('decision-record','技术决策记录 ADR','产品研发','记录背景、备选方案、决策依据和后续影响',['决策背景','备选方案','决策结果','影响与风险','后续行动'],[
'# 技术决策记录（ADR）','- **决策编号：** [ADR-001]','- **状态：** [提议 / 已接受 / 已废弃]','- **日期：** [日期]','- **决策人：** [姓名]','## 一、决策背景','[描述需要做出决策的问题、约束和触发原因。]','## 二、决策目标与约束','- 目标：[目标]','- 约束：[性能、成本、兼容性、安全或团队能力]','## 三、备选方案','### 方案 A：[名称]','- 优点：[优点]','- 缺点：[缺点]','### 方案 B：[名称]','- 优点：[优点]','- 缺点：[缺点]','## 四、决策结果','**最终选择：** [方案]。','**决策依据：** [事实、数据和权衡理由。]','## 五、影响与风险','- 正向影响：[影响]','- 已知风险：[风险]','- 缓解措施：[措施]','## 六、后续行动','| 行动 | 负责人 | 截止时间 | 状态 |','| --- | --- | --- | --- |','| [行动] | [姓名] | [日期] | 待开始 |'
],['ADR','决策','技术']),
doc('personal-wiki','个人知识库首页','个人知识','建立主题索引、常用资料、待研究问题和知识关联',['知识主题','常用资料','待研究问题','近期沉淀','关联索引'],[
'# 我的知识库','> 用主题组织知识，让资料能够被再次找到、理解和使用。','## 一、知识主题','| 主题 | 核心问题 | 入口文档 |','| --- | --- | --- |','| [主题一] | [想弄清的问题] | [链接或文件名] |','| [主题二] | [想弄清的问题] | [链接或文件名] |','## 二、常用资料','- [资料名称] — [用途与链接]','- [资料名称] — [用途与链接]','## 三、待研究问题','- [问题]：下一步查证 [方向]。','- [问题]：下一步实践 [行动]。','## 四、近期知识沉淀','- [日期]：[新观点或新发现]','## 五、关联索引','- [[主题一]]','- [[主题二]]','- [[待读清单]]'
],['知识管理','个人 wiki','索引'])
];
export const BLOCK_TEMPLATES=[
{id:'title',name:'文档标题',category:'文档结构',description:'主标题与一句说明',body:'# 文档标题\n\n> 一句话说明本文目的。'},
{id:'summary',name:'执行摘要',category:'文档结构',description:'快速概括背景、发现、结论与行动',body:'## 执行摘要\n\n[用 3–5 句话概括背景、核心发现、结论与建议。]'},
{id:'heading',name:'章节标题',category:'文档结构',description:'建立主要章节',body:'## 章节标题\n\n[本节主要内容。]'},
{id:'subheading',name:'小节标题',category:'文档结构',description:'拆分章节内部主题',body:'### 小节标题\n\n[补充说明。]'},
{id:'paragraph',name:'正文段落',category:'文字表达',description:'普通说明文字与上下文',body:'[在这里写清背景、事实、原因或结论。]'},
{id:'quote',name:'引用观点',category:'文字表达',description:'突出原话、定义或关键观点',body:'> [引用内容]\n> \n> —— [来源 / 作者]'},
{id:'callout',name:'重点提示',category:'文字表达',description:'突出重要说明或使用提示',body:'> **提示：** [需要读者特别注意的信息。]'},
{id:'warning',name:'风险提醒',category:'文字表达',description:'标注风险、限制或前置条件',body:'> **注意：** [风险 / 限制 / 前置条件]。\n> \n> **应对方式：** [处理建议]。'},
{id:'ordered-list',name:'步骤清单',category:'任务与行动',description:'适合流程、操作步骤和执行顺序',body:'1. [第一步]。\n2. [第二步]。\n3. [第三步]。'},
{id:'checklist',name:'待办清单',category:'任务与行动',description:'可逐项勾选的任务列表',body:'- [ ] [待办事项一]\n- [ ] [待办事项二]\n- [ ] [待办事项三]'},
{id:'unordered-list',name:'要点列表',category:'任务与行动',description:'并列展示多个要点',body:'- [要点一]\n- [要点二]\n- [要点三]'},
{id:'action-table',name:'行动责任表',category:'任务与行动',description:'任务、负责人、期限和状态',body:'| 行动事项 | 负责人 | 截止时间 | 状态 |\n| --- | --- | --- | --- |\n| [事项] | [姓名] | [日期] | 待开始 |'},
{id:'comparison-table',name:'对比分析表',category:'数据与分析',description:'按统一维度比较多个选项',body:'| 比较维度 | 方案 A | 方案 B | 结论 |\n| --- | --- | --- | --- |\n| [维度一] | [内容] | [内容] | [判断] |\n| [维度二] | [内容] | [内容] | [判断] |'},
{id:'risk-table',name:'风险登记表',category:'数据与分析',description:'记录风险、影响和应对措施',body:'| 风险 | 可能性 | 影响 | 应对措施 | 责任人 |\n| --- | --- | --- | --- | --- |\n| [风险] | [高 / 中 / 低] | [影响] | [措施] | [姓名] |'},
{id:'chart-line',name:'趋势折线图',category:'图表与结构',description:'展示指标随时间变化',body:fence+'echarts\n{"title":{"text":"趋势示例"},"tooltip":{"trigger":"axis"},"xAxis":{"type":"category","data":["一月","二月","三月"]},"yAxis":{"type":"value"},"series":[{"type":"line","data":[18,24,31],"smooth":true}]}\n'+fence},
{id:'chart-bar',name:'对比柱状图',category:'图表与结构',description:'比较不同类别的数值',body:fence+'echarts\n{"title":{"text":"分类对比"},"xAxis":{"type":"category","data":["类别 A","类别 B","类别 C"]},"yAxis":{"type":"value"},"series":[{"type":"bar","data":[42,68,55]}]}\n'+fence},
{id:'chart-pie',name:'构成饼图',category:'图表与结构',description:'展示各部分占比',body:fence+'echarts\n{"title":{"text":"构成示例"},"tooltip":{"trigger":"item"},"series":[{"type":"pie","radius":["38%","68%"],"data":[{"name":"类别 A","value":45},{"name":"类别 B","value":30},{"name":"类别 C","value":25}]}]}\n'+fence},
{id:'chart-dashboard',name:'指标卡片',category:'图表与结构',description:'并列展示关键指标与说明',body:fence+'dashboard\n{"title":"关键指标","metrics":[{"label":"完成率","value":"86%","note":"较上期 +6%"},{"label":"处理量","value":"1,280","note":"统计周期：本月"},{"label":"风险项","value":"3","note":"其中高优先级 1 项"}]}\n'+fence},
{id:'mermaid-flow',name:'流程图',category:'图表与结构',description:'通过 Mermaid 描述步骤与判断',body:fence+'mermaid\nflowchart TD\n  A[开始] --> B[处理任务]\n  B --> C{是否完成？}\n  C -->|是| D[结束]\n  C -->|否| B\n'+fence},
{id:'mermaid-sequence',name:'时序图',category:'图表与结构',description:'展示系统或角色之间的交互顺序',body:fence+'mermaid\nsequenceDiagram\n  participant U as 用户\n  participant A as 应用\n  participant S as 服务\n  U->>A: 提交请求\n  A->>S: 调用服务\n  S-->>A: 返回结果\n  A-->>U: 展示结果\n'+fence},
{id:'code',name:'代码示例',category:'技术内容',description:'插入带语言标识的代码块',body:fence+'text\n在这里粘贴代码或命令\n'+fence},
{id:'formula',name:'数学公式',category:'技术内容',description:'插入行间数学公式',body:'$$\nE = mc^2\n$$'},
{id:'decision',name:'决策记录',category:'协作与复盘',description:'记录决策、依据和后续影响',body:'### 决策：[决策事项]\n\n- **结论：** [最终决定]\n- **依据：** [关键事实 / 原则]\n- **影响：** [影响范围]\n- **责任人：** [姓名] · **生效时间：** [日期]'},
{id:'meeting-actions',name:'会议行动项',category:'协作与复盘',description:'适合会议纪要中的责任到人事项',body:'| 行动项 | 负责人 | 截止时间 | 验收方式 |\n| --- | --- | --- | --- |\n| [行动] | [姓名] | [日期] | [可验证结果] |'},
{id:'timeline',name:'阶段时间轴',category:'协作与复盘',description:'按阶段描述时间安排和里程碑',body:'| 阶段 | 时间 | 关键任务 | 里程碑 |\n| --- | --- | --- | --- |\n| 准备 | [时间] | [任务] | [成果] |\n| 实施 | [时间] | [任务] | [成果] |\n| 总结 | [时间] | [任务] | [成果] |'},
{id:'references',name:'参考资料',category:'文档结构',description:'整理来源、链接和引用信息',body:'## 参考资料\n\n1. [作者 / 机构]. [资料标题]. [年份]. [链接]\n2. [作者 / 机构]. [资料标题]. [年份]. [链接]'},
{id:'conclusion',name:'结论与建议',category:'文档结构',description:'汇总结论并提出可执行建议',body:'## 结论与建议\n\n- **结论：** [基于证据得出的判断]。\n- **建议：** [建议采取的行动]。\n- **验证：** [如何判断建议有效]。'},
{id:'divider',name:'章节分隔线',category:'文档结构',description:'分隔不同主题',body:'---'}
];
