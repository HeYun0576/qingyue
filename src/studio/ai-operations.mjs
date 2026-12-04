import {STUDIO_MEETING_CODE_EXAMPLE} from '../../electron/ai-meeting.mjs';
import {PAGE_BREAK_MARKDOWN} from './pagination-plan.mjs';
import {resolveStudioAnchor,planStudioInsert} from './workspace-insert.mjs';
import {sceneBindings,verifySceneWrite} from './scenes.mjs';
import {describeAiWhiteboard} from './ai-whiteboard.mjs';
import {describeAiMindMap,applyAiMindMap} from './ai-mindmap.mjs';
import {structuredDiagramText} from './diagram-model.mjs';
import {diagramLabel,timelineLabel,timelinePeriod} from './diagram-labels.mjs';
import {parseExtraDiagram,writeExtraDiagram,timelineEventRow} from './diagram-extra.mjs';
import {describeAiFlow} from './ai-flow.mjs';
import {studioLiteralBinding} from './ai-literal-edits.mjs';
import { workspaceBlocks,planWorkspaceBlockChange } from './workspace-blocks.mjs';
import { createChart, simpleChartTable, tableFromRows } from './studio-spec.mjs';

import { chartOption, parseRichJson } from '../renderer/rich-spec.mjs';

const textKinds=new Set(['heading_open','paragraph_open','bullet_list_open','ordered_list_open','blockquote_open','table_open','hr']);
const blockedTokens=new Set(['html_block','html_inline','fence','code_block','image','link_open','footnote_ref','footnote_anchor']);
const richKinds=new Set(['echarts','graph','dashboard','qingyue-ui','svg','mermaid']);
const actions=new Set(['replace','replaceCode','insertCode','delete','insertAfter','insertBefore','append','insertExample','insertTemplate','insertChart','insertChartFromPrompt','insertFlowchart','insertTimeline','changeChartType','editSvg','editComponent','layoutBlock','insertScene','insertLocalImage']);
const opFields={
 replace:['target','text'],delete:['target'],insertAfter:['target','text'],insertBefore:['target','text'],append:['text'],
 replaceCode:['target','language','text'],insertCode:['target','side','language','text'],
 editSvg:['target','commands'],editComponent:['target','commands'],changeChartType:['target','chart'],
 insertTemplate:['target','id'],insertExample:['target','id'],insertChart:['target','id','chart'],
 insertChartFromPrompt:['target','side','chart','title','columns','rows'],insertFlowchart:['target','side','direction','nodes','edges'],
 insertTimeline:['target','side','title','events'],
};
const tableChartNames={bar:'柱状图',line:'折线图',area:'面积图',pie:'饼图',donut:'环形图',scatter:'散点图'};
const maxBlock=3000,maxContext=12000,maxSnippet=12000,maxReply=52000;
const states=new WeakMap();
const fail=message=>{throw new Error(message);};
const plain=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max&&!/[\x00-\x08\x0b-\x1f\x7f]/u.test(value);
const identifier=id=>typeof id==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/u.test(id);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const keys=(value,allowed)=>Object.keys(value).every(key=>allowed.includes(key));
const tokensContain=(tokens,condition)=>tokens.some(token=>condition(token)||token.children&&tokensContain(token.children,condition));
const lineAt=(source,offset)=>1+(source.slice(0,offset).match(/\n/g)?.length??0);
const startsOf=source=>{const starts=[0];for(let i=0;i<source.length;i++)if(source[i]==='\n')starts.push(i+1);return starts;};
const sourceOnly=source=>{if(typeof source!=='string'||source.includes('\r'))fail('当前正文快照无效，请重新选择');};
const exact=(a,b)=>a.kind===b.kind&&a.info===b.info&&a.movable===b.movable&&
 (a.kind==='protected'?a.raw.trim()===b.raw.trim():a.raw===b.raw);
const noHidden=value=>!/(?:qy-studio-(?:scene|width|page-canvas)|<!--\s*qingyue:assets|data:[^\s]+;base64,)/iu.test(value);
// HTML is disabled in the editor parser; check literal markup, not every
// comparison sign or Markdown blockquote marker.
const hasMarkup=value=>/<(?:\/?[a-z][\w:.-]*(?=[\s/>])|[!?])/iu.test(value);
function editableText(card,parse){
 return card.movable&&!card.media&&textKinds.has(card.kind)&&card.bodyEnd===card.end&&noHidden(card.raw)&&
 !hasMarkup(card.raw)&&!tokensContain(parse(card.raw),token=>blockedTokens.has(token.type));
}
const codeLanguages=new Set('text plain plaintext python py javascript js jsx typescript ts tsx json jsonc bash sh shell zsh fish powershell ps1 bat batch cmd ruby rb rust rs go golang java c h cpp hpp c++ csharp cs c# fsharp sql html css scss less xml yaml yml toml ini conf nginx dockerfile makefile diff patch log csv markdown md lua swift kotlin dart php perl scala r'.split(' '));
function codeCard(card,parse){
 if(card.kind!=='fence'||!card.movable||card.media||card.bodyEnd!==card.end||card.raw.length>8000||!noHidden(card.raw))return undefined;
 const [token,...rest]=parse(card.raw),info=card.info.trim().toLowerCase();
 const end=card.raw.trimEnd().split('\n').at(-1).trim();
 if(!token||rest.length||token.type!=='fence'||token.level!==0||(info&&!codeLanguages.has(info))||!(end.length>=token.markup.length&&Array.from(end).every(ch=>ch===token.markup[0])&&card.raw.split('\n').length>=2))return undefined;
 const body=token.content.replace(/\n$/,'');
 return {body,language:info||'text'};
}
function codeSnippet(op,parse){
 const language=typeof op.language==='string'?op.language.trim().toLowerCase():'';
 const body=typeof op.text==='string'?op.text.replace(/\r\n/g,'\n'):'';
 if(!codeLanguages.has(language)||!plain(body,8000)||!body.trim()||!noHidden(body))
  fail('代码块格式不受支持；请给出普通语言和未围栏的代码正文。');
 // A code sample can itself demonstrate Markdown fences. Use a delimiter
 // longer than any potential closing run and verify exact parsed content.
 const runs=[...body.matchAll(/^ {0,3}(~+)[ \t]*$/gmu)].map(m=>m[1].length);
 const fence='~'.repeat(Math.max(3,...runs.map(n=>n+1)));
 const text=fence+language+'\n'+body+'\n'+fence,cards=workspaceBlocks(text,parse);
 if(cards.length!==1||codeCard(cards[0],parse)?.body!==body)fail('新的内容不是一个完整的普通代码块或超过 8000 字符。');
 return {text,cards};
}
export function resolveStudioAiCodeTarget(source,parse,line,quote='', exactRange){
 if(exactRange){
  const exact=workspaceBlocks(source,parse).find(card=>card.line===exactRange.start&&lineAt(source,Math.max(card.start,card.end-1))===exactRange.end);
  if(!exact||!codeCard(exact,parse))fail('第 '+exactRange.start+'–'+exactRange.end+' 行没有正好覆盖一个完整的普通代码块。请用代码框左侧标出的完整行号；正文未改。');
  return exact.line;
 }
 const cards=workspaceBlocks(source,parse).flatMap(card=>{const code=codeCard(card,parse);return code?[{card,code}]:[];});
 if(quote){
  const exact=cards.filter(({code})=>code.body.trim()===quote.trim());
  if(exact.length===1)return exact[0].card.line;
  if(exact.length>1){const selected=exact.find(({card})=>line>=card.line&&line<=lineAt(source,Math.max(card.start,card.end-1)));if(selected)return selected.card.line;}
  fail(exact.length?'有多个相同的代码块，请先点中正文里的目标代码块。':'贴上的代码与正文中的代码块不完全匹配，请先点中目标代码块再重试。');
 }
 const selected=cards.find(({card})=>line>=card.line&&line<=lineAt(source,Math.max(card.start,card.end-1)));
 if(selected)return selected.card.line;
 if(cards.length===1)return cards[0].card.line;
 fail(cards.length?'有多个代码块，请先点中要修改的那一个。':'没有找到支持原位编辑的普通代码块。图表配置和未闭合的代码围栏不会改动。');
}
function eligibleAnchor(card,parse){
 return card?.movable&&card.kind!=='qy_page_break'&&card.kind!=='code_block'&&
 (card.kind!=='fence'||richKinds.has(card.info.trim())||Boolean(parse&&codeCard(card,parse)));
}
// Only a simple native single-series chart has a lossless bar/line switch.
function switchableChart(card,parse){
 if(card?.kind!=='fence'||card.info.trim()!=='echarts'||card.raw.length>512*1024)return undefined;
 const raw=card.raw.slice(0,card.bodyEnd-card.start);
 const tokens=parse(raw);
 if(tokens.length!==1||tokens[0].type!=='fence')return undefined;
 const opening=raw.indexOf('\n')+1, closing=raw.lastIndexOf('\n');
 if(!opening||closing<opening||!raw.slice(closing+1).trim().startsWith(tokens[0].markup))return undefined;
 const json=raw.slice(opening,closing);
 try{
  const src=parseRichJson(json), series=Array.isArray(src.series)?src.series:[src.series], item=series[0];
  if(series.length!==1||!object(item)||!['bar','line'].includes(item.type)||!simpleChartTable(json)||
     !object(src.yAxis)||src.yAxis.type!=='value'||
     !keys(item,['type','name','data','smooth','label','itemStyle','emphasis','silent'])||
     ['dataset','visualMap','dataZoom','polar','calendar','radar','parallel','singleAxis'].some(key=>Object.hasOwn(src,key)))return undefined;
  chartOption(json);
  // One exact source token only. Duplicate or exotic spellings decline rather than rewriting JSON.
  const matches=[...json.matchAll(/"type"\s*:\s*"((?:bar|line))"/gu)];
  if(matches.length!==1||matches[0][1]!==item.type)return undefined;
  const match=matches[0],offset=match.index+match[0].lastIndexOf('"'+item.type+'"')+1;
  return {json,src,item,offset,opening};
 }catch{return undefined;}
}
function normalizeData(data){
 if(!object(data)||!identifier(data.id)||!Array.isArray(data.columns)||data.columns.length!==2||
   data.columns.some(part=>!plain(part,80)||part.includes('\n'))||!Array.isArray(data.rows)||data.rows.length===0||data.rows.length>30||
   data.rows.some(row=>!Array.isArray(row)||row.length!==2||!plain(row[0],80)||row[0].includes('\n')||typeof row[1]!=='number'||!Number.isFinite(row[1])))return undefined;
 return {id:data.id,columns:[...data.columns],rows:data.rows.map(row=>[...row])};
}
function promptChartData(op,prompt){
 const d=normalizeData({id:'prompt-rows',columns:op.columns,rows:op.rows});
 const labels=d?[...d.columns,...d.rows.map(([x])=>x),...(op.title===undefined?[]:[op.title])]:[];
 if(!d||labels.some(x=>!plain(x,80)||x!==x.trim()||/[\r\n<>]/u.test(x)||!noHidden(x)))
  fail('请使用两列数据、1–30 行分类和有限数值，名称与标题为简短纯文本。');
 const evidence=String(prompt).normalize('NFKC');
 // A number merely appearing somewhere in the prompt cannot authorize a
 // different category. Match complete pairs in order and consume each once.
 let start=0;
 for(const [label,n] of d.rows){
  const escaped=label.normalize('NFKC').replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
  const re=new RegExp('(?<![\\da-z_.])'+escaped+'(?:[ \\t]*(?:[:=|,]|为|是)[ \\t]*|[ \\t]+)([-+]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:e[-+]?\\d+)?)(?![\\d.a-z_]|,\\d{3}(?!\\d))','giu');
  re.lastIndex=start;
  let match;while((match=re.exec(evidence))&&Number(match[1])!==n){}
  if(!match)fail('指令中找不到顺序和数值都一致的「'+label+'：'+n+'」。请按“分类：数值”逐项给出，不会代填数据。');
  start=re.lastIndex;
 }
 return d;
}
function flowSpec(op){
 const direction=op.direction===undefined?'TD':op.direction;
 if(!['TD','LR'].includes(direction)||!Array.isArray(op.nodes)||!op.nodes.length||op.nodes.length>20||!Array.isArray(op.edges)||op.edges.length>30)
  fail('流程图支持 TD 或 LR，1–20 个节点、最多 30 条连线。');
 const refs=new Map(),simple=s=>diagramLabel.test(s);
 // IDs are proposal-local references, not Mermaid tokens: "end" and other
 // perfectly natural node names must not accidentally become directives.
 const nodes=op.nodes.map((node,i)=>{
  if(!object(node)||!keys(node,['id','label'])||typeof node.id!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,30}$/u.test(node.id)||refs.has(node.id))
   fail('流程图第 '+(i+1)+' 个节点标识无效或重复。');
  if(!simple(node.label))fail('流程图第 '+(i+1)+' 个节点名称不是安全的单行文字（请检查换行、链接或图形指令）。');
  const id='qy'+(i+1);refs.set(node.id,id);return {id,shape:'rect',label:node.label};
 });
 const seen=new Set(),edges=op.edges.map(edge=>{
  if(!object(edge)||!keys(edge,['from','to','label'])||!refs.has(edge.from)||!refs.has(edge.to)||edge.label!==undefined&&edge.label!==''&&!simple(edge.label))
   fail('流程图连线需要引用本图内已有节点，标签须为单行文字。');
  const key=JSON.stringify([edge.from,edge.to,edge.label??'']);
  if(seen.has(key))fail('流程图含有重复的连线。');seen.add(key);
  return {from:refs.get(edge.from),to:refs.get(edge.to),label:edge.label??'',style:'-->'};
 });
 const source=structuredDiagramText({family:'flow',direction,nodes,edges,accent:''});
 if(describeAiFlow(source)?.objects.length!==1+nodes.length+edges.length)fail('生成的流程图不能安全地继续编辑。');
 return source;
}
function timelineSpec(op){
 if(!Array.isArray(op.events)||!op.events.length||op.events.length>32)fail('时间线需要 1–32 个时间点。');
 const field=(s,what,period=false)=>{
  if(!timelineLabel.test(s)||period&&!timelinePeriod(s.trim()))
   fail(what+' 需为安全的单行文字，请检查分隔符、链接或图形指令。');
  return s.trim();
 };
 const rows=op.title===undefined?[]:[{type:'title',values:{text:field(op.title,'时间线标题')}}];
 op.events.forEach((e,i)=>{
  if(!object(e)||!keys(e,['period','text']))fail('时间线第 '+(i+1)+' 项必须包含时期与事件文字。');
  rows.push(timelineEventRow(field(e.period,'时间线第 '+(i+1)+' 项的时期',true),[field(e.text,'时间线第 '+(i+1)+' 项的事件')]));
 });
 const source=writeExtraDiagram({family:'timeline',rows});
 const reopened=parseExtraDiagram(source);
 if(reopened?.family!=='timeline'||JSON.stringify(reopened.rows)!==JSON.stringify(rows))fail('时间线数据不能完整往返，没有写入正文。');
 return source;
}
function inferData(card,parse){
 if(card?.kind!=='table_open')return undefined;
 const tokens=parse(card.raw),cells=[];let tableRow;
 for(const token of tokens){
  if(token.type==='tr_open'){tableRow=[];cells.push(tableRow);}
  if(token.type==='inline'){
   if(!tableRow||!token.children?.every(child=>child.type==='text'))return undefined;
   tableRow.push(token.content.trim());
  }
 }
 if(cells.length<2||cells.some(row=>row.length!==2))return undefined;
 const rows=cells.slice(1).map(([a,b])=>[a,/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/u.test(b)?Number(b):NaN]);
 return normalizeData({id:'selected-table',columns:cells[0],rows});
}
function richFragment(card,parse,kinds){
 const kind=card.info.trim();
 if(card.kind!=='fence'||!kinds.includes(kind))return undefined;
 const body=card.raw.slice(0,card.bodyEnd-card.start), tokens=parse(body);
 if(tokens.length!==1||tokens[0].type!=='fence'||tokens[0].level!==0)return undefined;
 const start=body.indexOf('\n')+1,end=body.lastIndexOf('\n');
 if(!start||end<start||!/^ {0,3}(?:~{3,}|`{3,})[ \t]*$/.test(body.slice(end+1)))return undefined;
 return {kind,start,end,source:body.slice(start,end)};
}
function captureLineRange(source,parse,cards,range){
 const lineOffsets=startsOf(source);
 if(!Number.isInteger(range.start)||!Number.isInteger(range.end)||range.start<1||range.end<range.start||range.end>lineOffsets.length||range.end-range.start>=120)
  fail('行号范围无效，每次最多修改 120 行。正文未改。');
 const start=lineOffsets[range.start-1],end=range.end===lineOffsets.length?source.length:lineOffsets[range.end]-1;
 const raw=source.slice(start,end);
 if(!raw.trim()||raw.length>12000)fail('所选行为空或内容过长，请缩小范围。正文未改。');
 const touched=cards.filter(c=>c.start<end&&c.end>start);
 if(!touched.length||touched.some(c=>!editableText(c,parse)))fail('该行范围包含受保护的内容、图表或代码块，请缩小范围或直接指定对应的组件。');
 const partial=touched.some(c=>c.start<start||c.end>end);
 if(partial&&(touched.length!==1||touched[0].kind!=='paragraph_open'))fail('不能只改结构化块的一部分，请选择完整段落或列表。');
 return {start,end,raw,first:range.start,last:range.end,touched,partial};
}
function applyLineRange(source,parse,state,reply,markedLines){
 const r=state.lineRange,[op]=reply.operations;
 if(reply.operations.length!==1||!object(op)||op.type!=='replace'||op.target!=='b1'||!keys(op,['type','target','text']))
  fail('本轮只允许替换指定的行。正文未改。');
 const snippet=basicSnippet(op.text,parse);
 if(snippet.text===r.raw)return {kind:'answer',message:'指定行没有需要修改的内容。'};
 const next=source.slice(0,r.start)+snippet.text+source.slice(r.end),delta=snippet.text.length-(r.end-r.start);
 const oldBefore=state.cards.filter(c=>c.end<=r.start),oldAfter=state.cards.filter(c=>c.start>=r.end);
 const nextCards=workspaceBlocks(next,parse);
 const before=nextCards.filter(c=>c.end<=r.start),after=nextCards.filter(c=>c.start>=r.start+snippet.text.length);
 if(before.length!==oldBefore.length||after.length!==oldAfter.length||before.some((c,i)=>c.start!==oldBefore[i].start||!exact(c,oldBefore[i]))||after.some((c,i)=>c.start!==oldAfter[i].start+delta||!exact(c,oldAfter[i])))
  fail('改动会影响范围以外的 Markdown 结构。正文未改。');
 if(r.partial){
  const [old]=r.touched,middle=nextCards.filter(c=>c.start<r.start+snippet.text.length&&c.end>r.start);
  if(middle.length!==1||middle[0].kind!==old.kind||middle[0].start!==old.start||middle[0].end!==old.end+delta)
   fail('改动会拆分所选部分所在的段落。请选择完整段落再改版式。');
 }
 const lineMap=remapMarkedLines(source,next,[{start:r.start,end:r.end,text:snippet.text}],markedLines);
 return {kind:'edit',source:next,summary:'已修改原第 '+r.first+'–'+r.last+' 行，范围以外的正文未改。',lineMap,changedLines:[r.first],
  edits:[{start:r.start,end:r.end,text:snippet.text}],steps:[{type:'replace',target:'b1',originalLine:r.first,line:r.first,endLine:lineAt(next,r.start+snippet.text.length),detail:'只替换指定源行'}]};
}
export function buildStudioAiContext(source,parse,options){
 sourceOnly(source);
 if(!object(options)||!['current','document'].includes(options.scope))fail('请选择 AI 可读取的正文范围');
 const cards=workspaceBlocks(source,parse),selected=Number.isInteger(options.line)?cards.find(card=>options.line>=card.line&&options.line<=lineAt(source,card.end)):undefined;
 if(options.lineRange){
  const lineRange=captureLineRange(source,parse,cards,options.lineRange);
  const state={provider:{scope:'current',blocks:[{id:'b1',kind:'line_range',line:lineRange.first,text:lineRange.raw,editable:true}],canAppend:false,catalog:[]}};
  states.set(state,{source,cards,lineRange});
  return state;
 }
 const dataOnly=options.dataOnly===true,codeOnly=options.codeOnly===true;
 if(codeOnly&&(!selected||!codeCard(selected,parse)||options.scope!=='current'))fail('代码块目标已失效。');
 if(dataOnly&&(options.scope!=='current'||selected?.kind!=='table_open'||!normalizeData(options.explicitData)))fail('请重新选择有效的表格列。');
 const catalog=new Map();
 for(const c of dataOnly||codeOnly?[]:(options.catalog??[])){
  if(!object(c)||!identifier(c.id)||catalog.has(c.id)||!plain(c.title,100))continue;
  if(['whiteboard','mindmap'].includes(c.kind)||c.kind==='localImage'&&c.id==='chosen-local-image'&&c.title==='当前选中的本机图片')catalog.set(c.id,{id:c.id,title:c.title,kind:c.kind});
  else if(['example','template'].includes(c.kind)&&plain(c.markdown,80000))catalog.set(c.id,{id:c.id,title:c.title,kind:c.kind,markdown:c.markdown});
  else continue;
  if(catalog.size>=128)break;
 }
 const scene=selected?.media&&selected.raw.includes('[qy-studio-scene-')?
  sceneBindings(source,parse(source)).find(b=>b.startLine===selected.line&&b.original===selected.raw.slice(0,selected.bodyEnd-selected.start)):undefined;
 const terminal=cards.at(-1),alias=new Map(),blocks=[];let budget=maxContext;
 const candidates=cards.map((card,i)=>({i,card,pageBreak:card.kind==='qy_page_break'&&card.raw.trim()===PAGE_BREAK_MARKDOWN&&card.movable}))
  .filter(e=>codeOnly?e.card===selected:eligibleAnchor(e.card,e.card===selected||e.card===terminal?parse:undefined)||e.pageBreak);
 // Reserve the explicitly selected block even when it appears after the
 // bounded prefix. The final eligible block preserves a trusted append anchor.
 const preferred=options.scope==='current'?candidates.filter(e=>e.card===selected):
  [candidates.find(e=>e.card===selected),candidates.find(e=>e.card===terminal),...candidates].filter(Boolean);
 const limited=[...new Map(preferred.map(e=>[e.i,e])).values()].slice(0,48);
 for(const {i,card,pageBreak} of limited){
  const code=card===selected&&!dataOnly?codeCard(card,parse):undefined;
  const edit=!dataOnly&&editableText(card,parse),expose=!!code||edit&&card.raw.length<=maxBlock&&card.raw.length<=budget;
  const chart=switchableChart(card,parse);
  const svg=card===selected&&options.svg?richFragment(card,parse,['svg']):undefined;
  const diagram=svg&&options.svg.describeAiSvg(svg.source);
  const rich=card===selected&&options.components?richFragment(card,parse,['mermaid','echarts','graph','dashboard','qingyue-ui']):undefined;
  const native=card===selected&&scene?(scene.kind==='whiteboard'?describeAiWhiteboard(scene.source):describeAiMindMap(scene.source)):undefined;
  const component=native||(rich&&options.components.describeAiComponent(rich.kind,rich.source));
  const componentsLabel={sequence:'时序图',mindmap:'原生思维导图',mindmapDiagram:'Mermaid 思维导图',state:'状态图',whiteboard:'原生白板',flow:'流程图',gantt:'甘特图',erDiagram:'ER 图',classDiagram:'类图',timeline:'时间线',data:'数据组件'};
  const stub=dataOnly?'已选表格，仅提供用户选择的两列':pageBreak?'现有手动分页符（可按位置移除）':component?'选中的可编辑 '+(componentsLabel[component.kind]||'组件'):diagram?'选中的可编辑 SVG 图':expose?card.raw:chart?('现有'+(chart.item.type==='bar'?'柱状图':'折线图')+'，可保留数据切换图形') :card.media?'现有原生组件，可引用插入位置':'受保护或太长，只提供位置';
  alias.set('b'+(i+1),{card,editable:edit&&expose,code,chart,svg:diagram?svg:undefined,rich:component?rich:undefined,scene:native?scene:undefined,componentKind:component?.kind});
  blocks.push({id:'b'+(i+1),kind:code?'display_code':card.kind,line:card.line,text:stub,editable:expose,layout:{media:card.media,...(pageBreak?{pageBreak:true}:{}),...(card.media?{width:card.width,align:card.align}:{})},...(chart?{chartType:chart.item.type}:{}),...(diagram?{diagram}:{}),...(component?{component}:{})});
  if(expose)budget-=card.raw.length;
 }
 blocks.sort((a,b)=>a.line-b.line);
 const coverage=options.scope==='document'?{total:cards.length,sent:blocks.length,withText:blocks.filter(b=>b.editable).length}:undefined;
 // A nonempty protected terminal block is never treated as an append anchor.
 const canAppend=!codeOnly&&!dataOnly&&(!source.trim()||Boolean(terminal&&eligibleAnchor(terminal,parse)&&
   (options.scope==='document'?Array.from(alias.values()).some(e=>e.card===terminal):terminal===selected)));
 const data=normalizeData(options.explicitData)??inferData(selected,parse);
 const state={provider:{scope:options.scope,blocks,canAppend,...(coverage?{coverage}:{}),catalog:[...catalog.values()].map(({id,title,kind})=>({id,title,kind})),...(data?{data:{id:data.id,columns:[...data.columns],rows:data.rows.map(row=>[...row])}}:{})}};
 states.set(state,{source,cards,alias,catalog,data,canAppend,scope:options.scope,dataOnly,codeOnly,svg:options.svg,components:options.components});
 return state;
}
function basicSnippet(value,parse,preserveWhitespace=false){
 if(!plain(value,maxSnippet)||!value.trim()||hasMarkup(value)||!noHidden(value)||
    /(^|\n)[ \t]*(?:`{3,}|~{3,}|\[[^\]\n]+\]:)|\b(?:https?|file|javascript|data):/iu.test(value))
    fail('AI 只能生成普通 Markdown 正文，不能引入代码块、链接或隐藏资源');
 const text=preserveWhitespace?value:value.trim();
 const tokens=parse(text);
 const cards=workspaceBlocks(text,parse);
 if(!cards.length||cards.some(card=>!editableText(card,parse))||tokensContain(tokens,token=>blockedTokens.has(token.type)))
  fail('AI 文本包含不支持的 Markdown 结构');
 return {text,cards};
}
function trustedSnippet(value,parse){
 if(!plain(value,80000)||!noHidden(value))fail('此素材需要资源迁移，当前 AI 版本不支持自动插入');
 const text=value.trim(),cards=workspaceBlocks(text,parse);
 if(!cards.length||cards.some(card=>!card.movable||
   card.kind==='code_block'||card.kind==='fence'&&!richKinds.has(card.info.trim())&&!(card.info.trim()==='text'&&['在这里粘贴代码或命令',STUDIO_MEETING_CODE_EXAMPLE].includes(card.raw.trimEnd().split('\n').slice(1,-1).join('\n')))))
  fail('此组件包含受保护的结构，当前 AI 版本不支持自动插入');
 return {text,cards};
}
function parseReply(raw){
 if(typeof raw==='string'){
  if(!plain(raw,maxReply))fail('模型返回超过限制');
  try{raw=JSON.parse(raw);}catch{fail('模型未返回完整结构化提案，原文未改动');}
 }
 if(!object(raw))fail('模型未返回结构化提案，原文未改动');
 return raw;
}
function addSeparators(source,at,text){
 const before=source.slice(0,at),after=source.slice(at);
 const lead=!before||before.endsWith('\n\n')?'':before.endsWith('\n')?'\n':'\n\n';
 const tail=!after||after.startsWith('\n\n')?'':after.startsWith('\n')?'\n':'\n\n';
 return {text:lead+text+tail,lead:lead.length};
}
function remapMarkedLines(source,next,edits,oldLines){
 const old=startsOf(source),after=startsOf(next),nextLines=new Map(after.map((offset,i)=>[offset,i+1])),lineMap=new Map();
 for(const n of new Set(oldLines)){
  const origin=old[n-1];
  if(!Number.isInteger(n)||origin===undefined)fail('书签或批注的位置无法验证');
  const beforeText=source.slice(origin,old[n]===undefined?source.length:old[n]-1);
  let destination=origin;
  for(const e of edits){
   if(e.start===e.end&&e.start<=origin){destination+=e.text.length;continue;}
   if(e.start===e.end&&e.start===origin+beforeText.length&&e.text.startsWith('\n'))continue;
   if(e.start<=origin&&origin<e.end)fail('这项操作会改动带书签或批注的行，请先处理标记');
   if(e.end<=origin){destination+=e.text.length-e.end+e.start;continue;}
   if(e.start<=(old[n]??source.length)-1)fail('这项操作会改动带书签或批注的行，请先处理标记');
  }
  if(!nextLines.has(destination)||!next.startsWith(beforeText,destination))fail('无法安全保留书签或批注，原文未改动');
  lineMap.set(n,nextLines.get(destination));
 }
 return lineMap;
}
function layoutPlan(source,parse,state,op,summary,markedLines,prompt){
 if(!object(op)||!['move','duplicate','style','pageBreakBefore','pageBreakAfter','removePageBreak'].includes(op.action))fail('不支持这项正文版式操作。');
 const verb=({move:'移动|挪|调序|move|reorder',duplicate:'复制|拷贝|duplicate|copy',style:'缩放|对齐|调整|resize|align',
  pageBreakBefore:'分页|换页|page break',pageBreakAfter:'分页|换页|page break',removePageBreak:'取消|删除|移除|remove|delete'})[op.action];
 if(new RegExp('(?:不要|别|不必|不许|无需|禁止|不能|do not |don.t ).{0,6}(?:'+verb+')','iu').test(prompt))
  fail('本轮指令不允许这项排版操作，正文未改。');
 const entry=state.alias.get(op.target),card=entry?.card;
 if(!card||(!eligibleAnchor(card,parse)&&op.action!=='removePageBreak'))fail('正文块不在本轮授权范围，或该位置不是可操作正文。');
 const params={type:op.action,line:card.line,id:crypto.randomUUID().replaceAll('-','')};
 const index=state.cards.indexOf(card);
 let finalIndex=index,detail,result;
 if(op.action==='pageBreakBefore'||op.action==='pageBreakAfter'){
  if(!keys(op,['type','target','action'])||
    !/(?:分页符|分页|换页|page break)/iu.test(prompt)||
    !/(?:插入|加|新增|在.{0,18}(?:前|后)|\binsert\b|\badd\b)/iu.test(prompt))
   fail('请明确要求在这个正文块之前或之后插入分页符。');
  const before=op.action==='pageBreakBefore',neighbor=state.cards[index+(before?-1:1)];
  if(neighbor?.kind==='qy_page_break')return {kind:'answer',message:'这个位置已有分页符，没有重复插入。'};
  const anchor=resolveStudioAnchor(source,parse,card.line,before,true);
  if(!anchor)fail('请先选中整块正文，不能在块内部分页。');
  const planned=planStudioInsert(source,parse,anchor,PAGE_BREAK_MARKDOWN);
  result={source:planned.candidate,lineMap:remapMarkedLines(source,planned.candidate,[{start:planned.start,end:planned.start,text:planned.text}],markedLines)};
  finalIndex=index+(before?0:1);detail='在原第 '+card.line+' 行内容'+(before?'之前':'之后')+'插入一个手动分页符';
 }else if(op.action==='removePageBreak'){
  if(!keys(op,['type','target','action'])||card.kind!=='qy_page_break'||card.raw.trim()!==PAGE_BREAK_MARKDOWN)
   fail('请明确选择已存在的手动分页符，不能用这个操作移除正文。');
  if(!/(?:删除|去掉|取消|移除).{0,18}(?:分页符|分页|换页)|\b(?:remove|delete)\b.{0,24}\bpage break\b/iu.test(prompt))
   fail('请明确要求移除手动分页符。');
  if(state.cards.length<2)fail('请先添加正文，再调整只含分页符的空文档。');
  params.type='delete';finalIndex=Math.min(index,state.cards.length-2);detail='移除原第 '+card.line+' 行的手动分页符，不改动段落文字';
 }else if(op.action==='move'){
  if(!keys(op,['type','target','action','destination','side'])||!['before','after'].includes(op.side))
   fail('需要确定移动目标及前后方向。');
  if(!/(?:移动|挪|移到|调到|搬|放到|放在|换位置|调序|\bmove\b|\breorder\b)/iu.test(prompt))fail('请明确要求移动正文块。');
  if(state.scope!=='document')fail('移动跨块位置前，请把授权范围切换为「当前文档」。');
  const dst=state.alias.get(op.destination)?.card,hit=state.cards.indexOf(dst);
  if(!dst||!eligibleAnchor(dst,parse)||dst===card||hit<0)fail('请选择此文档中不同且已授权的目标块。');
  params.target=dst.line;params.before=op.side==='before';
  finalIndex=hit+(params.before?0:1)-(hit>index?1:0);
  detail='将第 '+card.line+' 行的块移到原第 '+dst.line+' 行'+(params.before?'之前':'之后');
 }else if(op.action==='duplicate'){
  if(!keys(op,['type','target','action'])||!/(?:复制|拷贝|副本|\bduplicate\b|\bcopy\b)/iu.test(prompt))fail('请明确要求复制这个正文块。');
  finalIndex=index+1;detail='复制第 '+card.line+' 行原件，副本插在其后';
 }else{
  if(!keys(op,['type','target','action','width','align'])||!card.media||
   (op.width===undefined&&op.align===undefined))fail('只有可调尺寸的富组件支持此版式操作。');
  if(!/(?:缩放|对齐|居中|靠左|靠右|宽度|宽一些|窄一些|调整大小|\balign\b|\bresize\b|\bwidth\b)/iu.test(prompt))fail('请明确要求调整这个块的宽度或对齐。');
  const width=op.width===undefined?card.width:op.width,align=op.align===undefined?card.align:op.align;
  if(!Number.isInteger(width)||width<25||width>100||
   (op.align!==undefined&&!['left','center','right'].includes(align)))fail('宽度支持 25%–100%，对齐支持居左、居中或居右。');
  if(op.width!==undefined&&!new Set(Array.from(String(prompt).normalize('NFKC').matchAll(/\d+/gu),m=>Number(m[0]))).has(width))
   fail('请明确给出所需的宽度百分比，避免替用户猜测。');
  params.width=width;params.align=align;
  detail='版式调整：宽度 '+width+'%，'+({left:'居左',center:'居中',right:'居右'}[align]||'保留原水平位置');
 }
 result??=planWorkspaceBlockChange(source,parse,params,markedLines);
 if(result.source===source)return {kind:'answer',message:'块已经位于指定位置或使用了该版式。'};
 const destination=workspaceBlocks(result.source,parse)[finalIndex];
 if(!destination)fail('无法定位排版后的块，正文未改。');
 let start=0,end=source.length,stop=result.source.length;
 while(start<end&&start<stop&&source[start]===result.source[start])start++;
 while(end>start&&stop>start&&source[end-1]===result.source[stop-1]){end--;stop--;}
 return {kind:'edit',source:result.source,summary,steps:[{type:'layoutBlock',target:op.target,
  originalLine:card.line,line:destination.line,endLine:lineAt(result.source,destination.end),detail}],
  changedLines:[destination.line],lineMap:result.lineMap,edits:[{start,end,text:result.source.slice(start,stop)}]};
}
const whiteboardPlans=new WeakMap();
export async function prepareStudioAiWhiteboard(source,context,rawReply,prepare){
 const state=states.get(context);
 if(!state||state.source!==source)fail('正文已变，请基于最新内容重新发起');
 const reply=parseReply(rawReply);
 if(reply.kind!=='edit'||!Array.isArray(reply.operations)||reply.operations.length>10)return undefined;
 const targets=reply.operations.filter(op=>op?.type==='editComponent'&&state.alias.get(op.target)?.scene?.kind==='whiteboard');
 if(!targets.length)return undefined;
 if(targets.length!==1||!keys(targets[0],['type','target','commands']))fail('一轮只支持修改一个已选白板，请合并操作。');
 const op=targets[0],binding=state.alias.get(op.target).scene;
 const built=await prepare(binding,op.commands);
 if(!built)return undefined;
 const token={};
 whiteboardPlans.set(token,{state,target:op.target,rawReply,built});
 return {token,asset:built.asset};
}
const insertScenePlans=new WeakMap();
export async function prepareStudioAiSceneInsertion(source,context,rawReply,prompt,prepare){
 const state=states.get(context);
 if(!state||state.source!==source)fail('正文已变，请基于最新内容重新发起');
 const reply=parseReply(rawReply);
 if(reply.kind!=='edit'||!Array.isArray(reply.operations))return undefined;
 const targets=reply.operations.filter(op=>['insertScene','insertLocalImage'].includes(op?.type));
 if(!targets.length)return undefined;
 if(targets.length!==1||reply.operations.length!==1)fail('插入可编辑素材请单独一轮，避免改动目标错位。');
 const op=targets[0];
 if(!keys(op,['type','target','id','side'])||!['before','after'].includes(op.side??'after'))fail('请指定素材要放在块前还是块后。');
 const item=state.catalog.get(op.id),personal=op.type==='insertLocalImage';
 if(!item||(personal?item.kind!=='localImage':!['whiteboard','mindmap'].includes(item.kind)))
  fail(personal?'请先在「我的素材」里明确选择一张图片给 AI 插入。':'这个素材不是已登记的内置原件。');
 // A trusted built-in is a tool choice, not a magic word the user must know.
 // A personal image is different: it must be the one explicitly handed over.
 const asksImage=/(?:选中|选的|这张|该|本机|这份|selected|this).{0,12}(?:图片|素材|图像|图|image)|选中项/iu.test(prompt);
 const forbids=/(?:不要|别|不必|无需|禁止|不能|do not |don.t ).{0,6}(?:插入|添加|加上|新增|放入|add|insert)/iu.test(prompt);
 if(forbids||personal&&!asksImage)fail(personal?'请明确要求插入这张已选图片；不能让 AI 自动浏览或选择个人素材。':'用户要求不插入该素材，文档未改。');
 if(op.target===undefined){
  if(!state.canAppend||op.side==='before')fail('文末不在已授权范围，请先选中正文块。');
 }else if(!state.alias.has(op.target)||state.alias.get(op.target).card.kind==='qy_page_break')fail('素材插入位置不在本次授权范围。');
 const built=await prepare(item),token={};
 insertScenePlans.set(token,{state,rawReply,built,item,target:op.target,side:op.side,type:op.type});
 return {token,asset:built.asset};
}
function applyPreparedScene(source,parse,state,rawReply,op,summary,markedLines,token){
 const plan=insertScenePlans.get(token);
 if(!plan||plan.state!==state||plan.rawReply!==rawReply||plan.item.id!==op.id||plan.target!==op.target||plan.side!==op.side||plan.type!==op.type)fail('素材原件和快照未通过准备校验。');
 const {built,item}=plan,entry=state.alias.get(op.target),card=entry?.card;
 const at=card?(op.side==='before'?card.start:card.end):source.length;
 const formatted=addSeparators(source,at,built.source);
 const next=source.slice(0,at)+formatted.text+source.slice(at);
 let assetLine;
 if(op.type==='insertLocalImage'){
  const id=built.asset?.id;
  if(typeof id!=='string'||!/^qy-image-[a-f0-9]{64}$/u.test(id)||
    !/^!\[(?:\\[\\\[\]]|[^\n\r\[\]\\])*\]\[qy-image-[a-f0-9]{64}\]$/u.test(built.source)||!built.source.endsWith(']['+id+']'))
   fail('本机图片没有通过嵌入资源校验。');
  if(!parse(built.source).some(t=>t.children?.some(c=>c.type==='image')))fail('本机图片无法解析为嵌入图片。');
  const old=sceneBindings(source,parse(source)),retained=sceneBindings(next,parse(next));
  if(old.length!==retained.length||old.some(b=>!retained.some(r=>r.id===b.id&&r.original===b.original)))
   fail('插入图片会影响已有创作场景，未写入。');
  const n=lineAt(next,at+formatted.lead);
  assetLine={startLine:n,endLine:n};
 }else{
  assetLine=verifySceneWrite(source,next,parse,built.id);
  if(assetLine.kind!==item.kind||assetLine.original!==built.source)fail('素材源场景绑定内容不匹配。');
 }
 const previous=state.cards,expected=workspaceBlocks(next,parse);
 const index=card?previous.indexOf(card)+(op.side==='before'?0:1):previous.length;
 if(expected.length!==previous.length+1||expected[index]?.raw!==built.source||
  expected.filter((_,i)=>i!==index).some((b,i)=>!exact(b,previous[i])))
  fail('素材插入会改动其他正文块，原文未改。');
 if(expected.filter(b=>b.kind==='fence'&&richKinds.has(b.info.trim())).length>32)fail('每篇文档最多支持 32 个富图表。');
 const edit={start:at,end:at,text:formatted.text},lineMap=remapMarkedLines(source,next,[edit],markedLines);
 return {kind:'edit',source:next,summary,lineMap,edits:[edit],changedLines:[assetLine.startLine],
  steps:[{type:op.type,target:op.target,originalLine:card?.line,line:assetLine.startLine,endLine:assetLine.endLine,
   detail:op.type==='insertLocalImage'?'已把你选择的一张本机图片嵌入正文':'插入「'+item.title+'」的原生可编辑副本'}]};
}
export function applyStudioAiPlan(source,parse,context,rawReply,markedLines=[],whiteboardToken,userPrompt=''){
 sourceOnly(source);
 const state=states.get(context);
 if(!state||state.source!==source)fail('正文已变，请基于最新内容重新发起');
 const reply=parseReply(rawReply);
 if(['answer','clarify'].includes(reply.kind)){
  if(!keys(reply,['kind','message'])||!plain(reply.message,4000)||!reply.message.trim())fail('模型回答无效');
  return {kind:reply.kind,message:reply.message};
 }
 if(reply.kind!=='edit'||!keys(reply,['kind','summary','operations'])||!plain(reply.summary,500)||!reply.summary.trim()||
    !Array.isArray(reply.operations)||reply.operations.length<1||reply.operations.length>10)
    fail('模型操作清单无效，原文未改动');
 if(state.lineRange)return applyLineRange(source,parse,state,reply,markedLines);
 if(state.codeOnly&&(reply.operations.length!==1||reply.operations[0]?.type!=='replaceCode'))fail('本轮只允许原位替换已定位的代码块。');
 if(state.dataOnly&&(reply.operations.length!==1||reply.operations[0]?.type!=='insertChart'||!state.alias.has(reply.operations[0]?.target)))
  fail('已选表格列仅授权生成图表，不能修改原表或执行其他操作。');
 if(reply.operations.some(op=>['insertScene','insertLocalImage'].includes(op?.type))){
  if(reply.operations.length!==1)fail('插入内置原件请单独一轮。');
  return applyPreparedScene(source,parse,state,rawReply,reply.operations[0],reply.summary,markedLines,whiteboardToken);
 }
 if(reply.operations.some(op=>op?.type==='layoutBlock')){
  if(reply.operations.length!==1)fail('移动、复制或调整版式请分轮进行，以免混用不同的块位置。');
  return layoutPlan(source,parse,state,reply.operations[0],reply.summary,markedLines,userPrompt);
 }
 const edits=[],literal=studioLiteralBinding(reply,context);
 if(literal&&reply.operations.length!==1)fail('本地精确替换提案已变化，正文未改。');
 for(const op of reply.operations){
  if(!object(op)||!actions.has(op.type))fail('不支持的 AI 操作');
  const {type,target}=op,entry=state.alias.get(target), card=entry?.card;
  const generated=['insertCode','insertChartFromPrompt','insertFlowchart','insertTimeline'].includes(type),chosen=isTrusted(type),atDocumentEnd=type==='append'||(chosen||generated)&&target===undefined;
  if(!Object.hasOwn(opFields,type)||!keys(op,['type',...opFields[type]]))fail('AI 操作包含未授权参数');
  if(generated&&op.side!==undefined&&(!['before','after'].includes(op.side)||atDocumentEnd&&op.side==='before'))fail('请指定有效的块前或块后位置，空文档只能追加。');
  if(atDocumentEnd){
   if(!state.canAppend)fail('文末超出已授权范围，请选中插入位置');
  }else if(!card||!eligibleAnchor(card,parse))fail('操作目标不在本次已授权范围内，请重新选择');
  if((type==='replace'||type==='delete')&&!entry?.editable)fail('这段内容受保护，不能由 AI 直接替换或删除');
  let snippet={text:'',cards:[]},detail,diagramSource;
  if(type==='editComponent'&&entry?.scene){
   const binding=entry.scene;
   let result;
   if(binding.kind==='whiteboard'){
    const prepared=whiteboardPlans.get(whiteboardToken);
    if(!prepared||prepared.rawReply!==rawReply||prepared.state!==state||prepared.target!==target)fail('白板快照未完成校验，原件未修改。');
    result=prepared.built;
   }else result=applyAiMindMap(binding,op.commands);
   if(result.source===binding.original)continue;
   const end=card.start+binding.original.length;
   const raw=result.source+card.raw.slice(binding.original.length);
   edits.push({type,target,card,start:card.start,end,text:result.source,lead:0,
    incoming:[{...card,raw,end:raw.length}],detail:result.detail.join('；'),removals:result.removals,disconnects:result.disconnects,componentKind:binding.kind,binding});
   continue;
  }
  if(type==='editSvg'||type==='editComponent'){
   const svg=type==='editSvg'?entry?.svg:entry?.rich;
   if(!svg||(type==='editSvg'?!state.svg:!state.components))fail('请先选中支持此操作的组件，再修改图中对象。');
   const result=type==='editSvg'?state.svg.applyAiSvg(svg.source,op.commands):state.components.applyAiComponent(svg.kind,svg.source,op.commands,userPrompt);
   if(result.source===svg.source)continue;
   const raw=card.raw.slice(0,svg.start)+result.source+card.raw.slice(svg.end);
   edits.push({type,target,card,start:card.start+svg.start,end:card.start+svg.end,text:result.source,lead:-svg.start,
    incoming:[{...card,raw,end:raw.length}],detail:result.detail.join('；'),removals:result.removals,disconnects:result.disconnects,componentKind:svg.kind==='mermaid'?entry.componentKind:svg.kind});
   continue;
  }else if(type==='changeChartType'){
   const chart=entry.chart;
   if(!chart||!['bar','line'].includes(op.chart))fail('仅可切换已选中的简单柱状图或折线图');
   if(op.chart===chart.item.type)continue;
   const {json,item,offset,opening,src}=chart, relative=opening+offset;
   const candidate=json.slice(0,offset)+op.chart+json.slice(offset+item.type.length);
   const expectedItem={...item,type:op.chart};
   const expectedOption={...src,series:Array.isArray(src.series)?[expectedItem]:expectedItem};
   chartOption(candidate);
   if(JSON.stringify(parseRichJson(candidate))!==JSON.stringify(expectedOption))
    fail('不能无损切换此图表类型');
   const raw=card.raw.slice(0,relative)+op.chart+card.raw.slice(relative+item.type.length);
   edits.push({type,target,card,start:card.start+relative,end:card.start+relative+item.type.length,
    text:op.chart,lead:-relative,incoming:[{...card,raw,end:raw.length}],
    detail:'原图切换为'+(op.chart==='bar'?'柱状图':'折线图')+'，保留原数据和设置'});
   continue;
  }else if(type==='insertFlowchart'||type==='insertTimeline'){
   diagramSource=type==='insertTimeline'?timelineSpec(op):flowSpec(op);
   snippet=trustedSnippet('~~~mermaid\n'+diagramSource+'\n~~~',parse);
   detail=type==='insertTimeline'?'插入可编辑时间线：'+op.events.length+' 个时间点':'插入可编辑流程图：'+op.nodes.length+' 个节点、'+op.edges.length+' 条连线';
  }else if(type==='insertChart'||type==='insertChartFromPrompt'){
   const d=type==='insertChart'?state.data:promptChartData(op,userPrompt);
   if(!d||type==='insertChart'&&d.id!==op.id)fail('请先选择有效的分类列与数值列，AI 不会编造数据');
   if(typeof op.chart!=='string'||!Object.hasOwn(tableChartNames,op.chart))fail('当前支持从选定数据创建柱状、折线、面积、饼图、环形和散点图');
   if(['pie','donut'].includes(op.chart)){
    if(d.rows.some(([,n])=>n<0)||!d.rows.some(([,n])=>n>0)||!Number.isFinite(d.rows.reduce((sum,[,n])=>sum+n,0)))fail('饼图和环形图需要非负数值、至少一项大于零且合计有限；原表未改。');
    if(new Set(d.rows.map(([name])=>name.trim())).size!==d.rows.length)fail('饼图和环形图的分类名称不能重复；可先汇总分类，或改画柱状图。');
   }
   if(op.chart==='scatter'&&d.rows.some(([x])=>!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/u.test(x.trim())||!Number.isFinite(Number(x))))fail('散点图需要第一列为数值 X、第二列为数值 Y；不把月份或文字自动换成序号。');
   const output=createChart(tableFromRows([d.columns,...d.rows]),{type:op.chart,title:op.title??d.columns[1],category:0,value:1,legend:['pie','donut'].includes(op.chart)});
   snippet=trustedSnippet(output.markdown,parse);
   detail=tableChartNames[op.chart]+'：'+d.columns.join(' / ')+'，'+d.rows.length+' 行'+(type==='insertChart'?'（沿用原表顺序和数值）':'（分类和数值已与本轮指令逐对核验）');
  }else if(type==='replaceCode'||type==='insertCode'){
   if(type==='replaceCode'&&!entry?.code)fail('请先选中要原位修改的普通代码块。');
   snippet=codeSnippet(op,parse);detail=type==='insertCode'?'插入普通代码块，不执行代码':'原位替换代码块，不执行代码';
  }else if(chosen){
   const item=state.catalog.get(op.id);
   if(!item||item.kind!==(type==='insertExample'?'example':'template'))fail('无法匹配登记的组件，请在目录中选择');
   snippet=trustedSnippet(item.markdown,parse);
   detail=item.title+(item.kind==='example'?'（内置示例数据）':'');
  }else if(type!=='delete'){
   snippet=basicSnippet(op.text,parse,!!literal);
   detail=snippet.text.length+' 字';
  }
  if(literal){
   const {start,end,oldText,newText}=literal;
   if(type!=='replace'||target!==literal.target||card.start!==literal.cardStart||card.end!==literal.cardEnd||
    start<card.start||end>card.end||source.slice(start,end)!==oldText||
    snippet.text!==source.slice(card.start,start)+newText+source.slice(end,card.end))fail('本地精确替换目标已变化，原文未改。');
   edits.push({type,target,card,start,end,text:newText,lead:0,stepLength:newText.length,incoming:snippet.cards,detail:'「'+oldText+'」 → 「'+newText+'」'});
   continue;
  }
  const replacing=type==='replace'||type==='replaceCode'||type==='delete';
  const before=type==='insertBefore'||generated&&op.side==='before';
  const start=atDocumentEnd?source.length:before||replacing?card.start:card.end;
  const end=replacing?card.end:start;
  if((type==='replace'||type==='replaceCode')&&snippet.text===card.raw)continue;
  const formatted=replacing?{text:snippet.text,lead:0}:addSeparators(source,start,snippet.text);
  const index=replacing?undefined:atDocumentEnd?state.cards.length:state.cards.indexOf(card)+(before?0:1);
  edits.push({start,end,...formatted,index,body:snippet.text,incoming:snippet.cards,type,target,card,atDocumentEnd,...(diagramSource?{diagramSource,componentKind:type==='insertTimeline'?'timeline':'flow'}:{}),detail:detail??'删除选定正文块'});
 }
 if(!edits.length)return {kind:'answer',message:'正文已经符合此提案，没有发生修改。'};
 edits.sort((a,b)=>a.start-b.start||a.end-b.end);
 // Multiple newly authored blocks at one boundary are ordered, not a
 // collision. Publish one insertion to Monaco so undo and cursor mapping
 // never depend on the engine's tie-breaking for equal zero-width edits.
 const mutations=[];
 for(let i=0;i<edits.length;){
  const first=edits[i];let j=i+1;
  if(mutations.length&&first.start<=mutations.at(-1).end)fail('多项操作重叠，未改动正文；请分开执行');
  if(first.index!==undefined){
   while(j<edits.length&&edits[j].start===first.start&&edits[j].index===first.index)j++;
   if(j>i+1){
    const head=first.text.slice(0,first.lead),tail=first.text.slice(first.lead+first.body.length);
    for(let k=i;k<j;k++){
     const e=edits[k],prefix=k===i?head:'\n\n';
     e.lead=prefix.length;e.text=prefix+e.body+(k===j-1?tail:'');
    }
   }
  }
  for(let k=i;k<j;k++)edits[k].editIndex=mutations.length;
  mutations.push({start:first.start,end:first.end,text:edits.slice(i,j).map(e=>e.text).join('')});
  i=j;
 }
 const replaced=new Map(edits.filter(e=>['replace','replaceCode','delete','changeChartType','editSvg','editComponent'].includes(e.type)).map(e=>[e.card,e]));
 const inserted=new Map();
 for(const e of edits)if(e.index!==undefined)inserted.set(e.index,[...(inserted.get(e.index)??[]),...e.incoming]);
 const expected=state.cards.flatMap((card,i)=>[...(inserted.get(i)??[]),...(replaced.get(card)?.incoming??[card])]);
 expected.push(...(inserted.get(state.cards.length)??[]));
 if(!expected.some(card=>card.kind!=='protected'))fail('这会清空正文，请改为更小的操作范围');
 let next='',cursor=0;
 for(const e of edits){next+=source.slice(cursor,e.start);e.destination=next.length+e.lead;next+=e.text;cursor=e.end;}
 next+=source.slice(cursor);
 for(const e of edits)if(e.binding)verifySceneWrite(source,next,parse,e.binding.id,e.binding);
 const parsed=workspaceBlocks(next,parse);
 if(parsed.length!==expected.length||parsed.some((card,i)=>!exact(card,expected[i])))
  fail('操作可能改变相邻 Markdown 结构或引用，原文未改动');
 if(parsed.filter(card=>card.kind==='fence'&&richKinds.has(card.info.trim())).length>32)
  fail('每篇文档最多支持 32 个富图表');
 const lineMap=remapMarkedLines(source,next,mutations,markedLines);
 const steps=edits.map(e=>({type:e.type,editIndex:e.editIndex,...(e.target?{target:e.target}:{}),...(e.card?{originalLine:e.card.line}:{}),
  line:lineAt(next,e.destination),endLine:lineAt(next,e.destination+(e.stepLength??e.incoming.reduce((len,card)=>Math.max(len,card.end),0))),detail:e.detail,...(e.componentKind?{componentKind:e.componentKind}:{}),...(e.diagramSource?{diagramSource:e.diagramSource}:{}),...(e.removals?{removals:e.removals}:{}),...(e.disconnects?{disconnects:e.disconnects}:{})}));
 const changedLines=[...new Set(steps.filter(s=>s.type!=='delete').map(s=>s.line))];
 return {kind:'edit',source:next,summary:reply.summary,steps,changedLines,lineMap,
  edits:mutations};
}
function isTrusted(action){return ['insertExample','insertTemplate','insertChart'].includes(action);}
