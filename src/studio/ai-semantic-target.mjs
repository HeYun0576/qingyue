import {sceneCandidates,sceneBindings} from './scenes.mjs';
import {describeAiWhiteboard} from './ai-whiteboard.mjs';
import {describeAiMindMap} from './ai-mindmap.mjs';

const clean=s=>String(s??'').normalize('NFKC').trim().toLowerCase();
const includes=(s,part)=>clean(s).includes(clean(part));
const types=new Map([['flowchart','flow'],['graph','flow'],['sequencediagram','sequence'],['statediagram','state'],['statediagram-v2','state'],['gantt','gantt'],['erdiagram','erDiagram'],['classdiagram','classDiagram'],['classdiagram-v2','classDiagram'],['timeline','timeline'],['mindmap','mindmapDiagram']]);
const dataFamilies=new Set(['echarts','graph','dashboard','qingyue-ui']);
const prose=new Set(['heading_open','paragraph_open','bullet_list_open','ordered_list_open','blockquote_open','table_open']);
const kindNames={component:['组件','图表'],svg:['SVG','矢量图','示意图','架构图','对比图'],graph:['拓扑图','关系图','网络图'],dashboard:['概览面板','仪表盘','面板'],gauge:['仪表图','仪表盘'],state:['状态图','状态机'],flow:['流程图'],bar:['柱状图','柱形图'],pie:['饼图'],heatmap:['热力图','热力格'],sequence:['时序图'],mindmap:['导图','思维导图'],'qingyue-ui':['计算器','滑块','计算结果']};
const classEnding=/(?:计算器|估算器|仪表盘|状态机|面板|分组|分支|组件|图表|图)$/u;
const seg=new Intl.Segmenter('zh',{granularity:'word'});
const words=s=>[...new Set(Array.from(seg.segment(clean(s)),x=>x.isWordLike&&x.segment).filter(x=>x&&x.length>=2))];
const generic=new Set('当前 选中 修改 调整 更新 更正 名称 标题 数据 文字 节点 分组 分支 图表 图中 关系 架构 任务 系统 数据值 当前值 目前 状态 计算 滑块 现在 数值 之前 矩形 继续 其他 保留 中的'.split(' '));
const useful=s=>words(s).filter(w=>!generic.has(w)&&!/^\d+$/u.test(w));
const idWords=s=>words(s).filter(w=>!generic.has(w));
const exactName=(prompt,value)=>{
 if(!prompt)return true;
 const escaped=value.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
 return new RegExp('(?:[“「『"‘\']'+escaped+'[”」』"’\']|(?:名为|叫作|叫做|标题(?:为|是)|名称(?:为|是)|名叫|named\\s+|titled\\s+)\\s*'+escaped+')','iu').test(prompt);
};
const fuse=s=>clean(s).replace(/[ \t\u2010-\u2015\u2212-]+/gu,'');
const has=(s,q)=>includes(s,q)||fuse(q).length>=2&&fuse(s).includes(fuse(q));
// Recover missing model locators from existing document names, not from a
// catalog of user sentences. Only positive clauses may identify the target.
function positiveEvidence(prompt){
 return prompt.split(/[，,；;。！？!?\n]|(?:但是|不过|然而)|\s+(?:but|however)\s+/iu)
  .filter(s=>!/(?:别动|别改|不要|不动|不改|不变|不用动|不必动|不能动|保留|保持|维持|照旧|原样|原状|勿动|无需|don't|do not|leave .+ alone|unchanged)/iu.test(s))
  .map(s=>s.split(/(?:改名为|更名为|调整为|更正为|改成|改为|写成|重命名为|rename.{0,50}?\bto\b)/iu,1)[0]).join('\n');
}
function namedFields(c){
 if(!c.kinds.has('data'))return [];
 let opt;try{opt=JSON.parse(c.text);}catch{return [];}
 const names=new Set();
 const walk=(v,key,depth)=>{
  if(depth>24||names.size>1024)return;
  if(typeof v==='string'){
   const n=v.trim();
   if(n.length>=2&&n.length<=100&&['name','label','data','text','title'].includes(key)&&!/^[-+#\d.\s]+$/u.test(n))names.add(n);
  }else if(Array.isArray(v)){for(const item of v)walk(item,key,depth+1);}
  else if(v&&typeof v==='object'){for(const [k,item] of Object.entries(v))walk(item,k,depth+1);}
 };
 walk(opt,'',0);return [...names];
}
function localSectionAndField(found,all,prompt,kind){
 const positive=positiveEvidence(prompt);
 const sections=[...new Set(all.filter(c=>c.kinds.has('heading')).map(c=>c.label))].filter(s=>s.length>=2&&includes(positive,s));
 if(!sections.length)return null;
 // Two sibling region names in affirmative clauses are not one target. A
 // parent and child heading can still match the same element by intersection.
 const scoped=found.filter(c=>sections.every(s=>c.anchor.split('\n').includes(s)));
 const fieldHits=scoped.filter(c=>namedFields(c).some(name=>!sections.some(s=>includes(s,name))&&includes(positive,name)));
 if(fieldHits.length)return fieldHits;
 // A known paragraph/code/chart family plus a uniquely named actual section
 // are independent constraints. An unknown model kind needs a real field.
 return kind!=='unknown'?scoped:[];
}
function seriesFamilies(src){
 try{
  const opt=JSON.parse(src),items=Array.isArray(opt.series)?opt.series:[opt.series];
  return items.flatMap(s=>typeof s?.type==='string'?[s.type,...(s.type==='line'&&s.areaStyle?['area']:[]),...(s.type==='pie'&&Array.isArray(s.radius)&&parseFloat(s.radius[0])>0?['donut']:[])]:[]);
 }catch{return [];}
}
// Index only on this machine; IDs, quotes, and the inventory are never sent in
// the intent phase. Nested/unsupported matching fences count towards ambiguity.
export function resolveStudioSemanticTarget(source,parse,target,pinned,prompt=''){
 const no=message=>({message}),kind=target.kind;
 const hints=(target.hints??[]).filter(h=>typeof h==='string'&&h.trim()&&(!prompt||includes(prompt,h)));
 if(kind==='document')return no('这条指令没有指定单个要改的元素。请选择标题、正文、表格或图表，再告诉我要怎么改。');
 if(kind==='selected'&&!pinned)return no('请在文档中点选要修改的元素，再发送指令。');
 const unaddressed=!target.quote&&!target.anchor&&target.line===undefined&&target.ordinal===undefined;
 const emptyUnknown=kind==='unknown'&&unaddressed&&!hints.length;
 if(source.length>512*1024)return no('文档较大，暂不能安全地自动定位元素。可在较小的副本中修改。');
 const tokens=parse(source),rows=source.split('\n'),scenes=new Map(sceneCandidates(source,tokens).map(s=>[s.startLine,s])),headings=[],candidates=[];
 let bindings;
 for(let i=0;i<tokens.length;i++){
  const t=tokens[i];if(!t.map||(t.level!==0&&t.type!=='fence')||!prose.has(t.type)&&t.type!=='fence')continue;
  const [a,b]=t.map,line=a+1,scene=scenes.get(line),kinds=new Set();let text=rows.slice(a,b).join('\n'),label=text,anchor='';
  if(scene){
   kinds.add('component');kinds.add(scene.kind);text=scene.snapshot;label=text;
   if(target.quote||target.anchor||hints.length){
    bindings??=new Map(sceneBindings(source,tokens).map(x=>[x.startLine,x]));
    const bound=bindings.get(line);
    if(bound)try{
     const c=scene.kind==='whiteboard'?describeAiWhiteboard(bound.source):describeAiMindMap(bound.source);
     label=(c?.objects??[]).flatMap(o=>[o.label,...o.fields.map(f=>f.value)]).join('\n');
    }catch{/* Invalid scene: it remains a candidate but cannot be edited. */}
   }
  }else if(t.type==='fence'){
   const lang=clean(t.info).split(/\s+/)[0];text=t.content;
   if(lang==='mermaid'){
    const hdr=text.replace(/^\s*---\s*\n[\s\S]*?\n---\s*\n/u,'').split('\n').map(s=>s.trim()).find(s=>s&&!s.startsWith('%%'))??'';
    kinds.add('component');kinds.add('mermaid');const sub=types.get(clean(hdr.split(/[\s;]/)[0]));if(sub)kinds.add(sub);
    if(sub==='mindmapDiagram')kinds.add('mindmap');
   }else if(lang==='svg'){kinds.add('svg');kinds.add('component');}
   else if(dataFamilies.has(lang)){
    kinds.add('component');kinds.add('data');kinds.add(lang);
    if(lang==='echarts')for(const series of seriesFamilies(text))kinds.add(series);
   }else kinds.add('code');
   label=text;
  }else if(t.type==='heading_open'){
   const depth=Number(t.tag.slice(1)),value=tokens[i+1]?.content??text;
   while(headings.length&&headings.at(-1).depth>=depth)headings.pop();
   headings.push({depth,value});kinds.add('heading');kinds.add('text');if(depth===1)kinds.add('title');label=value;
  }else if(t.type==='table_open')kinds.add('table');
  else{kinds.add('text');if(t.type==='paragraph_open')kinds.add('paragraph');}
  anchor=headings.map(h=>h.value).join('\n');
  candidates.push({line,end:b,nested:t.level!==0,scene,kinds,label,text,anchor});
 }
 const containsPin=c=>pinned&&c.line<=pinned&&pinned<=c.end;
 const visible=(c,q)=>has(c.label,q)||has(c.text,q);
 const anchors=(c,q)=>has(c.anchor,q)||visible(c,q);
 const isRich=c=>c.kinds.has('component');
 const richDescription=target.anchor&&classEnding.test(target.anchor)&&!exactName(prompt,target.anchor);
 // The model can describe an element using its child fields ("network fault",
 // weekday + time slot), not an exact serialized substring. A quoted name
 // or a real section/title anywhere in this document remains a hard boundary.
 const strictAnchor=!!target.anchor&&(!richDescription||candidates.some(c=>anchors(c,target.anchor)));
 const sectionStem=target.anchor&&!exactName(prompt,target.anchor)?target.anchor.replace(/(?:这一|这个|的)?(?:小节|章节|部分|一节|一章|节|章|\s+section|\s+chapter)$/iu,'').trim():'';
 const sectionAlias=sectionStem&&sectionStem!==target.anchor&&!candidates.some(c=>c.kinds.has('heading')&&clean(c.label)===clean(target.anchor))&&candidates.some(c=>c.kinds.has('heading')&&clean(c.label)===clean(sectionStem))?sectionStem:undefined;
 const quoteParts=idWords(target.quote??'');
 const strictQuote=!!target.quote&&(exactName(prompt,target.quote)||candidates.some(c=>visible(c,target.quote))||quoteParts.length<2);
 const quoteMatches=c=>!target.quote||visible(c,target.quote)||!strictQuote&&isRich(c)&&quoteParts.every(q=>visible(c,q));
 const stem=richDescription?target.anchor.replace(classEnding,'').trim():'';
 const leftText=prompt.split(/(?:改成|改为|更名为|换成|更正为|调整为|写成|换个名字|重命名为)/u,1)[0]??'';
 const independent=useful(leftText).filter(w=>!target.anchor||!includes(target.anchor,w));
 const richEvidence=c=>isRich(c)&&(!!stem&&stem.length>=2&&visible(c,stem)||!!target.quote&&quoteMatches(c)||hints.some(h=>visible(c,h))||independent.filter(w=>visible(c,w)).length>=2);
 const typed=c=>kind==='selected'?containsPin(c):kind==='unknown'?(!richDescription||isRich(c)):c.kinds.has(kind);
 const peers=(kindNames[kind]??[]).filter(alias=>includes(prompt,alias));
 const conceptualPeer=c=>isRich(c)&&!['selected','unknown','component','document'].includes(kind)&&(
  [...c.kinds].some(k=>peers.some(alias=>(kindNames[k]??[]).includes(alias)))||
  peers.some(alias=>visible(c,alias))&&(!!richDescription||hints.some(h=>visible(c,h)))
 );
 const within=c=>target.line===undefined||c.line<=target.line&&target.line<=c.end;
 const anchorMatches=c=>!target.anchor||anchors(c,target.anchor)||sectionAlias&&c.anchor.split('\n').some(s=>clean(s)===clean(sectionAlias))||!strictAnchor&&richEvidence(c);
 let found=candidates.filter(c=>within(c)&&(typed(c)||conceptualPeer(c))&&anchorMatches(c));
 if(target.ordinal!==undefined)found=found[target.ordinal-1]?[found[target.ordinal-1]]:[];
 found=found.filter(quoteMatches);
 // Hints are whole user-provided fields/old node labels, not prerequisites for
 // opening the uniquely named kind. Among several candidates use their
 // intersection; contradictory matches never choose a winner by raw score.
 const matchedHints=hints.map(h=>found.filter(c=>visible(c,h)||has(c.anchor,h))).filter(list=>list.length);
 if(matchedHints.length)found=found.filter(c=>matchedHints.every(list=>list.includes(c)));
 if(!target.anchor&&target.line===undefined&&target.ordinal===undefined&&prompt&&(emptyUnknown||found.length>1)){
  const joined=localSectionAndField(found,candidates,prompt,kind);
  if(joined?.length)found=joined;
  else if(emptyUnknown||kind==='unknown'&&hints.length&&!matchedHints.length)found=[];
 }else if(emptyUnknown||kind==='unknown'&&unaddressed&&hints.length&&!matchedHints.length)found=[];
 const explicit=found.filter(containsPin);
 if(found.length>1&&explicit.length===1)found=explicit;
 if(found.length>1)return no('有 '+found.length+' 个元素符合描述（第 '+found.slice(0,8).map(c=>c.line).join('、')+(found.length>8?' 等':'')+' 行）。请点选一个，或补充它的标题或行号。未发送这些元素的内容。');
 if(!found.length)return no('没有找到同时符合类型、位置和原文字词的元素。请核对名称或点选目标；其他内容未发送、未修改。');
 if(found[0].nested)return no('目标嵌在列表或引用中，不能安全地独立修改。未发送或改动其他元素。');
 if(found[0].scene){
  bindings??=new Map(sceneBindings(source,tokens).map(x=>[x.startLine,x]));
  if(!bindings.has(found[0].line))return no('该原生场景的快照和可编辑对象未能对应。未修改预览或其他元素。');
 }
 return {line:found[0].line};
}

export function semanticModifyOps(block){
 if(block?.component)return block.chartType?['editComponent','changeChartType']:['editComponent'];
 if(block?.diagram)return ['editSvg'];
 if(block?.kind==='display_code'&&block.editable)return ['replaceCode'];
 if(block?.editable)return ['replace'];
 return block?.chartType?['changeChartType']:[];
}

const appendTypes=new Set(['append','insertCode','insertChartFromPrompt','insertFlowchart','insertTimeline','insertExample','insertTemplate','insertScene','insertLocalImage']);
const insertTypes=new Set([...appendTypes,'insertBefore','insertAfter','insertChart','insertExample','insertTemplate','insertScene','insertLocalImage']);
export function guardStudioSemanticReply(reply,action,block,appendOnly,parse){
 const reject=()=>{throw Error('返回的操作超出本轮已定位的元素或授权动作，未写入正文。');};
 if(typeof reply==='string'){if(reply.length>52000)reject();try{reply=JSON.parse(reply);}catch{reject();}}
 if(!reply||typeof reply!=='object')reject();
 if(reply.kind==='clarify'||reply.kind==='answer')return reply;
 if(reply.kind!=='edit'||!Array.isArray(reply.operations)||!reply.operations.length)reject();
 if(action==='create'){
  if(reply.operations.some(op=>!op||(appendOnly?!appendTypes.has(op.type)||op.target!==undefined||op.side==='before':!insertTypes.has(op.type)||!block||op.target!==block.id||op.type==='append')))reject();
  return reply;
 }
 const [op]=reply.operations;
 if(!block||reply.operations.length!==1||op?.target!==block.id||!semanticModifyOps(block).includes(op.type))reject();
 if(op.type==='replace'){
  if(typeof op.text!=='string'||!op.text.trim()||op.text.length>12000)reject();
  let text=op.text;
  if(block.kind==='heading_open'){
   // When the provider returns a plain new title, preserve the exact heading
   // delimiter (ATX or setext). Never convert a heading into body text.
   const before=parse(block.text).find(t=>t.type==='heading_open');
   const after=parse(text),head=after.find(t=>t.type==='heading_open');
   const plain=after.length===3&&after[0].type==='paragraph_open'&&!text.trim().includes('\n');
   if(!head&&plain&&before){
    const atx=/^( {0,3}#{1,6}[ \t]+)(.*?)([ \t]+#+[ \t]*)?$/u.exec(block.text);
    const setext=/\n( {0,3}(?:=+|-+)[ \t]*)$/u.exec(block.text);
    if(atx)text=atx[1]+text.trim()+(atx[3]??'');
    else if(setext)text=text.trim()+setext[0];else reject();
   }
   const checked=parse(text);
   if(!before||checked.length!==3||checked[0].type!=='heading_open'||checked[0].tag!==before.tag)reject();
  }
  const top=parse(text).filter(t=>t.level===0&&(t.nesting===1||t.type==='fence'||t.type==='hr'||t.type==='code_block'));
  if(top.length!==1||top[0].type!==block.kind)reject();
  if(text!==op.text)return {...reply,operations:[{...op,text}]};
 }
 return reply;
}
