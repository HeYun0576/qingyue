import {scanDocument} from './document-layout.mjs';
import {sceneCandidates,sceneBindings,verifySceneWrite} from './scenes.mjs';

// A unique reference label per decorated block avoids reference collisions.
const RECORD=/^\[qy-studio-width-[a-f0-9]{32}\]: #qy-studio-width-v1-(\d{2,3})-(left|center|right|x\d{1,3})$/;
const ROOT_SCENE=/^\[qy-studio-scene-([a-f0-9]{32})\](?=:\s*#qy-studio-scene-v1-)/m;
const ROOT_WIDTH=/^\[qy-studio-width-([a-f0-9]{32})\](?=:\s*#qy-studio-width-v1-)/m;
const mediaFence=new Set(['echarts','graph','dashboard','qingyue-ui','svg','mermaid']);

export function workspaceBlocks(source,parse){
 const tokens=parse(source),scenes=new Map(sceneCandidates(source,tokens).map(c=>[c.startLine,c]));
 const lines=source.split('\n'),offsets=[0];
 for(const line of lines)offsets.push(offsets.at(-1)+line.length+1);
 const scanned=scanDocument(source,parse,{scope:'workspace',tokens}),result=[];
 let consumed=0;
 for(let card of scanned){
  if(card.end<=consumed)continue;
  if(card.start<consumed){
   const tail=source.slice(consumed,card.end),space=tail.match(/^\s*/)[0].length;
   if(space===tail.length)continue;
   const start=consumed+space;card={...card,start,raw:source.slice(start,card.end),line:source.slice(0,start).split('\n').length};
  }
  const scene=scenes.get(card.line);
  const visible=card.kind!=='protected';
  const media=!!scene||card.kind==='fence'&&mediaFence.has(card.info)||card.kind==='paragraph_open'&&/^!\[[^\n]*\](?:\[[^\n]*\]|\([^\n]*\))$/.test(card.raw);
  const bodyEnd=scene?offsets[scene.endLine-1]+lines[scene.endLine-1].length:card.end;
  const styleAt=bodyEnd+2;
  const styleLine=source.slice(styleAt).split('\n',1)[0];
  const style=media&&source.slice(bodyEnd,styleAt)==='\n\n'&&RECORD.exec(styleLine);
  const validStyle=style&&+style[1]>=25&&+style[1]<=100&&(!style[2].startsWith('x')||+style[2].slice(1)<=100);
  const end=validStyle?styleAt+styleLine.length:bodyEnd;
  consumed=end;
  if(card.start< (result.at(-1)?.end??0))continue;
  result.push({...card,raw:source.slice(card.start,end),end,bodyEnd,movable:visible&&(card.movable||!!scene),media,width:validStyle?+style[1]:100,align:validStyle?style[2]:'center'});
 }
 return result;
}
const signature=c=>JSON.stringify([c.kind,c.info,c.movable,c.kind==='protected'?c.raw.trim():c.raw]);
function styled(source,card,width,align,newId){
 if(!card.media||!Number.isInteger(width)||width<25||width>100||!(/^(left|center|right|x(?:[0-9]|[1-9][0-9]|100))$/.test(align)))throw Error('该块不支持这个尺寸或对齐');
 const existing=card.raw.slice(card.bodyEnd-card.start).match(/qy-studio-width-([a-f0-9]{32})/);
 const id=existing?.[1]||newId;
 if(!/^[a-f0-9]{32}$/.test(id||''))throw Error('排版记录无效');
 return source.slice(card.start,card.bodyEnd)+(width===100&&align==='center'?'':'\n\n[qy-studio-width-'+id+']: #qy-studio-width-v1-'+width+'-'+align);
}
function cloneRaw(card,source,parse,id){
 const body=source.slice(card.start,card.bodyEnd),layout=source.slice(card.bodyEnd,card.end);
 const scene=ROOT_SCENE.exec(body),width=ROOT_WIDTH.exec(layout);
 if((scene||width)&&(!/^[a-f0-9]{32}$/.test(id||'')||source.includes('qy-studio-scene-'+id)||source.includes('qy-studio-width-'+id)))throw Error('副本标识无效，请重试');
 if(scene){
  const bindings=sceneBindings(source,parse(source));
  if(!bindings.some(s=>s.startLine===card.line&&s.id==='qy-studio-scene-'+scene[1]))throw Error('无法复制不完整的源场景；可以保留原图或重新插入源文件');
 }
 const nextBody=scene?body.replace(ROOT_SCENE,'[qy-studio-scene-'+id+']'):body;
 return {raw:nextBody+(width?layout.replace(ROOT_WIDTH,'[qy-studio-width-'+id+']'):layout),sceneId:scene?'qy-studio-scene-'+id:null};
}
export function refreshWorkspaceSnippet(source,parse,newId){
 const cards=workspaceBlocks(source,parse);
 const native=cards.filter(card=>card.movable&&(ROOT_SCENE.test(source.slice(card.start,card.bodyEnd))||ROOT_WIDTH.test(source.slice(card.bodyEnd,card.end))));
 let value=source;for(const card of native.reverse()){
  const {raw}=cloneRaw(card,source,parse,newId());
  value=value.slice(0,card.start)+raw+value.slice(card.end);
 }
 return value;
}
function lineStarts(source){
 const out=[0];for(let i=0;i<source.length;i++)if(source[i]==='\n')out.push(i+1);
 return out;
}
const retainMarkerError=()=>Error('该操作会移除或无法可靠定位现有书签或批注，请先调整标记');
function mapMarkedLines(source,next,cards,parsed,origins,markedLines,start,end){
 const lineMap=new Map();
 if(!markedLines.length)return lineMap;
 const starts=lineStarts(source),after=new Map(lineStarts(next).map((offset,i)=>[offset,i+1]));
 const positions=new Map(origins.flatMap((card,i)=>card?[[card,parsed[i]]]:[]));
 const delta=next.length-source.length;
 let cursor=0;
 for(const oldLine of [...new Set(markedLines)].sort((a,b)=>a-b)){
  const offset=starts[oldLine-1];let destination;
  if(offset===undefined)throw retainMarkerError();
  if(offset<start)destination=offset;
  else if(offset>=end)destination=offset+delta;
  else{
   while(cards[cursor]&&offset>=cards[cursor].end)cursor++;
   const original=cards[cursor],retained=positions.get(original);
   if(!original||!retained||offset<original.start||offset>=original.end||source[offset]==='\n')throw retainMarkerError();
   // A style-only change preserves the actual Markdown body. Hidden metadata
   // inside the edited region has no published marker identity after restyling.
   const relative=offset-original.start;
   if(original.raw!==retained.raw&&offset>=original.bodyEnd)throw retainMarkerError();
   const before=source.slice(offset,starts[oldLine]===undefined?source.length:starts[oldLine]-1);
   destination=retained.start+relative;
   if(!next.startsWith(before,destination))throw retainMarkerError();
  }
  const newLine=after.get(destination);
  if(newLine===undefined)throw retainMarkerError();
  // A move of identical text can shift markers without any Monaco text
  // change. Fail closed rather than recording an operation that won't undo.
  if(source===next&&oldLine!==newLine)throw Error('相同内容块互换后无法安全撤销书签或批注的位置，已取消操作');
  lineMap.set(oldLine,newLine);
 }
 return lineMap;
}
export function planWorkspaceBlockChange(source,parse,op,markedLines=[]){
 const cards=workspaceBlocks(source,parse),index=cards.findIndex(c=>c.line===op.line),card=cards[index];
 if(!card?.movable)throw Error('这块含有受保护的 Markdown 结构，未修改原文');
 const unchanged=()=>({source,lineMap:new Map(markedLines.map(line=>[line,line]))});
 let next,copiedScene,expected=[...cards],origins=[...cards],start=card.start,end=card.end;
 if(op.type==='delete'){
  next=source.slice(0,card.start)+source.slice(card.end);
  expected.splice(index,1);origins.splice(index,1);
 }else if(op.type==='duplicate'){
  const copy=cloneRaw(card,source,parse,op.id);
  copiedScene=copy.sceneId;expected.splice(index+1,0,{...card,raw:copy.raw});origins.splice(index+1,0,null);
  const after=source.slice(card.end);
  const tail=!after?'':after.startsWith('\n\n')?'':after.startsWith('\n')?'\n':'\n\n';
  next=source.slice(0,card.end)+'\n\n'+copy.raw+tail+after;
  start=end=card.end;
 }else if(op.type==='move'){
  const hit=cards.findIndex(c=>c.line===op.target);
  if(hit===index)return op.position===undefined?unchanged():planWorkspaceBlockChange(source,parse,{type:'style',line:card.line,width:card.width,align:'x'+op.position,id:op.id},markedLines);
  if(hit<0||!cards[hit].movable)throw Error('请选择正文中的有效位置');
  const to=hit+(op.before?0:1)-(hit>index?1:0);
  if(to===index)return op.position===undefined?unchanged():planWorkspaceBlockChange(source,parse,{type:'style',line:card.line,width:card.width,align:'x'+op.position,id:op.id},markedLines);
  const lo=Math.min(index,to),hi=Math.max(index,to);
  if(cards.slice(lo,hi+1).some(c=>!c.movable))throw Error('不能跨过受保护的文档结构');
  expected.splice(index,1);expected.splice(to,0,op.position===undefined?card:{...card,raw:styled(source,card,card.width,'x'+op.position,op.id)});
  origins.splice(index,1);origins.splice(to,0,card);
  start=cards[lo].start;end=cards[hi].end;
  next=source.slice(0,start)+expected.slice(lo,hi+1).map((c,i)=>c.raw+(lo+i<hi?source.slice(cards[lo+i].end,cards[lo+i+1].start):'')).join('')+source.slice(end);
 }else if(op.type==='style'){
  const raw=styled(source,card,op.width,op.align,op.id);
  expected[index]={...card,raw};
  next=source.slice(0,card.start)+raw+source.slice(card.end);
  if(next===source)return unchanged();
 }else throw Error('未知块操作');
 const parsed=workspaceBlocks(next,parse);
 if(parsed.length!==expected.length||parsed.some((value,pos)=>signature(value)!==signature(expected[pos])))throw Error('操作可能改变相邻内容或引用，已取消');
 if(op.type==='duplicate'){
  if(copiedScene)verifySceneWrite(source,next,parse,copiedScene);
  if(parse(next).filter(token=>token.type==='fence'&&mediaFence.has(token.info?.trim())).length>32)throw Error('每篇文档最多 32 个富图表');
 }
 return {source:next,lineMap:mapMarkedLines(source,next,cards,parsed,origins,markedLines,start,end)};
}
export function changeWorkspaceBlock(source,parse,op){
 return planWorkspaceBlockChange(source,parse,op).source;
}
