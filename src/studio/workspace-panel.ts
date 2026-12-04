import {WHITEBOARD_ASSETS} from './whiteboard-assets.mjs';
import type {StudioExample} from './rich-gallery';
import {MINDMAP_LAYOUTS} from '../creative/mindmap-data.mjs';
import {BLOCK_TEMPLATES,type DocumentTemplate} from './document-layout.mjs';
import type {AssetChoice} from './asset-library';
import {STUDIO_CHART_MIME,isStudioChart,type StudioChart} from './workspace-insert.mjs';

export type StudioPanel='charts'|'whiteboard'|'mindmap'|'assets'|'templates'|'ai';
const modules=[
 ['templates','模板','layout'],['charts','富图表','graph'],['whiteboard','白板','symbol-color'],['mindmap','思维导图','type-hierarchy'],
 ['assets','素材','file-media'],['ai','AI 创作',''],
] as const;
type DropPoint={x:number;y:number;target:Element};
const EXTRA_MIME='application/x-qingyue-studio-catalog';
const ASSET_MIME='application/x-qingyue-studio-asset';
type Options={captureReadingPosition?:()=>((()=>void)|undefined);cancelReadingPosition?:()=>void;ai?:(host:HTMLElement)=>()=>void;chart:(type:StudioChart,location?:DropPoint)=>void;chartWorkbench:()=>void;
 asset:(choice:AssetChoice,location:DropPoint,alive:()=>boolean)=>void;
 assets:(host:HTMLElement,drag:(e:DragEvent,choice:AssetChoice)=>void,end:()=>void)=>()=>void;
 example:(item:StudioExample,location?:DropPoint)=>void;
 snippet:(body:string,name:string,location?:DropPoint)=>void;
 useTemplate:(item:DocumentTemplate)=>void;
 mindmap:(layout:string,location?:DropPoint)=>void;
 whiteboard:(id?:string,location?:DropPoint)=>void;
 open:(panel:'whiteboard'|'mindmap'|'templates')=>void;clear:()=>void;
 drag:(x:number,y:number,target:Element,label:string)=>boolean;switchFromScene:()=>boolean;activeScene:()=>string|undefined};
export function mountStudioWorkspacePanel(shell:HTMLElement,rail:HTMLElement,workspace:HTMLElement,options:Options){
 const menu=document.createElement('div');menu.className='studio-module-switcher';menu.setAttribute('aria-label','创作模块');
 const pane=document.createElement('aside');
 for(const type of ['pointerdown','dragstart'])pane.addEventListener(type,()=>options.cancelReadingPosition?.(),{capture:true,passive:true});
 pane.id='studio-insert-panel';pane.className='studio-insert-panel';pane.hidden=true;pane.setAttribute('aria-label','插入模块');
 rail.querySelector('.studio-rail-main')!.prepend(menu);shell.append(pane);shell.dataset.studioPanel='closed';
 let selected:StudioPanel|null=null,dragging:StudioChart|null=null,draggingAsset:AssetChoice|null=null,cleanup:(()=>void)|null=null,serial=0;
 // Match the canvas color; place cards just below the last visible writing bar.
 // The paper itself scrolls independently inside the reserved left column.
 const documentScroll=workspace.querySelector<HTMLElement>('#preview-scroll');
 const writingBar=workspace.querySelector<HTMLElement>('#studio-visual-bar');
 const layoutBar=workspace.querySelector<HTMLElement>('#studio-authoring-layout');
 let measureFrame=0;
 function measureDock(){
  measureFrame=0;
  if(!selected||pane.hidden||!workspace.isConnected)return;
  const bounds=workspace.getBoundingClientRect(),isVisible=(el:HTMLElement|null)=>!!el?.getClientRects().length;
  const owner=isVisible(documentScroll)?documentScroll:workspace.querySelector<HTMLElement>('.editor-pane')||workspace;
  const visibleOwner=owner&&isVisible(owner)?owner:workspace;
  const surface=getComputedStyle(visibleOwner).backgroundColor;
  const fallback=getComputedStyle(workspace).backgroundColor;
  const transparent=(v:string)=>v==='transparent'||/^rgba\([^)]*,\s*0\)$/.test(v);
  const fill=transparent(surface)?fallback:surface;
  shell.style.setProperty('--studio-card-canvas-fill',transparent(fill)?'var(--surface)':fill);
  const top=Math.max(bounds.top,...[layoutBar,writingBar].filter(isVisible).map(bar=>bar!.getBoundingClientRect().bottom));
  const offset=Math.min(Math.max(0,bounds.height-180),Math.max(0,Math.round(top-bounds.top)));
  shell.style.setProperty('--studio-card-top',offset+'px');
 }
 const queueDockMeasure=()=>{if(!measureFrame)measureFrame=requestAnimationFrame(measureDock);};
 const dockResize=new ResizeObserver(queueDockMeasure);
 for(const element of [workspace,documentScroll,layoutBar,writingBar])if(element)dockResize.observe(element);
 const dockState=new MutationObserver(queueDockMeasure);
 dockState.observe(shell,{attributes:true,attributeFilter:['data-view','data-studio-visual','data-studio-page','data-studio-surface','data-document-kind','data-theme','data-empty','data-studio-home']});
 let extra:{name:string;apply:(location:DropPoint)=>void}|null=null;
 const end=()=>{dragging=null;draggingAsset=null;extra=null;options.clear();};
 const catalogDrag=(e:DragEvent,name:string,apply:(location:DropPoint)=>void)=>{
  if(!e.dataTransfer)return;end();extra={name,apply};e.dataTransfer.setData(EXTRA_MIME,'catalog');e.dataTransfer.effectAllowed='copy';
 };
 const modeKey='qingyue-studio-panel-presentation';
 const toggle=document.createElement('button');toggle.type='button';toggle.className='studio-rail-item studio-panel-presentation';
 toggle.id='studio-panel-presentation';toggle.setAttribute('aria-label','悬浮卡片模式');
 const label=document.createElement('span'),glyph=document.createElementNS('http://www.w3.org/2000/svg','svg');
 glyph.setAttribute('viewBox','0 0 24 24');glyph.setAttribute('width','21');glyph.setAttribute('height','21');
 glyph.setAttribute('fill','none');glyph.setAttribute('stroke','currentColor');glyph.setAttribute('stroke-width','1.5');glyph.setAttribute('stroke-linecap','round');glyph.setAttribute('stroke-linejoin','round');glyph.setAttribute('aria-hidden','true');
 toggle.append(glyph,label);
 let panelMode:HTMLButtonElement|null=null;
 const modeHint=(floating:boolean)=>floating?'切换为固定侧栏':'切换为悬浮卡片';
 const setMode=(mode:'fixed'|'floating',persist=false)=>{
  const floating=mode==='floating';
  shell.dataset.studioPanelMode=mode;
  toggle.setAttribute('aria-pressed',String(floating));
  toggle.title=floating?'当前：悬浮卡片。点击切换固定侧栏。':'当前：固定侧栏。点击切换悬浮卡片。';
  label.textContent=floating?'悬浮卡片':'固定侧栏';
  if(panelMode){panelMode.title=modeHint(floating);panelMode.setAttribute('aria-label',modeHint(floating));panelMode.dataset.currentMode=mode;}
  glyph.innerHTML=floating?'<rect x="7.5" y="3.5" width="12" height="14" rx="2.5"/><path d="M4.5 9v9a2.5 2.5 0 0 0 2.5 2.5h8.5"/>':'<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M14.5 5v14M8 9h3m-3 4h3"/>';
  if(persist){try{localStorage.setItem(modeKey,mode);}catch{}}
 };
 let preferredMode:'fixed'|'floating'='floating';
 try{if(localStorage.getItem(modeKey)==='fixed')preferredMode='fixed';}catch{}
 setMode(preferredMode);
 const switchMode=()=>{
  const restore=options.captureReadingPosition?.();
  end();
  const scrollers=[pane,...pane.querySelectorAll<HTMLElement>('.studio-asset-grid,.studio-gallery,.studio-ai-log')];
  const positions=scrollers.map(n=>[n.scrollTop,n.scrollLeft]);
  preferredMode=preferredMode==='floating'?'fixed':'floating';
  setMode(preferredMode,true);
  scrollers.forEach((n,i)=>{if(n.isConnected)n.scrollTo(positions[i][1],positions[i][0]);});
  restore?.();
 };
 toggle.onclick=switchMode;
 rail.querySelector('.studio-rail-bottom')?.append(toggle);

 const buttons=new Map<StudioPanel,HTMLButtonElement>();
 function set(panel:StudioPanel|null){
  if(panel===selected)return;
  const restore=options.captureReadingPosition?.();
  end();cleanup?.();cleanup=null;serial++;selected=panel;pane.hidden=!panel;
  shell.dataset.studioPanel=panel||'closed';pane.replaceChildren();panelMode=null;
  if(panel)queueDockMeasure();else{shell.style.removeProperty('--studio-card-top');shell.style.removeProperty('--studio-card-canvas-fill');}
  if(!toggle.isConnected)rail.querySelector('.studio-rail-bottom')?.append(toggle);
  setMode(preferredMode);
  for(const [key,button] of buttons)button.setAttribute('aria-expanded',String(key===panel));
  restore?.();
  if(!panel)return;
  pane.setAttribute('aria-label',modules.find(entry=>entry[0]===panel)![1]);
  if(panel==='ai'){
   const host=document.createElement('div');pane.append(host);
   cleanup=options.ai?.(host)??null;
   if(!options.ai)host.textContent='AI 创作暂不可用。';
   return;
  }
  const title=modules.find(entry=>entry[0]===panel)![1];
  pane.innerHTML='<header><h2></h2><button type="button" aria-label="收起模块"><i class="codicon codicon-close"></i></button></header>';
  pane.querySelector('h2')!.textContent=panel==='charts'?'图表市场':title;
  pane.querySelector('button')!.onclick=()=>{set(null);buttons.get(panel)?.focus({preventScroll:true});};
  {
   const panelActions=pane.querySelector('header')!;
   panelMode=document.createElement('button');panelMode.type='button';panelMode.className='studio-panel-mode-inline';
   const alternate=shell.dataset.studioPanelMode==='floating';
   panelMode.title=modeHint(alternate);panelMode.setAttribute('aria-label',modeHint(alternate));panelMode.dataset.currentMode=alternate?'floating':'fixed';
   panelMode.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M14 5v14m3-9h1m-1 4h1"/></svg>';
   panelMode.onclick=switchMode;panelActions.insertBefore(panelMode,panelActions.lastElementChild);
  }
  const hint=document.createElement('p');
  hint.textContent=panel==='charts'?'内置图表 · 无需下载。拖到段落边界插入。':panel==='assets'?'可编辑内容和图片都能拖到正文。':panel==='mindmap'?'选择布局开始绘制，也可拖入正文后再编辑。':panel==='whiteboard'?'新建画布，或拖动可编辑图解到正文。':'拖入当前文档，或用模板新建。';
  pane.append(hint);
  if(panel==='charts'){
   const workbench=document.createElement('button');
   workbench.type='button';workbench.className='studio-chart-workbench';workbench.id='studio-chart-workbench';
   workbench.innerHTML='<i class="codicon codicon-table" aria-hidden="true"></i><span>数据工作台</span>';
   workbench.title='从数据新建图表，或批量编辑已有组件';
   workbench.onclick=options.chartWorkbench;pane.append(workbench);
   const host=document.createElement('div');host.className='studio-chart-catalog';pane.append(host);
   void import('./chart-catalog').then(m=>{if(host.isConnected)m.mountChartCatalog(host,{
    openStarter:options.chart,openExample:options.example,endDrag:end,
    dragStarter:(event,type)=>{if(!event.dataTransfer)return;end();dragging=type;event.dataTransfer.setData(STUDIO_CHART_MIME,type);event.dataTransfer.effectAllowed='copy';},
    dragExample:(e,item)=>catalogDrag(e,item.title,point=>options.example(item,point)),
   });}).catch(()=>{host.textContent='无法加载图表库，请重新打开「富图表」。';});
  }else if(panel==='assets'){
   const tabs=document.createElement('div');tabs.className='studio-gallery-tabs studio-asset-type-tabs';tabs.setAttribute('role','group');tabs.setAttribute('aria-label','素材类型');
   const editable=document.createElement('button'),documentItems=document.createElement('button'),images=document.createElement('button');editable.type=documentItems.type=images.type='button';editable.textContent='图解';editable.title='可编辑图解';editable.setAttribute('aria-label','可编辑图解');documentItems.textContent='文档块';images.textContent='图片';
   const snippets=document.createElement('div'),boards=document.createElement('div'),host=document.createElement('div');snippets.className=boards.className='studio-sidebar-tiles';
   for(const item of WHITEBOARD_ASSETS){
    const card=document.createElement('button');card.type='button';card.draggable=true;card.dataset.studioBoardAsset=item.id;
    const title=document.createElement('strong'),hint=document.createElement('small');title.textContent=item.name;hint.textContent=item.description;card.append(title,hint);
    card.onclick=()=>options.whiteboard(item.id);card.ondragstart=e=>catalogDrag(e,item.name,point=>options.whiteboard(item.id,point));card.ondragend=end;boards.append(card);
   }
   const visible=(content:'boards'|'blocks'|'images')=>{end();editable.setAttribute('aria-pressed',String(content==='boards'));documentItems.setAttribute('aria-pressed',String(content==='blocks'));images.setAttribute('aria-pressed',String(content==='images'));host.hidden=content!=='images';snippets.hidden=content!=='blocks';boards.hidden=content!=='boards';};
   editable.onclick=()=>visible('boards');documentItems.onclick=()=>visible('blocks');images.onclick=()=>visible('images');tabs.append(editable,documentItems,images);pane.append(tabs,boards,snippets,host);visible('boards');
   for(const item of BLOCK_TEMPLATES){
    const card=document.createElement('button');card.type='button';card.draggable=true;card.dataset.studioSnippet=item.id;
    const title=document.createElement('strong'),hint=document.createElement('small');title.textContent=item.name;hint.textContent=item.description;card.append(title,hint);
    card.onclick=()=>options.snippet(item.body,item.name);card.ondragstart=e=>catalogDrag(e,item.name,point=>options.snippet(item.body,item.name,point));card.ondragend=end;snippets.append(card);
   }
   cleanup=options.assets(host,(event,choice)=>{
    if(!event.dataTransfer)return;
    end();draggingAsset=choice;event.dataTransfer.setData(ASSET_MIME,choice.kind+':'+choice.asset.id);event.dataTransfer.effectAllowed='copy';
   },end);
  }else if(panel==='templates'){
   const host=document.createElement('div');host.className='studio-sidebar-library';pane.append(host);
   void import('./template-studio').then(m=>{if(host.isConnected)m.mountTemplateSidebar(host,options.useTemplate,options.snippet,(e,body,name)=>catalogDrag(e,name,point=>options.snippet(body,name,point)),end,()=>options.open('templates'));}).catch(()=>{host.textContent='无法加载模板';});
  }else if(panel==='whiteboard'){
   const grid=document.createElement('div');grid.className='studio-sidebar-tiles';
   const blank=document.createElement('button');blank.textContent='＋ 新建空白白板';blank.type='button';blank.onclick=()=>options.whiteboard();grid.append(blank);
   for(const item of WHITEBOARD_ASSETS.slice(0,5)){
    const card=document.createElement('button');card.type='button';card.draggable=true;card.dataset.whiteboardPreset=item.id;
    const title=document.createElement('strong'),hint=document.createElement('small');title.textContent=item.name;hint.textContent=item.description;card.append(title,hint);
    card.onclick=()=>options.whiteboard(item.id);card.ondragstart=e=>catalogDrag(e,item.name,point=>options.whiteboard(item.id,point));card.ondragend=end;grid.append(card);
   }
   pane.append(grid);
  }else if(panel==='mindmap'){
   const grid=document.createElement('div');grid.className='studio-sidebar-tiles';
   const detail=['从中心向两侧展开','主题向右展开','主题向左展开','纵向组织层级','分层目录与分类','分析问题与原因','追踪横向里程碑','按垂直顺序排列'];
   for(const [i,[key,title]] of MINDMAP_LAYOUTS.entries()){
    const card=document.createElement('button');card.type='button';card.dataset.mindmapLayout=key;card.draggable=true;
    const name=document.createElement('strong'),desc=document.createElement('small');name.textContent=title;desc.textContent=detail[i];
    card.append(name,desc);card.onclick=()=>options.mindmap(key);card.ondragstart=e=>catalogDrag(e,title,point=>options.mindmap(key,point));card.ondragend=end;grid.append(card);
   }
   pane.append(grid);
  }
 }
 for(const [key,title,icon] of modules){
  const button=document.createElement('button');button.type='button';button.className='studio-rail-item';
  button.dataset.studioModule=key;button.setAttribute('aria-controls',pane.id);button.setAttribute('aria-expanded','false');
  const robot='<svg class="studio-robot-glyph" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="7" width="15" height="13" rx="4"/><path d="M12 4v3m-7.5 6H2.75m18.5 0H19.5M9.5 16.75h5"/><circle cx="12" cy="3" r="1"/><circle cx="9" cy="12" r=".7" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r=".7" fill="currentColor" stroke="none"/></svg>';
  button.innerHTML=(key==='ai'?robot:'<i aria-hidden="true" class="codicon codicon-'+icon+'"></i>')+'<span></span>';button.querySelector('span')!.textContent=title;
  button.onclick=()=>{
   if((key==='whiteboard'||key==='mindmap')&&options.activeScene()===key){
    if(options.switchFromScene())set(key);return;
   }
   if(['whiteboard','mindmap'].includes(options.activeScene()||'')&&!options.switchFromScene())return;
   set(selected===key?null:key);
  };menu.append(button);buttons.set(key,button);
 }
 const ownDrag=(event:DragEvent)=>!!event.dataTransfer&&(!!dragging&&event.dataTransfer.types.includes(STUDIO_CHART_MIME)||!!draggingAsset&&event.dataTransfer.types.includes(ASSET_MIME)||!!extra&&event.dataTransfer.types.includes(EXTRA_MIME));
 workspace.addEventListener('dragover',event=>{
  if(!ownDrag(event)||!(event.target instanceof Element)||!event.dataTransfer)return;
  event.preventDefault();event.stopPropagation();
  event.dataTransfer.dropEffect=options.drag(event.clientX,event.clientY,event.target,extra?'在此插入'+extra.name:draggingAsset?'在此插入素材':'在此插入图表')?'copy':'none';
 },true);
 workspace.addEventListener('dragleave',event=>{if(!(event.relatedTarget instanceof Node)||!workspace.contains(event.relatedTarget))options.clear();});
 workspace.addEventListener('drop',event=>{
  if(!ownDrag(event)||!event.dataTransfer||!(event.target instanceof Element))return;
  event.preventDefault();event.stopPropagation();
  const chart=event.dataTransfer.getData(STUDIO_CHART_MIME);
  const point={x:event.clientX,y:event.clientY,target:event.target},asset=draggingAsset,epoch=serial;
  if(extra&&event.dataTransfer.getData(EXTRA_MIME)==='catalog')extra.apply(point);
  else if(asset&&event.dataTransfer.getData(ASSET_MIME)===asset.kind+':'+asset.asset.id)options.asset(asset,point,()=>epoch===serial);
  else if(isStudioChart(chart)&&chart===dragging)options.chart(chart,point);
  end();
 },true);
 return {dragSnippet:(e:DragEvent,body:string,name:string)=>catalogDrag(e,name,point=>options.snippet(body,name,point)),endDrag:end,close:()=>set(null),open:(panel:StudioPanel)=>{if(selected!==panel)set(panel);},focus:()=>{if(selected)buttons.get(selected)?.focus({preventScroll:true});}};
}

