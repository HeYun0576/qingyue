import {documentBlockArea,documentBlockAt,documentBlockFragment,documentTableBoundary} from './document-pagination';
import {alignmentRatio,minBlockPercent,widthForDrag} from './block-sizing.mjs';
import type {BlockAlignment,WorkspaceBlock,WorkspaceBlockOperation} from './workspace-blocks.mjs';

export function mountWorkspaceBlockControls(
 preview:HTMLElement,scroll:HTMLElement,options:{blocks:WorkspaceBlock[];valid:()=>boolean;editing:()=>boolean;apply:(op:WorkspaceBlockOperation)=>void;clear:()=>void;chartFromTable?:(line:number)=>void;caption:(el:HTMLElement)=>void;source?:(line:number)=>void},
){
 const cards=new Map(options.blocks.filter(c=>c.movable).map(c=>[c.line,c]));
 const tools=document.createElement('div');tools.className='studio-block-tools';tools.hidden=true;
 const menu=document.createElement('div');menu.className='studio-block-menu';menu.hidden=true;
 const bin=document.createElement('div');bin.className='studio-block-bin';bin.hidden=true;bin.innerHTML='<i class="codicon codicon-trash" aria-hidden="true"></i><span>拖到这里删除</span>';
 const marker=document.createElement('div');marker.className='studio-block-boundary';marker.hidden=true;
 const resize=document.createElement('button');resize.type='button';resize.className='studio-block-resize';resize.hidden=true;
 resize.title='拖动调整宽度，或使用左右方向键';resize.setAttribute('aria-label','调整块宽度');resize.innerHTML='<i class="codicon codicon-arrow-both" aria-hidden="true"></i>';
 const button=(glyph:string,name:string,parent:HTMLElement)=>{const el=document.createElement('button');el.type='button';el.title=name;el.setAttribute('aria-label',name);el.innerHTML='<i class="codicon codicon-'+glyph+'" aria-hidden="true"></i>';parent.append(el);return el;};
 const handle=button('gripper','拖动移动或删除块',tools);handle.draggable=true;
 const actions=button('ellipsis','块操作',tools);actions.setAttribute('aria-expanded','false');
 const lifecycle=new AbortController(), signal=lifecycle.signal;
 const elements=new Map<number,HTMLElement>();
 for(const el of preview.querySelectorAll<HTMLElement>('[data-qy-line]')){
  const c=cards.get(Number(el.dataset.qyLine));if(!c||el.classList.contains('studio-page-break')||documentBlockAt(preview,el)!==el||elements.has(c.line))continue;
  elements.set(c.line,el);if(c.media)applyWidth(el,c.width,c.align);
 }
 (preview.closest('.app-shell')||document.body).append(tools,menu,bin,marker,resize);
 let liveSizing=false;
 let current:HTMLElement|null=null,currentFragment:HTMLElement|null=null,dragging:HTMLElement|null=null,drop:{target:number;before:boolean;position?:number}|null=null,del=false,selectLine=0,resizeActive=false;
 const cardOf=(el:HTMLElement|null)=>el?cards.get(Number(el.dataset.qyLine)):undefined;
 function regionOf(el?:HTMLElement|null){return documentBlockArea(preview,el);}
 function basisWidth(el?:HTMLElement|null,visible=false){
  const area=regionOf(el),styles=getComputedStyle(area),scale=visible?area.getBoundingClientRect().width/Math.max(1,area.offsetWidth):1;
  return Math.max(1,(area.clientWidth-parseFloat(styles.paddingLeft)-parseFloat(styles.paddingRight))*scale);
 }
 function applyWidth(el:HTMLElement,width:number,align:BlockAlignment){
  el.classList.add('studio-sized-block');
  const actual=Math.max(width,minBlockPercent(basisWidth(el)));
  if(actual===100&&align==='center'){el.style.removeProperty('width');el.style.removeProperty('margin-inline');return;}
  el.style.width=actual+'%';
  el.style.marginInline=align==='left'?'0 auto':align==='right'?'auto 0':align==='center'?'auto':(100-actual)*alignmentRatio(align)+'% auto';
 }
 const refreshGeometry=new ResizeObserver(()=>{
  if(!liveSizing)for(const [line,el] of elements){const c=cards.get(line);if(c?.media)applyWidth(el,c.width,c.align);}
  place();
 });
 refreshGeometry.observe(preview);
 function hideMenu(){menu.hidden=true;actions.setAttribute('aria-expanded','false');}
 function place(){
  const region=scroll.getBoundingClientRect(),box=(currentFragment?.isConnected?currentFragment:current)?.getBoundingClientRect(),c=cardOf(current);
  if(!box||!c||!options.valid()||options.editing()||box.bottom<=region.top||box.top>=region.bottom){tools.hidden=resize.hidden=true;return;}
  tools.hidden=false;tools.style.left=Math.max(region.left+3,box.left-31)+'px';tools.style.top=Math.max(region.top+2,box.top)+'px';
  resize.hidden=!c.media;const left=alignmentRatio(c.align)>.5;
  resize.style.left=Math.max(region.left+2,Math.min(region.right-27,left?box.left-11:box.right-12))+'px';
  resize.style.top=Math.max(region.top+25,Math.min(region.bottom-27,box.bottom-13))+'px';
 }
 function hit(target:EventTarget|null){
  if(!(target instanceof Element))return null;
  const el=documentBlockAt(preview,target);
  return el&&elements.get(Number(el.dataset.qyLine))===el?el:null;
 }
 const perform=(op:WorkspaceBlockOperation)=>{hideMenu();if(options.valid()&&!options.editing())options.apply(op);};
 function openMenu(x:number,y:number){
  const c=cardOf(current);if(!c)return;
  menu.replaceChildren();
  const add=(name:string,fn:()=>void,disabled=false)=>{
   const b=document.createElement('button');b.type='button';b.textContent=name;b.disabled=disabled;b.onclick=fn;menu.append(b);return b;
  };
  const list=[...elements.keys()],i=list.indexOf(c.line);
  const direct=current?.querySelector<HTMLButtonElement>('.studio-edit-rich,.studio-scene-edit,.studio-visual-trigger');
  if(direct)add('编辑块',()=>{hideMenu();direct.click();});
  else if(options.source)add('编辑 Markdown',()=>{hideMenu();options.source?.(c.line);});
  if(c.kind==='table_open'&&options.chartFromTable)add('用此表建图',()=>{hideMenu();options.chartFromTable?.(c.line);});
  add('复制此块',()=>perform({type:'duplicate',line:c.line}));
  add('上移一块',()=>perform({type:'move',line:c.line,target:list[i-1],before:true}),i<=0);
  add('下移一块',()=>perform({type:'move',line:c.line,target:list[i+1],before:false}),i<0||i===list.length-1);
  if(c.media&&current){const target=current;add('添加图注',()=>{hideMenu();options.caption(target);});}
  if(c.media)for(const [align,label] of [['left','靠左'],['center','居中'],['right','靠右']] as const)
    add(label,()=>perform({type:'style',line:c.line,width:c.width,align}));
  add('删除块',()=>perform({type:'delete',line:c.line})).className='studio-delete-block';
  menu.hidden=false;actions.setAttribute('aria-expanded','true');
  menu.style.left=Math.max(4,Math.min(window.innerWidth-menu.offsetWidth-6,x))+'px';
  menu.style.top=Math.max(4,Math.min(window.innerHeight-menu.offsetHeight-6,y))+'px';
  menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true});
 }
 actions.onclick=()=>{if(!menu.hidden){hideMenu();return;}const r=actions.getBoundingClientRect();openMenu(r.right+4,r.top);};
 preview.addEventListener('pointerover',e=>{if(dragging||resizeActive||!menu.hidden)return;const el=hit(e.target);if(el){current=el;currentFragment=documentBlockFragment(preview,e.target instanceof Element?e.target:null);}place();},{signal});
 preview.addEventListener('contextmenu',e=>{
  if(e.target instanceof Element&&e.target.closest('a,input,textarea,button,[contenteditable="true"]')||window.getSelection()?.toString()||!options.valid()||options.editing())return;
  const found=hit(e.target);if(!found)return;e.preventDefault();current=found;currentFragment=documentBlockFragment(preview,e.target instanceof Element?e.target:null);place();openMenu(e.clientX,e.clientY);
 },{signal});
 document.addEventListener('pointerdown',e=>{if(e.target instanceof Node&&!tools.contains(e.target)&&!menu.contains(e.target)&&e.target!==resize)hideMenu();},{signal,capture:true});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.hidden){hideMenu();actions.focus({preventScroll:true});}},{signal});
 scroll.addEventListener('scroll',()=>{hideMenu();if(!dragging&&!resizeActive)place();},{signal,passive:true});
 const shell=preview.closest('.app-shell');const observer=shell?new MutationObserver(()=>{if(!options.valid()){hideMenu();tools.hidden=resize.hidden=true;}}):null;
 if(shell)observer?.observe(shell,{attributes:true,attributeFilter:['data-studio-surface','data-studio-visual','data-studio-home']});
 window.addEventListener('resize',()=>{hideMenu();place();},{signal});
 const mime='application/x-qingyue-doc-block';
 const end=()=>{dragging=null;drop=null;del=false;bin.hidden=marker.hidden=true;bin.classList.remove('active');};
 handle.ondragstart=e=>{
  if(!e.dataTransfer||!current||!options.valid()||options.editing()){e.preventDefault();return;}
  dragging=current;selectLine=Number(dragging.dataset.qyLine);
  e.dataTransfer.setData(mime,String(selectLine));e.dataTransfer.effectAllowed='move';hideMenu();options.clear();bin.hidden=false;
 };
 handle.ondragend=end;
 document.addEventListener('dragover',e=>{
  if(!dragging||!e.dataTransfer?.types.includes(mime))return;
  let target=hit(e.target);
  if(!target&&e.target instanceof Element&&preview.contains(e.target)){
   const sheet=e.target.closest('.studio-document-sheet');const all=[...elements.values()].filter(el=>!sheet||sheet.contains(el));target=all.find(el=>e.clientY<=el.getBoundingClientRect().bottom)??all.at(-1)??null;
  }
  const fragment=target?documentBlockFragment(preview,e.target instanceof Element?e.target:null):null;
  const geometry=fragment??target;
  const r=geometry?.getBoundingClientRect(),box=bin.getBoundingClientRect();
  del=e.clientX>=box.left&&e.clientX<=box.right&&e.clientY>=box.top&&e.clientY<=box.bottom;
  bin.classList.toggle('active',del);drop=null;marker.hidden=true;
  if(!del&&target&&r){
   const before=documentTableBoundary(target,geometry!,e.clientY);
   if(before===null){e.dataTransfer.dropEffect='none';return;}
   const area=regionOf(geometry),page=area.getBoundingClientRect(),style=getComputedStyle(area),contentWidth=basisWidth(geometry,true);
   const left=page.left+parseFloat(style.paddingLeft)*(page.width/Math.max(1,area.offsetWidth));
   const media=cardOf(dragging),width=media?.media?Math.max(media.width,minBlockPercent(basisWidth(target))):100,itemWidth=contentWidth*width/100;
   const available=contentWidth-itemWidth;
   const position=media?.media&&available>2?Math.min(100,Math.max(0,Math.round(100*(e.clientX-left-itemWidth/2)/available))):undefined;
   if(target!==dragging||position!==undefined){
    drop={target:Number(target.dataset.qyLine),before,position};
    marker.style.left=(left+(position??0)*available/100)+'px';marker.style.width=Math.max(24,itemWidth)+'px';marker.style.top=(before?r.top:r.bottom)+'px';marker.hidden=false;
   }
  }
  if(del||drop)e.preventDefault();
  e.dataTransfer.dropEffect=del||drop?'move':'none';
 },{signal,capture:true});
 document.addEventListener('drop',e=>{
  if(!dragging||e.dataTransfer?.getData(mime)!==String(selectLine))return;
  e.preventDefault();e.stopPropagation();const destination=drop,remove=del,line=selectLine;end();
  if(remove)perform({type:'delete',line});else if(destination)perform({type:'move',line,...destination});
 },{signal,capture:true});
 resize.onpointerdown=e=>{
  const el=current,c=cardOf(el);if(e.button!==0||!el||!c?.media||!options.valid()||options.editing())return;
  e.preventDefault();resize.setPointerCapture(e.pointerId);resizeActive=liveSizing=true;preview.dataset.studioBlockResizing='true';let width=c.width;
  const x=e.clientX,basis=basisWidth(el,true);
  const clean=()=>{resizeActive=liveSizing=false;delete preview.dataset.studioBlockResizing;resize.onpointermove=resize.onpointerup=resize.onpointercancel=resize.onlostpointercapture=null;};
  resize.onpointermove=event=>{const delta=event.clientX-x;if(Math.abs(delta)<2&&width===c.width)return;width=widthForDrag(c.width,basis,c.align,delta);applyWidth(el,width,c.align);place();};
  resize.onpointerup=()=>{clean();if(c.width!==width)perform({type:'style',line:c.line,width,align:c.align});};
  resize.onpointercancel=resize.onlostpointercapture=()=>{clean();applyWidth(el,c.width,c.align);place();};
 };
 resize.onkeydown=e=>{
  const el=current,c=cardOf(el);if(!c||(e.key!=='ArrowLeft'&&e.key!=='ArrowRight'))return;
  e.preventDefault();perform({type:'style',line:c.line,width:Math.max(minBlockPercent(basisWidth(el)),Math.min(100,Math.max(c.width,minBlockPercent(basisWidth(el)))+(e.key==='ArrowLeft'?-5:5))),align:c.align});
 };
 return ()=>{delete preview.dataset.studioBlockResizing;refreshGeometry.disconnect();observer?.disconnect();lifecycle.abort();[tools,menu,bin,marker,resize].forEach(el=>el.remove());};
}
