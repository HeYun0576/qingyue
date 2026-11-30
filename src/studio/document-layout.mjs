import {sceneCandidates} from './scenes.mjs';
// The draft is a reversible source transformation, not an HTML-to-Markdown converter.
const editable=new Set(['heading_open','paragraph_open','bullet_list_open','ordered_list_open','blockquote_open','table_open','fence','code_block','hr']);
const rich=new Set(['echarts','graph','dashboard','qingyue-ui','svg']);
const normal=s=>s.replace(/\r\n?/g,'\n');
const stripTail=s=>s.replace(/(?:\n[ \t]*)+$/,'');
const MAX_SOURCE=1024*1024,MAX_BLOCKS=500;
function validateSize(source){if(new TextEncoder().encode(source).length>MAX_SOURCE)throw Error('文档编排最多支持 1 MiB 正文');}
function closedFence(raw){
  const lines=raw.split('\n'),a=lines[0].match(/^ {0,3}(\x60{3,}|~{3,})/),b=lines.at(-1).match(/^ {0,3}(\x60{3,}|~{3,})[ \t]*$/);
  return !!(lines.length>=2&&a&&b&&a[1][0]===b[1][0]&&b[1].length>=a[1].length);
}
function label(raw,kind,info){
  const first=raw.split('\n').find(s=>s.trim())?.trim()||'';
  if(kind==='fence')return (info||'代码块')+' · '+(raw.split('\n')[1]||'').trim().slice(0,50);
  return first.replace(/^#{1,6}\s+/,'').slice(0,90)||kind;
}
export function scanDocument(source,parse){
  source=normal(source);validateSize(source);
  const lines=source.split('\n'),offsets=[0];for(let i=0;i<lines.length;i++)offsets.push(offsets[i]+lines[i].length+(i<lines.length-1?1:0));
  const tokens=parse(source),ranges=[];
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
  const cards=[];let cursor=0;
  function gap(end){
    const raw=source.slice(cursor,end);
    if(raw.trim())cards.push({start:cursor,end,raw,kind:'protected',info:'',line:source.slice(0,cursor).split('\n').length,movable:false,label:'受保护内容 · '+raw.trim().slice(0,55)});
  }
  for(const r of merged){
    if(r.start<cursor)throw Error('无法安全识别文档结构');
    gap(r.start);const raw=stripTail(source.slice(r.start,r.end)),end=r.start+raw.length;
    if(raw.trim()){
      const movable=!boundLines.has(r.line)&&!r.overlap&&editable.has(r.kind)&&!(r.kind==='fence'&&!closedFence(raw))&&!/<!--|<\/?audio\b|^\s*\[[^\]\n]+\]:/mi.test(raw);
      cards.push({start:r.start,end,raw,kind:r.kind,info:r.info,line:r.line,movable,label:boundLines.has(r.line)?'可编辑创作场景 · 请在原文打开编辑器':label(raw,r.kind,r.info)});
    }
    cursor=end;
  }
  gap(source.length);
  if(cards.length>MAX_BLOCKS)throw Error('文档编排最多支持 500 个内容块');
  return cards;
}
function signature(card){return JSON.stringify([card.kind,card.info,card.kind==='protected'?card.raw.trim():card.raw,card.movable]);}
function check(source,parse,expected){
  const next=scanDocument(source,parse);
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
export function arrangeDocument(source,parse,operation){
  source=normal(source);const cards=scanDocument(source,parse),expected=[...cards];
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
    else{const card=requireCard();offset=card.end;position=index+1;}
    const before=source.slice(0,offset),after=source.slice(offset);
    const prefix=before.length?(before.endsWith('\n\n')?'':before.endsWith('\n')?'\n':'\n\n'):'';
    candidate=before+prefix+next.content+(after.length?'\n\n':'\n')+after;
    expected.splice(position,0,...next.cards);selected=position;
  }else throw Error('未知编排操作');
  return {source:check(candidate,parse,expected),selected};
}

const fence=(kind,json)=>String.fromCharCode(96).repeat(3)+kind+'\n'+JSON.stringify(json,null,2)+'\n'+String.fromCharCode(96).repeat(3);
export const DOCUMENT_TEMPLATES=[
  {id:'analysis',name:'数据分析报告',description:'摘要、指标、趋势图与行动建议；图表为演示数据',body:['# 数据分析报告','## 摘要','请填写分析范围、数据来源及主要结论。','## 核心指标',fence('dashboard',{title:'示例指标（请替换）',metrics:[{label:'样本数',value:100,unit:'条'},{label:'完成率',value:80,unit:'%',progress:80}]}),'## 趋势分析',fence('echarts',{title:{text:'演示趋势（非实际数据）'},xAxis:{type:'category',data:['A','B','C']},yAxis:{type:'value'},series:[{type:'line',data:[1,2,3]}]}),'## 问题与建议','- 主要发现：待填写\n- 后续行动：待填写'].join('\n\n')},
  {id:'technical',name:'技术方案',description:'背景、目标、架构、实施和验收',body:['# 技术方案','## 背景与目标','说明现状、目标及约束。','## 架构设计',fence('graph',{title:'示例架构（请替换）',nodes:[{id:'a',name:'输入'},{id:'b',name:'处理'},{id:'c',name:'输出'}],links:[{source:'a',target:'b'},{source:'b',target:'c'}]}),'## 实施步骤','1. 准备\n2. 验证\n3. 上线','## 验收与风险','| 项目 | 验收条件 | 状态 |\n| --- | --- | --- |\n| 功能 | 待填写 | 待验证 |'].join('\n\n')},
  {id:'meeting',name:'工作总结与会议纪要',description:'工作进展、问题、决策及行动项',body:['# 工作总结与会议纪要','## 重点工作','- 待填写','## 问题与决策','- 待填写','## 后续行动','| 任务 | 负责人 | 截止时间 |\n| --- | --- | --- |\n| 待填写 | 待确定 | 待确定 |'].join('\n\n')},
];
export const BLOCK_TEMPLATES=[
  {name:'标题',body:'## 新章节'},
  {name:'正文',body:'在这里填写正文。'},
  {name:'清单',body:'- 待填写项目\n- 待填写项目'},
  {name:'表格',body:'| 项目 | 内容 |\n| --- | --- |\n| 待填写 | 待填写 |'},
  {name:'引用',body:'> 在这里填写说明或引用。'},
  {name:'分隔线',body:'***'},
  {name:'指标卡',body:fence('dashboard',{title:'示例指标（请替换）',metrics:[{label:'指标',value:0}]})},
  {name:'折线图',body:fence('echarts',{title:{text:'示例趋势（请替换）'},xAxis:{type:'category',data:['A','B','C']},yAxis:{type:'value'},series:[{type:'line',data:[1,2,3]}]})},
];
