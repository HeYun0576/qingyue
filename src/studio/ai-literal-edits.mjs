import {workspaceBlocks} from './workspace-blocks.mjs';

const clarify=message=>({kind:'clarify',message});
const cleanLead=/^(?:(?:你|您|请|再|也|帮我|帮忙|给我|麻烦|替我|直接|接着|继续|顺便)\s*)*/u;
const quoted=String.raw`(?:“[^”\r\n]+”|‘[^’\r\n]+’|「[^」\r\n]+」|『[^』\r\n]+』|"[^"\r\n]+"|'[^'\r\n]+'|\x60[^\x60\r\n]+\x60)`;
const textCommand=new RegExp('^(?:把|将)?\\s*(?:(?:第?\\s*([0-9０-９]{1,6})\\s*行\\s*(?:里面|内|中|里|上)?\\s*(?:的)?|(?:选中(?:的)?|所选|当前选区|这段(?:文字)?|此处|这里)(?:中|里)?(?:的)?)\\s*)?(?:标题(?:中|里)?的?\\s*)?('+quoted+')\\s*(?:替换为|替换成|改成|改为|换为|换成|更名为|重命名为)\\s*('+quoted+')[。.!！]?\\s*$','u');
const flowCommand=/^(?:把|将)?\s*(?:(?:当前|之前|刚才|上面|选中)(?:的)?|这(?:一)?(?:个|张)?|那(?:一)?(?:个|张)?|该|此)?\s*流程图(?:中|里)?(?:的)?(?:所有|各个|各)?(?:节点(?:的)?(?:标题|文字|名称|标签)?)?\s*(?:(?:依次|按顺序|分别|逐个)\s*)?(?:修改为|更新为|调整为|替换为|改成|改为|换成|换为|重命名为)\s*(?:(?:依次|按顺序|分别)\s*)?[:：]?\s*(.+)$/su;
// Ambiguous separators go to the semantic route; length is already bounded by the entire instruction.
const safeLabel=/^[\p{L}\p{M}\p{N}\p{Zs}，。！？、·（）《》“”‘’「」『』：…—–_+.@%/-]+$/u;
const extraInstruction=/^(?:同时|然后|顺便|另外|此外|并且|并将|并把|注意|请勿|不要|不用|请把|请将|保持原|保留原|(?:删掉|删除|移除|去掉)(?:其他|其它|多余|原有|其余|节点|连线))/u;
const unquote=s=>s.slice(1,-1);
const validSelection=r=>r&&Number.isInteger(r.start)&&Number.isInteger(r.end)&&r.start>=0&&r.end>r.start;
// Only a local, freshly planned literal substitution gets narrow source offsets.
// The provider never receives or supplies this binding.
const bindings=new WeakMap();
export function studioLiteralBinding(reply,state){const binding=bindings.get(reply);return binding?.state===state?binding:undefined;}
export function studioLiteralRequest(prompt){
 if(typeof prompt!=='string'||prompt.length>4000)return undefined;
 const command=prompt.trim().replace(cleanLead,'');
 const t=textCommand.exec(command);
 if(t){
  const oldText=unquote(t[2]),newText=unquote(t[3]),line=t[1]&&Number(t[1].normalize('NFKC'));
  if(line===0||oldText.length>240||newText.length>240||/[\x00-\x1f\x7f]/u.test(oldText+newText))return clarify('请提供有效行号和不超过 240 字的单行新旧文字。');
  return {kind:'text',oldText,newText,...(line?{line}:{})};
 }
 const f=flowCommand.exec(command);
 if(!f||/[?？]\s*$/u.test(command))return undefined;
 const list=f[1].trim().replace(/[。.!！]$/u,'');
 if(!/(?:、|[，,;；\n]|→|(?:--?>))/u.test(list))return undefined;
 const labels=list.split(/\s*(?:、|[，,;；\n]|→|(?:--?>))\s*/u).map(x=>new RegExp('^'+quoted+'$','u').test(x)?unquote(x):x);
 if(labels.length<2||labels.length>8||labels.some(x=>!safeLabel.test(x)||x.includes('%%')||extraInstruction.test(x)))return clarify('请列出 2–8 个简短的节点名称，用「、」分隔，不要夹带其他指令。');
 return {kind:'flow',labels};
}
const topology=tokens=>JSON.stringify(tokens.map(t=>[t.type,t.tag,t.nesting,t.markup,t.attrs,t.hidden,t.children&&topology(t.children)]));
function chainPlan(request,state){
 const flows=state.provider.blocks.filter(b=>b.component?.kind==='flow');
 if(state.provider.scope!=='current'||flows.length!==1)return clarify('请先点选一张具体的流程图，再发送这组新名称。');
 const block=flows[0],objects=block.component.objects;
 const field=(o,k)=>o.fields.find(f=>f.key===k)?.value;
 const nodes=new Map(objects.filter(o=>o.id.startsWith('n-')).map(o=>[o.id.slice(2),o]));
 const edges=objects.filter(o=>/^e[1-9]\d*$/u.test(o.id)),next=new Map(),previous=new Set();
 const ambiguous=()=>clarify('这张图不是一条有明确先后顺序的链。请按“旧节点名 → 新节点名”分别指定，未改动图表。');
 if(nodes.size!==request.labels.length)return clarify('图中有 '+nodes.size+' 个节点，你给了 '+request.labels.length+' 个名称。请逐一对应，或明确要增加/删除哪个节点。');
 if(edges.length!==nodes.size-1)return ambiguous();
 for(const edge of edges){
  const a=field(edge,'from'),b=field(edge,'to');
  if(!nodes.has(a)||!nodes.has(b)||a===b||next.has(a)||previous.has(b)||field(edge,'style')==='---')return ambiguous();
  next.set(a,b);previous.add(b);
 }
 const heads=[...nodes.keys()].filter(k=>!previous.has(k));
 if(heads.length!==1)return ambiguous();
 const ordered=[],seen=new Set();
 for(let k=heads[0];k!==undefined;k=next.get(k)){if(seen.has(k))return ambiguous();seen.add(k);ordered.push(nodes.get(k));}
 if(ordered.length!==nodes.size)return ambiguous();
 const commands=ordered.flatMap((o,i)=>field(o,'label')===request.labels[i]?[]:[{type:'set',id:o.id,field:'label',value:request.labels[i]}]);
 if(!commands.length)return {kind:'answer',message:'流程图的节点名称已经一致，没有修改。'};
 return {kind:'edit',summary:'按实际连线顺序更新 '+commands.length+' 个节点名称，保留原有流程和连线。',operations:[{type:'editComponent',target:block.id,commands}]};
}
export function planStudioLiteralEdit(request,source,parse,state,selection){
 if(request?.kind==='clarify')return request;
 if(request?.kind==='flow')return Array.isArray(request.labels)&&request.labels.length>=2&&request.labels.length<=8&&request.labels.every(s=>typeof s==='string'&&safeLabel.test(s)&&!s.includes('%%'))?chainPlan(request,state):clarify('请提供 2–8 个安全的单行节点名称。');
 if(request?.kind!=='text')return clarify('请明确给出要替换的旧文字和新文字。');
 if([request.oldText,request.newText].some(s=>typeof s!=='string'||!s.length||s.length>240||/[\x00-\x1f\x7f]/u.test(s))||
  request.line!==undefined&&(!Number.isSafeInteger(request.line)||request.line<1))return clarify('行号或单行文字无效，原文未改。');
 if(selection!==undefined&&(!validSelection(selection)||selection.end>source.length))return clarify('文字选区已经失效，请重新选中。');
 if(!request.line&&!selection&&state.provider.scope!=='current')return clarify('请指定行号，或先选中要修改的正文块。');
 let start=selection?.start??0,end=selection?.end??source.length;
 if(request.line){
  const lines=source.split('\n');
  if(request.line<1||request.line>lines.length)return clarify('找不到第 '+request.line+' 行，正文未改。');
  const lineStart=lines.slice(0,request.line-1).reduce((n,s)=>n+s.length+1,0);
  start=Math.max(start,lineStart);end=Math.min(end,lineStart+lines[request.line-1].length);
 }
 const cards=workspaceBlocks(source,parse),hits=[];
 for(const b of state.provider.blocks){
  if(!b.editable||['display_code','line_range'].includes(b.kind))continue;
  const card=cards.find(c=>c.line===b.line&&c.kind===b.kind&&c.raw===b.text);
  if(!card)continue;
  const left=Math.max(start,card.start),right=Math.min(end,card.end);
  if(left>=right)continue;
  for(let i=source.indexOf(request.oldText,left);i>=left&&i+request.oldText.length<=right;i=source.indexOf(request.oldText,i+1)){
   hits.push({i,b,card});if(hits.length>1)return clarify('范围内出现多处完全相同的旧文字，请缩小选区或指定行号。');
  }
 }
 if(!hits.length)return clarify('指定位置没有唯一匹配的可编辑旧文字「'+request.oldText+'」。请检查行号、选区和原字。');
 if(request.oldText===request.newText)return {kind:'answer',message:'新旧文字相同，没有修改。'};
 const {i,b,card}=hits[0],local=i-card.start;
 const text=card.raw.slice(0,local)+request.newText+card.raw.slice(local+request.oldText.length);
 if(topology(parse(card.raw))!==topology(parse(text)))return clarify('此替换会改变 Markdown 标题、格式或结构，不作为纯文字替换。');
 const reply={kind:'edit',summary:'已将「'+request.oldText+'」改为「'+request.newText+'」，保留原有格式。',operations:[{type:'replace',target:b.id,text}]};
 bindings.set(reply,Object.freeze({state,target:b.id,cardStart:card.start,cardEnd:card.end,start:i,end:i+request.oldText.length,oldText:request.oldText,newText:request.newText}));
 return reply;
}
