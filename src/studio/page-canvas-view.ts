import {newCanvasPage,alignCanvasItems,validatePageCanvas} from './page-canvas-model.mjs';
import type {PageCanvasDocument,CanvasPage,CanvasItem} from './page-canvas-model.mjs';
import './page-canvas-view.css';

type Point={x:number;y:number};
type Align='left'|'center'|'right'|'top'|'middle'|'bottom';
type Render=(host:HTMLElement,item:CanvasItem)=>void|(()=>void);
type Options={
 commit:(next:PageCanvasDocument)=>void|PageCanvasDocument;report:(message:string,isError?:boolean)=>void;
 renderChart?:Render;renderMarkdown?:Render;openCharts?:()=>void;openMarkdown?:(item:CanvasItem)=>void;openChart?:(item:CanvasItem)=>void;
 undo?:()=>void;redo?:()=>void;toolbarHost?:HTMLElement;
};
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',text?:string)=>{
 const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;
};
const clamp=(n:number,min:number,max:number)=>Math.min(Math.max(n,min),max);
const kind=(i:CanvasItem):string=>i.kind;
const shared=(d:PageCanvasDocument)=>d.shared===true;
const linked=(i:CanvasItem)=>Boolean(i.ref)||['text','chart','markdown'].includes(i.kind);
const text=(i:CanvasItem)=>i.text?.trim()||({text:'文字',rect:'矩形',ellipse:'椭圆',chart:'图表',markdown:'正文内容'} as Record<string,string>)[i.kind]||'对象';
const title=(i:CanvasItem)=>text(i).slice(0,30);
const id=()=>crypto.randomUUID();
function button(label:string,action:()=>void,key?:string,hint=label){
 const control=el('button','',label);control.type='button';control.title=hint;control.setAttribute('aria-label',hint);
 if(key)control.dataset.pageAction=key;control.onclick=action;return control;
}
const glyphs:Record<string,string>={
 text:'M4 5h12M10 5v11m-3 0h6M4 5v3m12-3v3',
 rect:'M5 5h10a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5v-7A1.5 1.5 0 0 1 5 5Z',
 ellipse:'M16.5 10a6.5 5 0 1 1-13 0 6.5 5 0 1 1 13 0Z',
 chart:'M4 4v12h12M7 13V9m4 4V6m4 7V8',
 undo:'M8 5 4 9l4 4m-4-4h7a5 5 0 0 1 5 5',
 redo:'m12 5 4 4-4 4m4-4H9a5 5 0 0 0-5 5',
 add:'M10 4v12M4 10h12',
 minus:'M4 10h12',
 fit:'M4 8V4h4m4 0h4v4m0 4v4h-4m-4 0H4v-4',
 copy:'M7 7h9v9H7zM4 13V4h9',
 up:'m6 9 4-4 4 4m-4-4v11',
 down:'m6 11 4 4 4-4m-4 4V4',
 trash:'M4 6h12M8 6V4h4v2M6 6l.6 10h6.8L14 6m-5 3v4m2-4v4',
 top:'M5 4h10M6 11l4-4 4 4m-4-4v9',
 bottom:'M5 16h10m-9-7 4 4 4-4m-4 4V4',
 left:'M4 4v12m3-9h8m-8 6h5',
 center:'M10 4v12M5 7h10m-8 6h6',
 right:'M16 4v12m-3-9H5m8 6H8',
 alignTop:'M4 4h12m-9 3v8m6-8v5',
 middle:'M4 10h12M7 5v10m6-8v6',
 alignBottom:'M4 16h12m-9-3V5m6 8V8',
 block:'M5 4h10v12H5zM8 8h4m-4 3h4',
};
function glyph(name:string){
 const ns='http://www.w3.org/2000/svg',icon=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 icon.setAttribute('viewBox','0 0 20 20');icon.setAttribute('aria-hidden','true');icon.setAttribute('focusable','false');
 icon.setAttribute('fill','none');icon.setAttribute('stroke','currentColor');icon.setAttribute('stroke-width','1.6');icon.setAttribute('stroke-linecap','round');icon.setAttribute('stroke-linejoin','round');
 path.setAttribute('d',glyphs[name]??glyphs.block);icon.append(path);return icon;
}
function tool(b:HTMLButtonElement,name:string,show=false){
 const label=b.textContent??'';b.classList.add('qy-page-icon-tool');
 b.replaceChildren(glyph(name));if(show)b.append(el('span','qy-page-tool-label',label));return b;
}
function pane(label:string){
 const area=el('section');area.setAttribute('aria-label',label);area.append(el('h3','',label));return area;
}
export function mountPageCanvas(host:HTMLElement,initial:PageCanvasDocument,options:Options){
 let doc=initial,pageId=doc.pages[0]?.id,selected=new Set<string>(),fit=true,zoom=1,ok=true;
 let closingText:(()=>boolean)|null=null,editingId='';
 const disposal:(()=>void)[]=[];
 let pointer:{number:number;mode:'move'|'resize';id:string;start:Point;draft:CanvasPage;moved:boolean}|null=null;
 const root=el('div','studio-page-canvas');root.dataset.pageCanvas='';host.append(root);
 const toolbar=el('div','qy-page-toolbar'),pages=el('aside','qy-page-pages'),work=el('div','qy-page-viewport'),inspector=el('aside','qy-page-inspector');
 const workFrame=el('div','qy-page-work'),zoomTools=el('div','qy-page-zoom');workFrame.append(work,zoomTools);
 toolbar.classList.toggle('qy-page-standalone-toolbar',!options.toolbarHost);
 const stage=el('div','qy-page-stage'),sheet=el('div','qy-page-sheet'),objects=el('div','qy-page-items');sheet.tabIndex=0;
 sheet.setAttribute('aria-label','页面画布，方向键移动对象，Delete 删除，按住 Shift 多选');
 sheet.append(objects);stage.append(sheet);work.append(stage);root.append(pages,workFrame,inspector);
 if(options.toolbarHost){options.toolbarHost.append(toolbar);options.toolbarHost.hidden=false;}
 else root.prepend(toolbar);
 const current=()=>doc.pages.find(p=>p.id===pageId)??doc.pages[0];
 const at=()=>doc.pages.indexOf(current());
 const chosen=()=>current().items.filter(item=>selected.has(item.id));
 const canvasFocus=()=>sheet.focus({preventScroll:true});
 const pageFocus=()=>pages.querySelector<HTMLButtonElement>('[aria-current=page]')?.focus({preventScroll:true});
 function tidy(){
  if(!doc.pages.some(p=>p.id===pageId)){pageId=doc.pages[0].id;selected.clear();}
  selected=new Set(current().items.filter(i=>selected.has(i.id)).map(i=>i.id));
 }
 function commit(next:PageCanvasDocument,after?:()=>void,paint=paintAll){
  ok=true;
  try{
   // The shared projection may carry transient Markdown previews. The shell consumes
   // them while rebinding to canonical source, then returns a freshly hydrated projection.
   const incoming=shared(next)?next:validatePageCanvas(next);
   doc=options.commit(incoming)??incoming;after?.();tidy();paint();return true;
  }catch(error){ok=false;options.report(error instanceof Error?error.message:'页面修改未保存',true);paintAll();return false;}
 }
 function pageChange(next:CanvasPage,after?:()=>void,paint?:()=>void){
  return commit({...doc,pages:doc.pages.map(p=>p.id===next.id?next:p)},after,paint);
 }
 function update(objId:string,attrs:Partial<CanvasItem>,paint?:()=>void){
  const p=current(),previous=p.items.find(i=>i.id===objId);
  if(!previous||Object.entries(attrs).every(([k,v])=>previous[k as keyof CanvasItem]===v))return;
  pageChange({...p,items:p.items.map(i=>i.id===objId?{...i,...attrs}:i)},undefined,paint);
 }
 function choose(itemId:string,toggle=false){
  if(toggle){if(selected.has(itemId))selected.delete(itemId);else selected.add(itemId);}
  else selected=new Set([itemId]);
  paintSelection();paintInspector();
 }
 function usePage(next:string){
  if(current().id===next||!flush())return;pageId=next;selected.clear();paintAll();pageFocus();
 }
 const withoutRef=(item:CanvasItem)=>{
  const clone={...item,id:id()};delete clone.ref;
  return clone;
 };
 function addPage(copy=false){
  if(!flush())return;const p=current(),position=at()+1;
  if(copy&&p.items.some(i=>i.locked)){options.report('此页包含受保护的正文，请回正文选择需要复制的内容',true);return;}
  const next=copy?{...p,id:id(),title:p.title.slice(0,55)+' · 副本',items:p.items.map(withoutRef)}:newCanvasPage('第 '+(doc.pages.length+1)+' 页');
  if(commit({...doc,pages:[...doc.pages.slice(0,position),next,...doc.pages.slice(position)]},()=>{pageId=next.id;selected.clear();}))pageFocus();
 }
 function movePage(delta:number){
  const a=at(),b=a+delta;if(b<0||b>=doc.pages.length)return;
  const next=[...doc.pages];[next[a],next[b]]=[next[b],next[a]];if(commit({...doc,pages:next}))pageFocus();
 }
 function removePage(){
  if(doc.pages.length<2)return;
  const p=current(),index=at();
  if(p.items.some(i=>i.locked)){options.report('此页包含受保护的正文，请先在正文处理该内容',true);return;}
  if(p.items.length&&!window.confirm(shared(doc)&&p.items.some(linked)?
    '删除「'+p.title+'」及其中的 '+p.items.length+' 个对象？此页的正文内容也会从文章中删除，可撤销。':
    '删除「'+p.title+'」及其中的 '+p.items.length+' 个对象？'))return;
  const next=doc.pages.filter(i=>i.id!==p.id);
  if(commit({...doc,pages:next},()=>{pageId=next[Math.min(index,next.length-1)].id;selected.clear();}))pageFocus();
 }
 function addObject(itemKind:'text'|'rect'|'ellipse'|'chart',chart?:{kind:CanvasItem['chartKind'];source:string;title:string},pos?:Point){
  const p=current(),width=Math.min(p.width,itemKind==='chart'?480:itemKind==='text'?260:168),height=Math.min(p.height,itemKind==='chart'?300:itemKind==='text'?80:120),n=p.items.length%6*22;
  const item:CanvasItem={id:id(),kind:itemKind,x:Math.round(clamp(pos?.x??(p.width-width)/2+n,0,p.width-width)),y:Math.round(clamp(pos?.y??(p.height-height)/2+n,0,p.height-height)),width,height,text:chart?.title??(itemKind==='text'?'双击编辑文字':''),fill:itemKind==='text'?'#18253e':itemKind==='ellipse'?'#b6dfd4':'#c7ccf7',...(chart?{chartKind:chart.kind,chartSource:chart.source}:{})};
  const success=pageChange({...p,items:[...p.items,item]},()=>{selected=new Set([item.id]);});if(success)canvasFocus();return success;
 }
 function removeItems(){
  const p=current(),items=chosen();if(!items.length)return;
  if(items.some(i=>i.locked)){options.report('选区包含受保护的正文，请在正文处理该内容',true);return;}
  if(shared(doc)&&items.some(linked)&&!window.confirm('删除所选 '+items.length+' 个对象？其中的正文内容也会从文章删除，可撤销。'))return;
  if(pageChange({...p,items:p.items.filter(i=>!selected.has(i.id))},()=>selected.clear()))canvasFocus();
 }
 function duplicateItems(){
  const p=current(),picked=chosen();if(picked.some(i=>i.locked)){options.report('选区包含受保护的正文，请在正文复制该内容',true);return;}
  const copies=picked.map(i=>({...withoutRef(i),x:Math.min(p.width-i.width,i.x+20),y:Math.min(p.height-i.height,i.y+20)}));
  if(!copies.length)return;
  if(pageChange({...p,items:[...p.items,...copies]},()=>{selected=new Set(copies.map(i=>i.id));}))canvasFocus();
 }
 function changeLayer(to:'top'|'bottom'|'up'|'down'){
  const p=current(),yes=chosen(),no=p.items.filter(i=>!selected.has(i.id));if(!yes.length||!no.length)return;
  let items:CanvasItem[];
  if(to==='top'||to==='bottom')items=to==='top'?[...no,...yes]:[...yes,...no];
  else{
   items=[...p.items];const delta=to==='up'?1:-1;
   for(let i=delta===1?items.length-2:1;delta===1?i>=0:i<items.length;i-=delta){
    const j=i+delta;
    if(selected.has(items[i].id)&&!selected.has(items[j].id))[items[i],items[j]]=[items[j],items[i]];
   }
  }
  if(items.some((item,i)=>item!==p.items[i]))pageChange({...p,items});
 }
 function align(how:Align){
  const p=current();if(!selected.size)return;
  // The model aligns geometry only; keep transient content bound to the same IDs.
  try{
   const flat=alignCanvasItems(p,selected,how);
   const items=p.items.map((i,j)=>({...i,x:flat.items[j].x,y:flat.items[j].y}));
   if(items.some((i,j)=>i.x!==p.items[j].x||i.y!==p.items[j].y))pageChange({...p,items});
  }catch(error){options.report(error instanceof Error?error.message:'无法对齐对象',true);}
 }
 function layout(){
  const p=current();
  if(fit){
   const spacing=getComputedStyle(work),num=(x:string)=>Number.parseFloat(x)||0;
   const wide=work.clientWidth-num(spacing.paddingLeft)-num(spacing.paddingRight);
   const high=work.clientHeight-num(spacing.paddingTop)-num(spacing.paddingBottom);
   zoom=clamp(Math.min(wide/p.width,high/p.height),.1,1.25);
  }
  stage.style.width=Math.round(p.width*zoom)+'px';stage.style.height=Math.round(p.height*zoom)+'px';
  Object.assign(sheet.style,{width:p.width+'px',height:p.height+'px',transform:'scale('+zoom+')'});
  const output=zoomTools.querySelector('output');if(output)output.value=Math.round(zoom*100)+'%';
 }
 function buildToolbar(){
  const create=el('div','qy-page-tools-group');create.setAttribute('role','group');create.setAttribute('aria-label','添加页面对象');
  create.append(tool(button('文字',()=>addObject('text'),'add-text','添加文字'),'text',true),
    tool(button('矩形',()=>addObject('rect'),'add-rect','添加矩形'),'rect',true),
    tool(button('椭圆',()=>addObject('ellipse'),'add-ellipse','添加椭圆'),'ellipse',true));
  if(options.openCharts)create.append(tool(button('图表',()=>options.openCharts?.(),'add-chart','添加图表'),'chart',true));
  toolbar.replaceChildren(create);
  if(options.undo||options.redo){
   const history=el('div','qy-page-tools-group qy-page-tools-history');history.setAttribute('role','group');history.setAttribute('aria-label','排版编辑历史');
   if(options.undo)history.append(tool(button('撤销',options.undo,'undo','撤销画布改动'),'undo'));
   if(options.redo)history.append(tool(button('重做',options.redo,'redo','重做画布改动'),'redo'));
   toolbar.append(history);
  }
  zoomTools.setAttribute('role','group');zoomTools.setAttribute('aria-label','画布缩放');
  const adjust=(n:number)=>{fit=false;zoom=clamp(zoom+n,.1,2);layout();};
  zoomTools.replaceChildren(tool(button('−',()=>adjust(-.1),undefined,'缩小画布'),'minus'),el('output','qy-page-percent'),
   tool(button('+',()=>adjust(.1),undefined,'放大画布'),'add'),tool(button('适应窗口',()=>{fit=true;layout();}),'fit'));
 }
 function paintPages(){
  const head=el('div','qy-page-pane-head'),label=el('div','qy-page-pane-title');
  label.append(el('h3','','页面'),el('span','qy-page-count',String(doc.pages.length)));
  head.append(label,tool(button('新增',()=>addPage(),'add-page','新增页面'),'add'));
  const list=el('ol','qy-page-list');
  doc.pages.forEach((p,index)=>{
   const row=el('li'),control=button('',()=>usePage(p.id),undefined,'切换到 '+p.title);
   control.dataset.canvasPage=p.id;if(p.id===current().id)control.setAttribute('aria-current','page');
   const mini=el('span','qy-page-mini');mini.setAttribute('aria-hidden','true');mini.style.aspectRatio=String(p.width)+' / '+String(p.height);
   for(const item of p.items.slice(0,20)){const dot=el('i');dot.dataset.kind=item.kind;Object.assign(dot.style,{left:item.x/p.width*100+'%',top:item.y/p.height*100+'%',width:item.width/p.width*100+'%',height:item.height/p.height*100+'%'});mini.append(dot);}
   const info=el('span','qy-page-list-label'),defaultName=/^第\s*\d+\s*页$/.test(p.title);
   info.append(el('strong','',p.title),el('small','',defaultName?p.items.length+' 个内容块':'第 '+(index+1)+' 页'));
   control.append(mini,info);row.append(control);list.append(row);
  });
  const actions=el('div','qy-page-page-actions'),up=button('↑',()=>movePage(-1),'page-up','上移页面'),down=button('↓',()=>movePage(1),'page-down','下移页面'),remove=button('删除',removePage,'delete-page','删除当前页');
  up.disabled=at()===0;down.disabled=at()===doc.pages.length-1;remove.disabled=doc.pages.length===1;
  actions.setAttribute('role','group');actions.setAttribute('aria-label','页面管理');
  actions.append(tool(button('复制',()=>addPage(true),'duplicate-page','复制当前页'),'copy'),tool(up,'up'),tool(down,'down'),tool(remove,'trash'));
  pages.replaceChildren(head,list,actions);
 }
 const setBounds=(node:HTMLElement,item:CanvasItem)=>Object.assign(node.style,{left:item.x+'px',top:item.y+'px',width:item.width+'px',height:item.height+'px'});
 function paintSelection(){
  for(const node of objects.querySelectorAll<HTMLElement>('[data-canvas-item]')){
   const value=String(selected.has(node.dataset.canvasItem!));node.dataset.selected=value;node.setAttribute('aria-pressed',value);
  }
 }
 function unrender(){for(const clean of disposal.splice(0))clean();}
 function paintObjects(){
  unrender();objects.replaceChildren();
  for(const item of current().items){
   const category=kind(item),node=el('div','qy-page-item qy-page-item-'+category),body=el('div','qy-page-object');
   node.dataset.canvasItem=item.id;node.dataset.kind=category;node.tabIndex=0;
   node.setAttribute('aria-label',title(item));node.setAttribute('role','button');setBounds(node,item);
   const handle=el('span','qy-page-resize');handle.dataset.canvasResize='';handle.setAttribute('aria-hidden','true');
   node.append(body,handle);objects.append(node);
   if(category==='text'){
    body.textContent=item.text;body.style.color=/^#[0-9a-f]{3,8}$/i.test(item.fill)?item.fill:'#18253e';
    const heading=/^ {0,3}(#{1,6})[ \t]+/.exec(item.markdownSource??'');
    if(heading){node.dataset.headingLevel=String(heading[1].length);body.setAttribute('role','heading');body.setAttribute('aria-level',node.dataset.headingLevel);}
   }
   else if(category==='rect'||category==='ellipse')body.style.background=item.fill;
   else{
    const render=category==='chart'?options.renderChart:options.renderMarkdown;
    try{if(render){const cleanup=render(body,item);if(cleanup)disposal.push(cleanup);}else body.textContent=category==='markdown'?item.markdownSource??title(item):title(item);}
    catch{body.textContent='暂无法预览 · '+title(item);}
   }
   node.addEventListener('dblclick',e=>{
    if(category==='text'&&!item.locked){e.stopPropagation();editText(item.id);}
    else if(category==='markdown')options.openMarkdown?.(item);
    else if(category==='chart'&&!item.locked)options.openChart?.(item);
   });
   node.addEventListener('keydown',e=>{
    if(e.target!==node||e.key!=='Enter'&&e.key!==' ')return;
    e.preventDefault();e.stopPropagation();choose(item.id,e.shiftKey);
    if(e.key==='Enter'&&category==='text')editText(item.id);
   });
  }
  paintSelection();
 }
 function editText(itemId:string){
  if(editingId)return;
  const item=current().items.find(i=>i.id===itemId);
  const node=objects.querySelector<HTMLElement>('[data-canvas-item="'+CSS.escape(itemId)+'"]');if(!item||!node||item.locked)return;
  choose(itemId);editingId=itemId;
  const input=el('textarea','qy-page-text-inline');input.value=item.text;input.maxLength=4096;input.setAttribute('aria-label','编辑画布文字');node.append(input);input.focus();input.select();
  const close=(apply:boolean,focus:boolean)=>{
   if(editingId!==itemId)return true;editingId='';closingText=null;ok=true;
   const value=input.value;input.remove();
   if(apply&&value!==item.text)update(itemId,{text:value},()=>{
    const next=current().items.find(i=>i.id===itemId);if(!next)return;
    const body=node.querySelector('.qy-page-object');if(body)body.textContent=next.text;
    node.setAttribute('aria-label',title(next));
    const layer=inspector.querySelector<HTMLButtonElement>('[data-canvas-layer="'+CSS.escape(itemId)+'"]');
    if(layer){const label=layer.querySelector('.qy-page-tool-label');if(label)label.textContent=title(next);layer.setAttribute('aria-label',title(next));layer.title=title(next);}
   });
   if(focus)canvasFocus();return ok;
  };
  closingText=()=>close(true,false);
  input.addEventListener('pointerdown',e=>e.stopPropagation());
  input.addEventListener('blur',()=>close(true,false));
  input.addEventListener('keydown',e=>{
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s')return;
   e.stopPropagation();
   if(e.key==='Escape'||e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();close(e.key!=='Escape',true);}
  });
 }
 function field(label:string,value:string,type:'text'|'number'|'color',change:(value:string,input:HTMLInputElement)=>void){
  const wrap=el('label','qy-page-field'),input=el('input');input.type=type;input.value=value;input.defaultValue=value;input.setAttribute('aria-label',label);
  if(type==='text')input.maxLength=120;
  input.onchange=()=>{if(input.value!==input.defaultValue){change(input.value,input);input.defaultValue=input.value;}};
  input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();input.blur();canvasFocus();}});wrap.append(el('span','',label),input);return wrap;
 }
 function paintInspector(){
  const p=current(),selection=chosen(),one=selection.length===1?selection[0]:undefined;
  const pagePane=pane('页面属性');pagePane.append(field('页面名称',p.title,'text',(value,input)=>{
   const next=value.trim()||'未命名页面';
   if(next!==current().title)pageChange({...current(),title:next},undefined,()=>{paintPages();input.value=next;});else input.value=next;
  }),el('small','qy-page-paper-size',p.width+' × '+p.height+' px'));
  const props=pane('对象属性');
  if(one){
   const coords=el('div','qy-page-coords');
   for(const [key,label,min] of [['x','X',0],['y','Y',0],['width','宽度',8],['height','高度',8]] as const){
    coords.append(field(label,String(one[key]),'number',(value,input)=>{
     const now=current().items.find(i=>i.id===one.id);if(!now)return;
     const top={x:p.width-now.width,y:p.height-now.height,width:p.width-now.x,height:p.height-now.y}[key];
     const n=value&&Number.isFinite(Number(value))?Math.round(clamp(Number(value),Math.min(min,top),top)):now[key];
     input.value=String(n);if(n!==now[key])update(now.id,{[key]:n},()=>{paintPages();paintObjects();});
    }));
   }
   props.append(coords);
   if(!one.locked&&['text','rect','ellipse'].includes(kind(one))&&!(one.kind==='text'&&shared(doc)))props.append(field(one.kind==='text'?'文字颜色':'填充颜色',/^#[0-9a-f]{6}$/i.test(one.fill)?one.fill:'#18253e','color',value=>update(one.id,{fill:value},paintObjects)));
   if(one.locked)props.append(el('p','qy-page-hint','此内容受保护，可调整位置；如需修改，请到正文。'));
   if(one.kind==='text'&&!one.locked)props.append(button('编辑文字',()=>editText(one.id),'edit-text'));
   if((one.kind==='markdown'||one.locked)&&options.openMarkdown)props.append(button('在正文编辑',()=>options.openMarkdown?.(one),'open-markdown'));
   if(one.kind==='chart'&&!one.locked&&options.openChart)props.append(button('编辑图表',()=>options.openChart?.(one),'edit-chart'));
  }else props.append(el('p','qy-page-hint',selection.length?'已选中 '+selection.length+' 个对象':'点选对象编辑，按住 Shift 多选。'));
  if(selection.length){
   const row=el('div','qy-page-button-row');row.append(button('复制对象',duplicateItems,'duplicate-object'),button('删除对象',removeItems,'delete-object'));props.append(row);
   const alignment=el('div','qy-page-button-row qy-page-alignment');alignment.setAttribute('role','group');alignment.setAttribute('aria-label','对齐对象');
   for(const [key,label] of [['left','左对齐'],['center','水平居中'],['right','右对齐'],['top','上对齐'],['middle','垂直居中'],['bottom','下对齐']] as const)alignment.append(tool(button(label,()=>align(key),'align-'+key),key==='top'?'alignTop':key==='bottom'?'alignBottom':key));
   const title=el('div','qy-page-inspector-subtitle');title.append(el('span','','对齐'),el('small','',selection.length===1?'相对页面':'相对所选对象'));
   props.append(title,alignment);
  }
  const layers=pane('图层'),controls=el('div','qy-page-button-row qy-page-layer-actions'),list=el('div','qy-page-layers');
  const top=button('置顶',()=>changeLayer('top'),'layer-forward'),bottom=button('置底',()=>changeLayer('bottom'),'layer-backward');
  const up=button('上移',()=>changeLayer('up'),'layer-up','上移一层'),down=button('下移',()=>changeLayer('down'),'layer-down','下移一层');
  const canStep=(delta:number)=>p.items.some((item,i)=>selected.has(item.id)&&p.items[i+delta]&&!selected.has(p.items[i+delta].id));
  up.disabled=top.disabled=!canStep(1);down.disabled=bottom.disabled=!canStep(-1);controls.append(tool(up,'up'),tool(down,'down'),tool(top,'top'),tool(bottom,'bottom'));
  for(const item of [...p.items].reverse()){
   const control=tool(button(title(item),()=>{}),glyphs[item.kind]?item.kind:'block',true);control.dataset.canvasLayer=item.id;control.setAttribute('aria-pressed',String(selected.has(item.id)));
   control.onclick=e=>{choose(item.id,e.shiftKey);inspector.querySelector<HTMLButtonElement>('[data-canvas-layer="'+CSS.escape(item.id)+'"]')?.focus({preventScroll:true});};
   list.append(control);
  }
  if(!p.items.length)list.append(el('p','qy-page-hint','添加对象后在这里管理。'));
  layers.append(controls,list);inspector.replaceChildren(pagePane,props,layers);
 }
 function paintAll(){editingId='';closingText=null;paintPages();paintObjects();paintInspector();layout();}
 function changeGeometry(p:CanvasPage,itemId:string,op:'move'|'resize',dx:number,dy:number){
  const one=p.items.find(i=>i.id===itemId);const group=p.items.filter(i=>selected.has(i.id));if(!one||!group.length)return p;
  if(op==='resize'){
   const width=Math.round(clamp(one.width+dx,8,p.width-one.x)),height=Math.round(clamp(one.height+dy,8,p.height-one.y));
   return {...p,items:p.items.map(i=>i.id===itemId?{...i,width,height}:i)};
  }
  const x=Math.round(clamp(dx,-Math.min(...group.map(i=>i.x)),p.width-Math.max(...group.map(i=>i.x+i.width))));
  const y=Math.round(clamp(dy,-Math.min(...group.map(i=>i.y)),p.height-Math.max(...group.map(i=>i.y+i.height))));
  return {...p,items:p.items.map(i=>selected.has(i.id)?{...i,x:i.x+x,y:i.y+y}:i)};
 }
 const differ=(a:CanvasPage,b:CanvasPage)=>a.items.some((v,j)=>{const t=b.items[j];return v.x!==t.x||v.y!==t.y||v.width!==t.width||v.height!==t.height;});
 function drawBounds(p:CanvasPage){
  const map=new Map(p.items.map(i=>[i.id,i]));
  for(const node of objects.querySelectorAll<HTMLElement>('[data-canvas-item]')){const item=map.get(node.dataset.canvasItem!);if(item)setBounds(node,item);}
 }
 sheet.addEventListener('pointerdown',e=>{
  if(e.button!==0||editingId||pointer)return;
  const target=e.target instanceof Element?e.target:null,itemId=target?.closest<HTMLElement>('[data-canvas-item]')?.dataset.canvasItem;
  if(!itemId){selected.clear();paintSelection();paintInspector();canvasFocus();return;}
  if(e.shiftKey){e.preventDefault();choose(itemId,true);canvasFocus();return;}
  if(!selected.has(itemId))choose(itemId);
  pointer={number:e.pointerId,id:itemId,mode:target?.closest('[data-canvas-resize]')?'resize':'move',start:{x:e.clientX,y:e.clientY},draft:current(),moved:false};
 });
 const move=(e:PointerEvent)=>{
  if(!pointer||e.pointerId!==pointer.number)return;
  const dx=e.clientX-pointer.start.x,dy=e.clientY-pointer.start.y;if(!pointer.moved&&Math.hypot(dx,dy)<4)return;
  if(!pointer.moved){pointer.moved=true;sheet.setPointerCapture(e.pointerId);canvasFocus();root.dataset.dragging='';}
  pointer.draft=changeGeometry(current(),pointer.id,pointer.mode,dx/zoom,dy/zoom);drawBounds(pointer.draft);
 };
 const done=(e:PointerEvent,apply:boolean)=>{
  if(!pointer||e.pointerId!==pointer.number)return;const state=pointer;pointer=null;delete root.dataset.dragging;
  if(sheet.hasPointerCapture(e.pointerId))sheet.releasePointerCapture(e.pointerId);
  if(state.moved){if(apply&&differ(current(),state.draft))pageChange(state.draft);else drawBounds(current());}
 };
 const up=(e:PointerEvent)=>done(e,true),cancel=(e:PointerEvent)=>done(e,false);
 window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',cancel);
 function flush(){
  ok=true;if(closingText)return closingText();
  const active=document.activeElement;if(active instanceof HTMLInputElement&&root.contains(active))active.blur();return ok;
 }
 root.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s')return;e.stopPropagation();
  if(e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement)return;
  if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){const f=e.shiftKey||e.key.toLowerCase()==='y'?options.redo:options.undo;if(f){e.preventDefault();f();}return;}
  if(!sheet.contains(e.target as Node))return;
  if(e.key==='Escape'){selected.clear();paintSelection();paintInspector();}
  if((e.key==='Delete'||e.key==='Backspace')&&selected.size){e.preventDefault();removeItems();}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='d'&&selected.size){e.preventDefault();duplicateItems();}
  const delta=({ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]} as Record<string,[number,number]>)[e.key];
  if(delta&&selected.size){
   e.preventDefault();const p=current(),amount=e.shiftKey?10:1,next=changeGeometry(p,[...selected][0],'move',delta[0]*amount,delta[1]*amount);
   if(differ(p,next)&&pageChange(next))canvasFocus();
  }
 });
 const observer=new ResizeObserver(layout);observer.observe(work);buildToolbar();paintAll();
 return {flush,
  refresh(next:PageCanvasDocument){if(next===doc)return;pointer=null;delete root.dataset.dragging;doc=next;tidy();paintAll();},
  dispose(){observer.disconnect();window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',cancel);unrender();root.remove();toolbar.remove();if(options.toolbarHost)options.toolbarHost.hidden=true;},
  addChart(chart:{kind:CanvasItem['chartKind'];source:string;title:string},pos?:Point){return addObject('chart',chart,pos);}
 };
}
