import {STUDIO_CHART_MIME,STUDIO_CHARTS,isStudioChart,type StudioChart} from './workspace-insert.mjs';

export type StudioPanel='charts'|'whiteboard'|'mindmap'|'assets'|'templates';
const modules=[
 ['charts','富图表','graph'],['whiteboard','白板','symbol-color'],['mindmap','思维导图','type-hierarchy'],
 ['assets','素材','file-media'],['templates','模板','layout'],
] as const;
type Options={chart:(type:StudioChart,location?:{x:number;y:number;target:Element})=>void;open:(panel:Exclude<StudioPanel,'charts'>)=>void;clear:()=>void;drag:(x:number,y:number,target:Element)=>boolean};
export function mountStudioWorkspacePanel(shell:HTMLElement,rail:HTMLElement,workspace:HTMLElement,options:Options){
 const menu=document.createElement('div');menu.className='studio-module-switcher';menu.setAttribute('aria-label','创作模块');
 const pane=document.createElement('aside');pane.id='studio-insert-panel';pane.className='studio-insert-panel';pane.hidden=true;pane.setAttribute('aria-label','插入模块');
 rail.querySelector('.studio-rail-main')!.prepend(menu);shell.append(pane);
 let selected:StudioPanel|null=null,dragging:StudioChart|null=null;
 const buttons=new Map<StudioPanel,HTMLButtonElement>();
 function set(panel:StudioPanel|null){
  if(panel===selected)return;
  options.clear();dragging=null;selected=panel;pane.hidden=!panel;
  shell.dataset.studioPanel=panel||'closed';pane.replaceChildren();
  for(const [key,button] of buttons)button.setAttribute('aria-expanded',String(key===panel));
  if(!panel)return;
  const title=modules.find(entry=>entry[0]===panel)![1];
  pane.innerHTML='<header><h2></h2><button type="button" aria-label="收起模块"><i class="codicon codicon-close"></i></button></header>';
  pane.querySelector('h2')!.textContent=title;
  pane.querySelector('button')!.onclick=()=>{set(null);buttons.get(panel)?.focus({preventScroll:true});};
  const hint=document.createElement('p');
  hint.textContent=panel==='charts'?'拖到段落边界，或点击卡片在光标附近插入。':'切换模块不会离开当前文档。';
  pane.append(hint);
  if(panel==='charts'){
   const grid=document.createElement('div');grid.className='studio-insert-grid';
   for(const [type,name,desc] of STUDIO_CHARTS){
    const card=document.createElement('button');card.type='button';card.draggable=true;card.dataset.studioChartInsert=type;
    const thumb=document.createElement('span');thumb.className='studio-insert-thumb';
    const plots:Record<StudioChart,string>={
      bar:'<path d="M10 34V24h10v10m9 0V16h10v18m9 0V8h10v26" fill="currentColor"/>',
      line:'<path d="M7 32l16-13 13 5 19-17" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
      donut:'<circle cx="34" cy="21" r="13" fill="none" stroke="currentColor" stroke-opacity=".24" stroke-width="8"/><path d="M34 8a13 13 0 1 1-7 24" fill="none" stroke="currentColor" stroke-width="8"/>',
      scatter:'<path d="M10 32h48m-48 0V7" fill="none" stroke="currentColor" stroke-opacity=".2"/><circle cx="18" cy="26" r="3"/><circle cx="28" cy="19" r="3"/><circle cx="34" cy="24" r="3"/><circle cx="42" cy="11" r="3"/><circle cx="53" cy="9" r="3"/>',
      area:'<path d="M9 34V27l14-7 11 3 21-14v25z" opacity=".44"/><path d="m9 27 14-7 11 3 21-14" fill="none" stroke="currentColor" stroke-width="2"/>',
      pie:'<path d="M32 7a14 14 0 1 0 14 14H32z" opacity=".55"/><path d="M35 5a14 14 0 0 1 14 14H35z"/>',
    };
    thumb.innerHTML='<svg focusable="false" viewBox="0 0 68 42" width="68" height="42" fill="currentColor">'+plots[type]+'</svg>';thumb.setAttribute('aria-hidden','true');
    const label=document.createElement('strong');label.textContent=name;const detail=document.createElement('small');detail.textContent=desc;
    card.append(thumb,label,detail);grid.append(card);
    card.onclick=()=>options.chart(type);
    card.ondragstart=event=>{if(!event.dataTransfer)return;dragging=type;event.dataTransfer.setData(STUDIO_CHART_MIME,type);event.dataTransfer.effectAllowed='copy';};
    card.ondragend=()=>{dragging=null;options.clear();};
   }
   pane.append(grid);
  }else{
   const action=document.createElement('button');action.type='button';action.className='button ghost';
   action.textContent={whiteboard:'打开白板编辑器',mindmap:'打开导图编辑器',assets:'管理素材库',templates:'查看完整模板'}[panel];
   action.onclick=()=>options.open(panel);pane.append(action);
  }
 }
 for(const [key,title,icon] of modules){
  const button=document.createElement('button');button.type='button';button.className='studio-rail-item';
  button.dataset.studioModule=key;button.setAttribute('aria-controls',pane.id);button.setAttribute('aria-expanded','false');
  button.innerHTML='<i aria-hidden="true" class="codicon codicon-'+icon+'"></i><span></span>';button.querySelector('span')!.textContent=title;
  button.onclick=()=>set(selected===key?null:key);menu.append(button);buttons.set(key,button);
 }
 const ownDrag=(event:DragEvent)=>!!dragging&&event.dataTransfer?.types.includes(STUDIO_CHART_MIME);
 workspace.addEventListener('dragover',event=>{
  if(!ownDrag(event)||!(event.target instanceof Element)||!event.dataTransfer)return;
  event.preventDefault();event.stopPropagation();
  event.dataTransfer.dropEffect=options.drag(event.clientX,event.clientY,event.target)?'copy':'none';
 },true);
 workspace.addEventListener('dragleave',event=>{if(!(event.relatedTarget instanceof Node)||!workspace.contains(event.relatedTarget))options.clear();});
 workspace.addEventListener('drop',event=>{
  if(!ownDrag(event)||!event.dataTransfer||!(event.target instanceof Element))return;
  event.preventDefault();event.stopPropagation();
  const chart=event.dataTransfer.getData(STUDIO_CHART_MIME);
  if(isStudioChart(chart)&&chart===dragging)options.chart(chart,{x:event.clientX,y:event.clientY,target:event.target});
  dragging=null;options.clear();
 },true);
 return {close:()=>set(null),focus:()=>{if(selected)buttons.get(selected)?.focus({preventScroll:true});}};
}

