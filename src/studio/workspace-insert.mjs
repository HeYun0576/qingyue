import {workspaceBlocks,refreshWorkspaceSnippet} from './workspace-blocks.mjs';
import {arrangeDocument,scanDocument} from './document-layout.mjs';
import {sceneBindings,sceneCandidates} from './scenes.mjs';

export const STUDIO_CHART_MIME='application/x-qingyue-studio-chart';
export const STUDIO_CHARTS=[
 ['bar','柱状图','比较不同类别','▂▅▇'],
 ['line','折线图','查看变化趋势','↗'],
 ['donut','环形图','查看组成比例','◉'],
 ['scatter','散点图','比较两个变量','∴'],
 ['area','面积图','展示变化与规模','◒'],
 ['pie','饼图','展示各项占比','◔'],
 ['timeline','时间线','梳理关键节点','⟶'],
 ['gantt','甘特图','规划任务区间','▰'],
 ['graph','关系拓扑','展示节点与连线','◇'],
 ['sankey','桑基图','展示流量去向','⇢'],
];
export function isStudioChart(value) { return STUDIO_CHARTS.some(entry=>entry[0]===value); }

export function resolveStudioAnchor(source,parse,line,before=false,visual=false) {
 if(!source.trim())return {index:null,offset:source.length,label:'空白文档'};
 if(visual){
  const cards=workspaceBlocks(source,parse),i=cards.findIndex(c=>c.line===line),card=cards[i];
  if(!card?.movable)return null;
  return {index:i,offset:before?card.start:card.end,label:'「'+card.label+'」'+(before?'之前':'之后'),visual:{line,before}};
 }
 const tokens=parse(source);
 if(tokens.some(token=>token.map&&['fence','code_block','front_matter'].includes(token.type)&&line>token.map[0]&&line<=token.map[1]))return null;
 const cards=scanDocument(source,parse,{scope:'workspace',tokens});
 let i=cards.findIndex(card=>card.line>line);
 if(i<0)i=cards.length;
 i--;
 const card=cards[i];
 if(!card?.movable||card.kind==='code_block'||card.kind==='fence'&&!/^echarts$/.test(card.info))return null;
 const label=card.kind==='bullet_list_open'||card.kind==='ordered_list_open'?'当前列表':'「'+card.label+'」';
 // A preview drop on the top half of a source block denotes its leading
 // boundary, not an insertion into the text or a fallback to the end.
 if(before){
  if(i===0)return {index:-1,offset:card.start,label:label+'之前'};
  const prev=cards[i-1];
  return prev.movable?{index:i-1,offset:prev.end,label:label+'之前'}:null;
 }
 return {index:i,offset:card.end,label:label+'之后'};
}

export function planStudioInsert(source,parse,anchor,snippet) {
 let candidate;
 // A template copied from a document can contain editable whiteboards or
 // mind maps and layout metadata. Reuse their substance, not their IDs.
 const native=/^\[qy-studio-(?:scene|width)-[a-f0-9]{32}\]:/m.test(snippet);
 let prior,added;
 if(native){
  const tokens=parse(snippet),scenes=sceneCandidates(snippet,tokens);
  if(scenes.length!==sceneBindings(snippet,tokens).length)throw Error('模板源场景不完整，请保留原稿或重新导入');
  snippet=refreshWorkspaceSnippet(snippet,parse,()=>globalThis.crypto.randomUUID().replaceAll('-',''));
  prior=sceneBindings(source,parse(source));
  added=sceneBindings(snippet,parse(snippet));
 }
 if(anchor.visual||native){
  const expected=workspaceBlocks(source,parse);
  let at;
  if(anchor.visual){
   const actual=resolveStudioAnchor(source,parse,anchor.visual.line,anchor.visual.before,true);
   if(!actual||actual.offset!==anchor.offset||actual.index!==anchor.index)throw Error('目标块已变化，未插入');
   at=anchor.index+(anchor.visual.before?0:1);
  }else if(!source.trim()&&anchor.offset===source.length)at=0;
  else{
   const after=expected.findIndex(card=>card.movable&&card.end===anchor.offset);
   const before=expected.findIndex(card=>card.movable&&card.start===anchor.offset);
   if(after>=0)at=after+1;
   else if(before>=0)at=before;
   else throw Error('请选择整个内容块的前后边界，不能在现有场景内部插入模板');
  }
  // The visual surface addresses rendered boundaries, including whole scenes.
  // Validate the complete source again rather than inserting inside a fence.
  const incoming=workspaceBlocks(snippet,parse);
  if(!incoming.length||incoming.some(c=>!c.movable))throw Error('新内容包含不可安全插入的结构');
  const before=source.slice(0,anchor.offset),after=source.slice(anchor.offset);
  const head=before.length&&!before.endsWith('\n\n')?(before.endsWith('\n')?'\n':'\n\n'):'';
  const tail=after.startsWith('\n\n')?'':after.startsWith('\n')?'\n':after?'\n\n':'\n';
  candidate=before+head+snippet.trimEnd()+tail+after;
  const next=workspaceBlocks(candidate,parse);
  expected.splice(at,0,...incoming);
  const sig=c=>JSON.stringify([c.kind,c.info,c.movable,c.kind==='protected'?c.raw.trim():c.raw]);
  if(next.length!==expected.length||next.some((c,i)=>sig(c)!==sig(expected[i])))throw Error('此位置可能改变相邻内容或引用，未插入');
  if(parse(candidate).filter(t=>t.type==='fence'&&['echarts','graph','dashboard','qingyue-ui','svg'].includes(t.info.trim())).length>32)throw Error('每篇文档最多 32 个富图表');
 }else candidate=arrangeDocument(source,parse,{type:'insert',index:anchor.index,snippet},{scope:'workspace'}).source;
 if(native&&added.length){
  const tokens=parse(candidate),after=sceneBindings(candidate,tokens);
  if(after.length!==prior.length+added.length||sceneCandidates(candidate,tokens).length!==after.length||[...prior,...added].some(item=>!after.some(scene=>scene.id===item.id&&scene.original===item.original)))
   throw Error('可编辑场景的数量超过限制，或插入会影响已有场景，未修改文档');
 }
 const start=anchor.offset,tail=source.slice(start),size=candidate.length-source.length;
 if(size<=0||candidate.slice(0,start)!==source.slice(0,start)||candidate.slice(start+size)!==tail)
  throw Error('无法在原位置安全插入，未修改文档');
 const text=candidate.slice(start,start+size);
 return {text,start,candidate,line:source.slice(0,start).split('\n').length+(text.match(/^\n*/)?.[0].length||0),caret:start+size};
}

