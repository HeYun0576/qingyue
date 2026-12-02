import {arrangeDocument,scanDocument} from './document-layout.mjs';

export const STUDIO_CHART_MIME='application/x-qingyue-studio-chart';
export const STUDIO_CHARTS=[
 ['bar','柱状图','比较不同类别','▂▅▇'],
 ['line','折线图','查看变化趋势','↗'],
 ['donut','环形图','查看组成比例','◉'],
 ['scatter','散点图','比较两个变量','∴'],
 ['area','面积图','展示变化与规模','◒'],
 ['pie','饼图','展示各项占比','◔'],
];
export function isStudioChart(value) { return STUDIO_CHARTS.some(entry=>entry[0]===value); }

export function resolveStudioAnchor(source,parse,line,before=false) {
 if(!source.trim())return {index:null,offset:source.length,label:'空白文档'};
 if(parse(source).some(token=>token.map&&['fence','code_block','front_matter'].includes(token.type)&&line>token.map[0]&&line<=token.map[1]))return null;
 const cards=scanDocument(source,parse);
 let i=cards.findIndex(card=>card.line>line);
 if(i<0)i=cards.length;
 i--;
 const card=cards[i];
 if(!card?.movable||card.kind==='code_block'||card.kind==='fence'&&!/^echarts$/.test(card.info))return null;
 // A preview drop on the top half of a source block denotes its leading
 // boundary, not an insertion into the text or a fallback to the end.
 if(before){
  if(i===0)return {index:-1,offset:card.start,label:'「'+card.label+'」之前'};
  const prev=cards[i-1];
  return prev.movable?{index:i-1,offset:prev.end,label:'「'+card.label+'」之前'}:null;
 }
 return {index:i,offset:card.end,label:'「'+card.label+'」之后'};
}

export function planStudioInsert(source,parse,anchor,snippet) {
 const candidate=arrangeDocument(source,parse,{type:'insert',index:anchor.index,snippet}).source;
 const start=anchor.offset,tail=source.slice(start),size=candidate.length-source.length;
 if(size<=0||candidate.slice(0,start)!==source.slice(0,start)||candidate.slice(start+size)!==tail)
  throw Error('无法在原位置安全插入，未修改文档');
 const text=candidate.slice(start,start+size);
 return {text,start,candidate,line:source.slice(0,start).split('\n').length+(text.match(/^\n*/)?.[0].length||0),caret:start+size};
}

