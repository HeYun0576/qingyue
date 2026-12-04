// The Markdown body is authoritative. This module only projects/reconciles
// positional references and validates deliberate canvas content transactions.
import {workspaceBlocks} from './workspace-blocks.mjs';
import {newCanvasPage,validatePageCanvas,validatePageCanvasChart,PAGE_CANVAS_LIMITS} from './page-canvas-model.mjs';

const chartKinds=new Set(['echarts','graph','dashboard','qingyue-ui','mermaid','svg']);
const defaultFill='#dce7ff',clear='transparent';
const fail=(condition,message)=>{if(!condition)throw Error(message);};
const normalize=s=>s.replace(/\r\n?/g,'\n');
const lineEnding=s=>s.match(/\r\n|\n|\r/)?.[0]||'\n';
const plainOval=/^#[\da-f]{3}(?:[\da-f]{3}(?:[\da-f]{2})?)?$|^(?:transparent|none)$/i;
const key=s=>{let a=2166136261,b=0x9e3779b1;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^c,2246822519);}return (a>>>0).toString(16).padStart(8,'0')+(b>>>0).toString(16).padStart(8,'0');};
const fingerprint=c=>key(c.kind+'\u0000'+c.info+'\u0000'+c.raw);
const detail=(c,index)=>({index,line:c.line,hash:fingerprint(c)});
const sameRef=(a,b)=>a&&b&&a.index===b.index&&a.line===b.line&&a.hash===b.hash;
const eligible=c=>c.kind!=='protected';
const chartSourceOf=(card,source)=>normalize(source).slice(card.start,card.bodyEnd).split('\n').slice(1,-1).join('\n');
function shapeSource(kind,fill){
 fail(['rect','ellipse'].includes(kind)&&typeof fill==='string'&&plainOval.test(fill),'画布形状或填充颜色无效');
 const tag=kind==='rect'?'<rect x="1" y="1" width="98" height="58" rx="3" fill="'+fill+'"/>':'<ellipse cx="50" cy="30" rx="49" ry="29" fill="'+fill+'"/>';
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60" data-qy-page-shape="'+kind+'">'+tag+'</svg>';
}
function recognizeShape(svg){
 const kind=/data-qy-page-shape="(rect|ellipse)"/.exec(svg)?.[1],fill=/\bfill="([^"]*)"/.exec(svg)?.[1];
 return kind&&fill&&plainOval.test(fill)&&svg===shapeSource(kind,fill)?{kind,fill}:null;
}
function inlineText(tokens){
 const text=tokens.find(t=>t.type==='inline');
 if(!text||!Array.isArray(text.children)||text.children.some(t=>t.type!=='text'&&t.type!=='softbreak'))return null;
 return text.children.map(t=>t.type==='softbreak'?'\n':t.content).join('');
}
function describe(card,source,parse){
 const raw=normalize(source).slice(card.start,card.bodyEnd);
 let chartInvalid=false;
 if(card.movable&&card.kind==='fence'&&chartKinds.has(card.info)){
  const chartSource=chartSourceOf(card,source),shape=card.info==='svg'?recognizeShape(chartSource):null;
  if(shape)return {...shape,text:''};
  try{return {kind:'chart',chartKind:card.info,chartSource:validatePageCanvasChart(card.info,chartSource),text:'',fill:clear};}
  catch{chartInvalid=true;} // Graphic exports remain in Markdown; never recreate unsupported content.
 }
 if(card.movable&&(card.kind==='paragraph_open'||card.kind==='heading_open')){
  const atx=card.kind==='heading_open'?/^( {0,3}#{1,6}[ \t]+)([^\n]+)$/.exec(raw):null;
  const direct=card.kind==='paragraph_open'||atx&&!/[ \t]#+[ \t]*$/.test(raw);
  const content=direct?inlineText(parse(raw)):null;
  if(content&&content.length<=PAGE_CANVAS_LIMITS.textChars)return {kind:'text',text:content,fill:clear,...atx?{markdownSource:raw}:{}};
 }
 return {kind:'markdown',text:card.label.slice(0,PAGE_CANVAS_LIMITS.textChars),fill:clear,markdownSource:raw,...!card.movable||chartInvalid||card.media?{locked:true}:{}};
}
function proof(card){return [card.kind,card.info,card.movable,card.kind==='protected'?card.raw.trim():card.raw];}
const equivalent=(a,b)=>JSON.stringify(proof(a))===JSON.stringify(proof(b));
const pageDoc=pages=>({version:1,shared:true,pages});

export function pageFlowLayout(hydrated){
 fail(hydrated?.shared===true&&hydrated.pages.every(p=>p.items.every(i=>i.ref)),'共享画布对象缺少正文引用');
 return validatePageCanvas(hydrated);
}
function pickCards(source,parse){
 const normalized=normalize(source);const cards=workspaceBlocks(normalized,parse);
 return {normalized,cards};
}
function byHash(cards){
 const matches=new Map();for(const [index,c] of cards.entries())if(eligible(c)){
  const hash=fingerprint(c),bucket=matches.get(hash)||[];bucket.push(index);matches.set(hash,bucket);
 }
 return matches;
}
// Unique fingerprint matches follow an unchanged block across insert/delete.
// Duplicates cannot steal one another's geometry if the original position
// has shifted; absent an unambiguous match, reproject rather than guess.
function matchLayout(layout,cards){
 const refs=layout.pages.flatMap(p=>p.items).filter(i=>i.ref),target=new Map(),used=new Set(),newHashes=byHash(cards);
 const oldHashes=new Map();for(const item of refs){const hash=item.ref.hash,group=oldHashes.get(hash)||[];group.push(item);oldHashes.set(hash,group);}
 const assign=(item,index)=>{if(used.has(index))return false;used.add(index);target.set(item.id,index);return true;};
 for(const item of refs){
  const matches=newHashes.get(item.ref.hash)||[];
  const oldGroup=oldHashes.get(item.ref.hash);
  if(matches.length===1&&oldGroup.length===1)assign(item,matches[0]);
  else if(matches.length===oldGroup.length&&oldGroup.every(other=>matches.includes(other.ref.index)&&cards[other.ref.index]?.line===other.ref.line))assign(item,item.ref.index);
 }
 const candidates=cards.map((c,i)=>eligible(c)?i:-1).filter(i=>i>=0);
 const samePositions=candidates.length===refs.length&&refs.every(item=>candidates.includes(item.ref.index));
 const anchored=[...target.entries()].every(([id,index])=>refs.find(i=>i.id===id)?.ref.index===index);
 if(samePositions&&anchored)for(const item of refs){
  if(!target.has(item.id)&&cards[item.ref.index]?.line===item.ref.line&&oldHashes.get(item.ref.hash).length===1&&!newHashes.has(item.ref.hash))assign(item,item.ref.index);
 }
 return target;
}
function pack(pages,item){
 const height=item.kind==='chart'?300:item.kind==='markdown'?140:58;
 let page=pages.at(-1);
 // Freshly flowed blocks start in reading order. An existing page has
 // explicit coordinates; append below it instead of filling arbitrary holes.
 const fit=p=>{
  const w=Math.min(item.kind==='text'?460:p.width-56,p.width-56),h=Math.min(height,p.height-56);
  const bottom=p.items.reduce((max,i)=>Math.max(max,i.y+i.height+16),28);
  return bottom+h<=p.height-28?{x:28,y:bottom,width:w,height:h}:null;
 };
 let a=page&&page.items.length<PAGE_CANVAS_LIMITS.itemsPerPage?fit(page):null;
 if(!a){fail(pages.length<PAGE_CANVAS_LIMITS.pages,'画布页数超过上限，请先整理或拆分文档');page=newCanvasPage('第 '+(pages.length+1)+' 页');pages.push(page);a=fit(page);}
 page.items.push({...item,id:globalThis.crypto.randomUUID(),...a});
}
export function projectPageFlow(source,parse,layout){
 const {normalized,cards}=pickCards(source,parse);
 fail(!layout||layout.shared===true,'旧版独立画布必须先确认合并，原始文档未修改');
 if(layout)layout=pageFlowLayout(layout);
 const placements=layout?matchLayout(layout,cards):new Map();
 const seen=new Set(),pages=(layout?.pages??[newCanvasPage('第 1 页')]).map(p=>({...p,items:p.items.flatMap(i=>{
  const index=placements.get(i.id);const card=cards[index];
  if(!card)return [];
  seen.add(index);
  const {text:_t,fill:_f,chartKind:_k,chartSource:_s,markdownSource:_m,locked:_l,...geometry}=i;
  return [{...geometry,...describe(card,normalized,parse),ref:detail(card,index)}];
 })}));
 for(const [index,card] of cards.entries())if(eligible(card)&&!seen.has(index))pack(pages,{...describe(card,normalized,parse),ref:detail(card,index)});
 return validatePageCanvas(pageDoc(pages),{hydrate:true});
}
function nativeFence(kind,body){
 body=normalize(body).trimEnd();
 const longest=Math.max(2,...Array.from(body.matchAll(/^ {0,3}(~{3,})/gm),m=>m[1].length));
 const fence='~'.repeat(longest+1);return fence+kind+'\n'+body+'\n'+fence;
}
function textRaw(value,heading=''){
 fail(typeof value==='string'&&value.trim()&&value.length<=PAGE_CANVAS_LIMITS.textChars,'请输入正文文字');
 const lines=normalize(value).split('\n');
 fail(lines.every(l=>l.trim())&&(!heading||lines.length===1),'正文对象不能包含空段；标题仅支持一行文字');
 // Markdown escapable ASCII punctuation, including headings, list bullets,
 // formulas, inline HTML, mentions and links. It remains readable Markdown.
 return heading+lines.map(l=>l.trim().replace(/[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g,c=>'\\'+c)).join('\n');
}
function nativeRaw(item,previous,oldCard){
 if(item.kind==='rect'||item.kind==='ellipse')return nativeFence('svg',shapeSource(item.kind,item.fill||defaultFill));
 if(item.kind==='chart')return nativeFence(item.chartKind,validatePageCanvasChart(item.chartKind,item.chartSource));
 if(item.kind==='text'){
  const heading=oldCard?.kind==='heading_open'?/^( {0,3}#{1,6}[ \t]+)/.exec(oldCard.raw)?.[1]:undefined;
  return textRaw(item.text,heading);
 }
 if(item.kind==='markdown'&&previous&&typeof item.markdownSource==='string')return normalize(item.markdownSource).trimEnd();
 throw Error('此内容块应在正文中创建或编辑');
}
function contentChanged(before,after){
 if(before.kind!==after.kind)return true;
 switch(before.kind){
  case 'text':return before.text!==after.text;
  case 'chart':return before.chartKind!==after.chartKind||before.chartSource!==after.chartSource;
  case 'markdown':return before.markdownSource!==after.markdownSource;
  default:return before.fill!==after.fill;
 }
}
function offsets(source){
 const infos=[[0,0]];let diff=0;
 for(const match of source.matchAll(/\r\n|\r|\n/g)){
  diff+=match[0].length-1;infos.push([match.index+match[0].length-diff,diff]);
 }
 return n=>{
  let lo=0,hi=infos.length-1;
  while(lo<hi){const m=Math.ceil((lo+hi)/2);if(infos[m][0]<=n)lo=m;else hi=m-1;}
  return n+infos[lo][1];
 };
}
const replaceCard=(cards,index,replacement)=>replacement?cards.slice(0,index).concat(replacement,cards.slice(index+1)):cards.slice(0,index).concat(cards.slice(index+1));
function getOne(raw,parse){
 const list=workspaceBlocks(raw,parse);
 fail(list.length===1&&list[0].movable&&list[0].raw===raw,'此修改会改变 Markdown 结构或插入受保护内容');
 return list[0];
}
// Adjacent CommonMark lists of the same marker are merged even with a
// blank line. A duplicate retains its list semantics with a different marker.
function separateList(previous,next,raw,parse){
 if(!previous||previous.kind!==next.kind||!['bullet_list_open','ordered_list_open'].includes(next.kind))return;
 const ordered=next.kind==='ordered_list_open';
 const marker=ordered?/^( {0,3})(\d{1,9})([.)])([ \t]+)/: /^( {0,3})([-*+])([ \t]+)/;
 const before=marker.exec(previous.raw),after=marker.exec(raw),symbol=ordered?3:2;
 if(!before||!after||before[symbol]!==after[symbol])return;
 const original=after[symbol],replacement=ordered?(original==='.'?')':'.'):(original==='-'?'*':'-');
 const nextRaw=raw.split('\n').map(line=>{
  const match=marker.exec(line);
  if(!match||match[1]!==after[1]||match[symbol]!==original)return line;
  const pos=match[1].length+(ordered?match[2].length:0);
  return line.slice(0,pos)+replacement+line.slice(pos+1);
 }).join('\n');
 const semantics=value=>parse(value).map(t=>[t.type,t.tag,t.nesting,t.attrs,t.content,t.info,t.hidden]);
 fail(JSON.stringify(semantics(raw))===JSON.stringify(semantics(nextRaw)),'该列表不能原样复制，请在正文中复制');
 return nextRaw;
}
function reconcile(source,parse,previous,edited){
 const {normalized,cards}=pickCards(source,parse),before=new Map(),after=new Map(),positions=new Map(),numberAt=offsets(source),eol=lineEnding(source),patches=[],appends=[];
 fail(previous.shared===true&&edited.shared===true,'缺少共享编辑来源');
 previous=validatePageCanvas(previous,{hydrate:true});edited=validatePageCanvas(edited,{hydrate:true});
 for(const item of previous.pages.flatMap(p=>p.items)){
  const ref=item.ref,card=ref&&cards[ref.index];
  fail(card&&eligible(card)&&sameRef(ref,detail(card,ref.index)),'正文已变化，请重新打开页面后再编辑');
  const actual=describe(card,normalized,parse);
  fail(actual.kind===item.kind&&!contentChanged(actual,item),'画布原文快照已变化，请重新打开页面');
  before.set(item.id,{item:{...item,...actual},card});
 }
 fail([...before.values()].length===cards.filter(eligible).length,'正文与画布引用数量不一致');
 for(const item of edited.pages.flatMap(p=>p.items)){
  const prior=before.get(item.id);
  fail(prior?sameRef(item.ref,prior.item.ref):item.ref===undefined,'画布对象引用已变化或冲突');
  after.set(item.id,item);
  if(!prior){
   const cloneOf=item.markdownSource&&[...before.values()].find(p=>p.item.kind===item.kind&&!p.item.locked&&p.item.markdownSource===item.markdownSource);
   const raw=nativeRaw(item,cloneOf?.item,cloneOf?.card);
   appends.push({id:item.id,raw,card:getOne(raw,parse)});
  }
 }
 let expected=[...cards];
 for(const [id,{item,card}] of [...before].sort((a,b)=>b[1].item.ref.index-a[1].item.ref.index)){
  const next=after.get(id),at=item.ref.index;
  if(next&&!contentChanged(item,next)){positions.set(id,at);continue;}
  fail(!item.locked&&card.movable,'此内容受保护，请在正文中处理');
  fail(!next||item.kind===next.kind,'不允许把原文内容强制转换为另一种块');
  const raw=next?nativeRaw(next,item,card):'',replacement=next?getOne(raw,parse):null;
  if(replacement){
   fail(replacement.kind===card.kind&&replacement.info===card.info,'此修改会改变正文的原有结构');
   fail(card.end===card.bodyEnd,'带有正文排版或场景引用的块应在正文中编辑');
   positions.set(id,at);
  }
  patches.push({start:numberAt(card.start),end:numberAt(card.end),text:raw.replaceAll('\n',eol),deleted:!replacement,index:at});
  expected=replaceCard(expected,at,replacement);
 }
 let updated=source;
 for(const p of patches)updated=updated.slice(0,p.start)+p.text+updated.slice(p.end);
 if(appends.length){
  const prefix=updated?(updated.endsWith(eol+eol)?'':updated.endsWith(eol)?eol:eol+eol):'';
  for(const entry of appends){
   const alternate=separateList(expected.at(-1),entry.card,entry.raw,parse);
   if(alternate){entry.raw=alternate;entry.card=getOne(alternate,parse);}
   expected.push(entry.card);
  }
  updated+=prefix+appends.map(x=>x.raw.replaceAll('\n',eol)).join(eol+eol);
 }
 const actual=pickCards(updated,parse).cards;
 fail(actual.length===expected.length&&actual.every((c,i)=>equivalent(c,expected[i])),'此操作会改变相邻 Markdown、围栏或引用边界，未写入');
 const deleted=patches.filter(p=>p.deleted).map(p=>p.index);
 for(const [id,old] of positions)positions.set(id,old-deleted.filter(i=>i<old).length);
 for(const [index,entry] of appends.entries())positions.set(entry.id,actual.length-appends.length+index);
 const pages=edited.pages.map(p=>({...p,items:p.items.map(item=>{
  const i=positions.get(item.id);
  fail(i!==undefined&&actual[i]&&eligible(actual[i]),'画布对象未绑定到正文');
  const {chartKind:_k,chartSource:_s,markdownSource:_m,locked:_l,...rest}=item;
  return {...rest,...describe(actual[i],updated,parse),ref:detail(actual[i],i)};
 })}));
 const canvas=validatePageCanvas(pageDoc(pages),{hydrate:true});
 return {source:updated,canvas,layout:pageFlowLayout(canvas)};
}
export function applyPageFlow(source,parse,previous,edited){return reconcile(source,parse,previous,edited);}
export function migrateLegacyPageFlow(source,parse,legacy){
 fail(legacy&&legacy.shared!==true,'旧版画布已合并或无效');
 legacy=validatePageCanvas(legacy);
 const current=projectPageFlow(source,parse);
 // Old page geometry/title is preserved. Canonical Markdown is not reordered;
 // original document cards stay independent from the appended legacy items.
 const occupied=source.trim()?current.pages:[],used=new Set(occupied.flatMap(p=>[p.id,...p.items.map(i=>i.id)]));
 const unique=id=>{while(used.has(id))id=globalThis.crypto.randomUUID();used.add(id);return id;};
 const pages=occupied.concat(legacy.pages.map(p=>({...p,id:unique(p.id),items:p.items.map(i=>({...i,id:unique(i.id)}))})));
 return reconcile(source,parse,current,pageDoc(pages));
}
