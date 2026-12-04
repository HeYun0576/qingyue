import MarkdownIt from 'markdown-it';
import {SaxesParser} from 'saxes';
import {calculatorSpec,chartOption,parseRichJson} from '../renderer/rich-spec.mjs';
import {validateMermaidSource} from '../renderer/diagram-guard.mjs';

export const PAGE_CANVAS_LIMITS=Object.freeze({pages:24,itemsPerPage:120,items:480,sourceBytes:2*1024*1024,chartBytes:64*1024,textChars:4096});
const PREFIX='[qy-studio-page-canvas-v1]: #qy-studio-page-canvas-v1-';
const MAX_WIRE=PAGE_CANVAS_LIMITS.sourceBytes+4096,encodeUtf8=new TextEncoder(),decodeUtf8=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
const markdown=new MarkdownIt({html:false});
const itemKinds=new Set(['text','rect','ellipse','chart','markdown']);
const chartKinds=new Set(['echarts','graph','dashboard','qingyue-ui','mermaid','svg']);
const blocked=new Set(['__proto__','constructor','prototype']);
const valid=(v,message)=>{if(!v)throw Error(message);};
const object=v=>v!==null&&typeof v==='object'&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const text=(value,max,label,single=false)=>{valid(typeof value==='string'&&value.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)&&(!single||!!value.trim()&&!/[\r\n]/.test(value)),label+'无效或过长');return value;};
const numeric=x=>{valid(typeof x==='number'&&Number.isFinite(x),'画布位置和尺寸必须是有限数字');return x;};
const geometry=(x,a,b)=>Math.round(Math.max(a,Math.min(b,numeric(x)))*1000)/1000;
function identifier(id,used){valid(typeof id==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(id)&&!blocked.has(id)&&!used.has(id),'画布页或对象标识无效或重复');used.add(id);return id;}
export function newCanvasPage(title='新页面'){return {id:globalThis.crypto.randomUUID(),title:text(title,120,'页面名称',true),width:960,height:640,items:[]};}
export function newPageCanvas(){return {version:1,pages:[newCanvasPage('第 1 页')]};}

const svgTypes=new Set('svg g defs title desc rect circle ellipse line path polygon polyline text tspan marker linearGradient radialGradient stop clipPath mask pattern'.split(' '));
function validateSvg(source){
 const parser=new SaxesParser({xmlns:true});let depth=0,count=0,found=false;
 parser.on('error',()=>{throw Error('SVG 格式无效');});
 parser.on('doctype',()=>{throw Error('SVG 不支持外部实体');});
 parser.on('processinginstruction',()=>{throw Error('SVG 不支持处理指令');});
 parser.on('opentag',tag=>{
  valid(++depth<=32&&++count<=1800&&svgTypes.has(tag.local)&&(!tag.uri||tag.uri==='http://www.w3.org/2000/svg'),'SVG 含有不支持的元素或层级过深');
  if(!found){valid(tag.local==='svg','SVG 缺少 svg 根元素');found=true;}
  for(const a of Object.values(tag.attributes)){
   if(a.uri==='http://www.w3.org/2000/xmlns/')continue;
   valid(!a.prefix&&!/^(?:on|style$|href$|src$)/i.test(a.local),'SVG 不支持脚本、链接或外部样式');
   valid(!/(?:\b(?:https?|file|javascript|vbscript|data|blob|qingyue-file):|@import)/i.test(a.value),'SVG 不支持外部资源');
   if(/url\s*\(/i.test(a.value))valid(/^url\(\s*#[\w.-]+\s*\)$/i.test(a.value.trim()),'SVG 不支持外部引用');
  }
 });
 parser.on('closetag',()=>depth--);parser.write(source).close();valid(found,'SVG 缺少根元素');
}
export function validatePageCanvasChart(kind,source){
 valid(chartKinds.has(kind),'页面图表类型无效');
 valid(typeof source==='string'&&source.trim()&&source.length<=PAGE_CANVAS_LIMITS.chartBytes&&encodeUtf8.encode(source).length<=PAGE_CANVAS_LIMITS.chartBytes,'页面图表源码超过 64 KiB 或为空');
 if(kind==='echarts'||kind==='graph')chartOption(source,kind);
 else if(kind==='qingyue-ui')calculatorSpec(source);
 else if(kind==='mermaid')validateMermaidSource(source);
 else if(kind==='svg')validateSvg(source);
 else{const d=parseRichJson(source);valid(Array.isArray(d.metrics)&&d.metrics.length>0&&d.metrics.length<=24,'数据仪表盘须包含 1–24 项指标');}
 return source;
}
function normalizeRef(ref,used){
 valid(object(ref)&&Number.isSafeInteger(ref.index)&&ref.index>=0&&ref.index<500&&Number.isSafeInteger(ref.line)&&ref.line>=1&&ref.line<=1048576&&typeof ref.hash==='string'&&/^[a-f\d]{16}$/.test(ref.hash)&&!used.has(ref.index),'画布引用无效或重复');
 used.add(ref.index);return {index:ref.index,line:ref.line,hash:ref.hash};
}
function page(value,shared,used,refs,quota,{hydrate=false}={}){
 valid(object(value)&&Array.isArray(value.items)&&value.items.length<=PAGE_CANVAS_LIMITS.itemsPerPage,'每页最多放置 120 个对象');
 const id=identifier(value.id,used),title=text(value.title,120,'页面名称',true);
 const width=numeric(value.width),height=numeric(value.height);
 valid(Number.isInteger(width)&&Number.isInteger(height)&&width>=240&&width<=3840&&height>=180&&height<=3840,'页面尺寸超出范围');
 const items=[];
 for(const item of value.items){
  valid(++quota.count<=PAGE_CANVAS_LIMITS.items,'整个画布最多放置 480 个对象');
  valid(object(item)&&itemKinds.has(item.kind)&&(shared||item.kind!=='markdown')&&(shared||item.ref===undefined),'画布对象类型无效');
  const itemId=identifier(item.id,used),w=geometry(item.width,8,width),h=geometry(item.height,8,height);
  const x=geometry(item.x,0,width-w),y=geometry(item.y,0,height-h);
  const value=text(item.text,PAGE_CANVAS_LIMITS.textChars,'对象文字');
  valid(typeof item.fill==='string'&&/^(?:#[a-f\d]{3}|#[a-f\d]{6}|#[a-f\d]{8}|transparent|none)$/i.test(item.fill),'画布颜色无效');
  const base={id:itemId,kind:item.kind,x,y,width:w,height:h,text:value,fill:item.fill};
  const ref=item.ref===undefined?undefined:normalizeRef(item.ref,refs);
  if(shared&&ref){
   base.ref=ref;
   if(!hydrate){base.text='';base.fill='transparent';}
  }
  if(item.kind==='chart'&&(!ref||hydrate&&item.chartSource!==undefined)){
   const chartSource=validatePageCanvasChart(item.chartKind,item.chartSource);
   quota.bytes+=encodeUtf8.encode(chartSource).length;
   valid(quota.bytes<=PAGE_CANVAS_LIMITS.sourceBytes,'画布源数据超过 2 MiB');
   base.chartKind=item.chartKind;base.chartSource=chartSource;
  }
  if(shared&&hydrate&&item.markdownSource!==undefined)base.markdownSource=text(item.markdownSource,1024*1024,'原文内容');
  if(shared&&hydrate&&item.locked===true)base.locked=true;
  items.push(base);
 }
 return {id,title,width,height,items};
}
export function validatePageCanvas(input,options={}){
 valid(object(input)&&input.version===1&&Array.isArray(input.pages)&&input.pages.length>=1&&input.pages.length<=PAGE_CANVAS_LIMITS.pages&&(input.shared===undefined||input.shared===true),'画布版本无效或页面数量超出 1–24 页');
 const used=new Set(),refs=new Set(),quota={count:0,bytes:0};
 const shared=input.shared===true;
 const out={version:1,...shared?{shared:true}:{},pages:Array.from(input.pages,p=>page(p,shared,used,refs,quota,options))};
 valid(encodeUtf8.encode(JSON.stringify(out)).length<=PAGE_CANVAS_LIMITS.sourceBytes,'画布源数据超过 2 MiB');
 return out;
}
const toBase64=s=>btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
function encode(data){
 const bytes=encodeUtf8.encode(JSON.stringify(data));valid(bytes.length<=MAX_WIRE,'画布源数据超过 2 MiB');
 let plain='';for(let i=0;i<bytes.length;i+=8192)plain+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return toBase64(plain);
}
function decode(value){
 valid(value.length>0&&value.length<=Math.ceil(MAX_WIRE/3)*4&&/^[A-Za-z0-9_-]+$/.test(value),'画布编码无效或超过 2 MiB');
 const plain=atob(value.replace(/-/g,'+').replace(/_/g,'/'));
 valid(plain.length<=MAX_WIRE&&toBase64(plain)===value,'画布编码不是标准格式');
 return JSON.parse(decodeUtf8.decode(Uint8Array.from(plain,c=>c.charCodeAt(0))));
}
const lineSplit=s=>s.split(/\r\n|\n|\r/),eolOf=s=>s.match(/\r?\n/)?.[0]??'\n';
const protectedAt=(tokens,line)=>tokens.find(t=>t.map&&['fence','code_block','html_block','front_matter'].includes(t.type)&&t.map[0]<=line&&t.map[1]>line);
function prefixFor(body){
 const eol=eolOf(body),gap=body?eol+eol:'',probe=PREFIX+'e30';
 let prefix=body+gap,tokens=markdown.parse(prefix+probe,{});
 const fence=protectedAt(tokens,lineSplit(prefix).length-1);
 if(!fence)return {prefix,tokens};
 valid(fence.type==='fence'&&/^(?:`{3,}|~{3,})$/.test(fence.markup),'文档末尾包含不可安全写入的代码块');
 const closer=eol+fence.markup;
 prefix=body+closer+gap;tokens=markdown.parse(prefix+probe,{});
 valid(!protectedAt(tokens,lineSplit(prefix).length-1),'文档末尾包含不可安全写入的代码块');
 return {prefix,tokens,fenceCloser:{eol,marker:fence.markup[0],length:fence.markup.length}};
}
export function splitPageCanvas(source){
 const end=source.endsWith('\r\n')?source.length-2:source.endsWith('\n')?source.length-1:source.length;
 const start=source.lastIndexOf('\n',end-1)+1;
 if(source.slice(start,start+PREFIX.length)!==PREFIX)return {body:source,canvas:null};
 try{
  const prefix=source.slice(0,start),tokens=markdown.parse(prefix+PREFIX+'e30',{});
  if(protectedAt(tokens,lineSplit(prefix).length-1))return {body:source,canvas:null};
  const gap=prefix.endsWith('\r\n\r\n')?4:prefix.endsWith('\n\n')?2:0;
  valid(!start||gap,'画布记录前缺少分隔空行');
  valid(!lineSplit(prefix).some((line,i)=>line.startsWith(PREFIX)&&!protectedAt(tokens,i)),'文档包含多条画布记录');
  let body=prefix.slice(0,prefix.length-gap),stored=decode(source.slice(start+PREFIX.length,end));
  if(object(stored)&&Object.hasOwn(stored,'fenceCloser')){
   const f=stored.fenceCloser;
   valid(stored.version===1&&object(f)&&(f.marker==='`'||f.marker==='~')&&Number.isSafeInteger(f.length)&&f.length>=3&&f.length<=body.length&&(f.eol==='\r\n'||f.eol==='\n'),'未完成代码块的画布记录无效');
   const suffix=f.eol+f.marker.repeat(f.length);
   valid(body.endsWith(suffix),'未完成代码块的画布记录无效');
   body=body.slice(0,-suffix.length);valid(prefixFor(body).prefix===prefix,'代码围栏与画布记录不一致');stored=stored.canvas;
  }
  const canvas=validatePageCanvas(stored);
  valid(!canvas.shared||canvas.pages.every(p=>p.items.every(i=>i.ref)),'共享画布缺少原文引用');
  return {body,canvas};
 }catch(error){return {body:source,canvas:null,error:'无法读取画布记录，原文已保留：'+(error instanceof Error?error.message:String(error))};}
}
export function serializePageCanvas(body,canvas){
 if(canvas===null)return body;
 const normalized=validatePageCanvas(canvas);
 valid(!normalized.shared||normalized.pages.every(p=>p.items.every(i=>i.ref)),'共享画布缺少原文引用');
 const {prefix,tokens,fenceCloser}=prefixFor(body);
 valid(!lineSplit(body).some((line,i)=>line.startsWith(PREFIX)&&!protectedAt(tokens,i)),'正文已经包含画布记录，请先读取或修复该记录');
 return prefix+PREFIX+encode(fenceCloser?{version:1,fenceCloser,canvas:normalized}:normalized);
}
export function alignCanvasItems(canvasPage,ids,align){
 valid(['left','center','right','top','middle','bottom'].includes(align),'不支持的对齐方式');
 const chosen=new Set(ids),objects=canvasPage.items.filter(i=>chosen.has(i.id));
 if(!objects.length)return canvasPage;
 const horizontal=['left','center','right'].includes(align),pos=horizontal?'x':'y',size=horizontal?'width':'height';
 const min=objects.length===1?0:Math.min(...objects.map(i=>i[pos]));
 const max=objects.length===1?canvasPage[size]:Math.max(...objects.map(i=>i[pos]+i[size]));
 return {...canvasPage,items:canvasPage.items.map(item=>{
  if(!chosen.has(item.id))return item;
  const value=align==='left'||align==='top'?min:align==='right'||align==='bottom'?max-item[size]:(min+max-item[size])/2;
  return {...item,[pos]:geometry(value,0,canvasPage[size]-item[size])};
 })};
}
