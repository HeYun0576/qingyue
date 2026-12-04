import examples from './rich-examples.json';
import {chartPreview} from './chart-catalog-preview';
import {STUDIO_CHARTS,type StudioChart} from './workspace-insert.mjs';
import type {StudioExample} from './rich-gallery';
import './chart-catalog.css';

const favoriteKey='qingyue-studio-chart-favorites-v1';
const exampleIds=new Set(examples.map(item=>item.id));
const favoriteIcon='<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"><path d="m12 3.5 2.55 5.2 5.75.83-4.15 4.08.98 5.74L12 16.65l-5.13 2.7.98-5.74L3.7 9.53l5.75-.83z"/></svg>';
type ChartCatalogActions={
 initialAll?:boolean;includeStarters?:boolean;
 openStarter:(id:StudioChart)=>void;
 dragStarter:(e:DragEvent,id:StudioChart)=>void;
 openExample:(item:StudioExample)=>void;
 dragExample:(e:DragEvent,item:StudioExample)=>void;
 endDrag:()=>void;
};
type Tile={id:string;title:string;description:string;activate:()=>void;onDrag:(e:DragEvent)=>void;starter?:boolean};

export function mountChartCatalog(host:HTMLElement,actions:ChartCatalogActions){
 const favorites=new Set<string>();
 try{
  const saved:unknown=JSON.parse(localStorage.getItem(favoriteKey)??'[]');
  if(Array.isArray(saved)) for(const id of saved)if(typeof id==='string'&&exampleIds.has(id))favorites.add(id);
 }catch{/* Unavailable or outdated storage should not hide the chart catalog. */}
 const favoriteItems=()=>examples.filter(item=>favorites.has(item.id));
 const nav=document.createElement('div');nav.className='studio-gallery-tabs studio-chart-tabs';nav.setAttribute('role','group');nav.setAttribute('aria-label','图表面板');
 const quick=document.createElement('button'),all=document.createElement('button');quick.type=all.type='button';quick.textContent='常用图表';all.textContent='全部图表';nav.append(quick,all);
 const filters=document.createElement('div');filters.className='studio-chart-filters';
 const filter=document.createElement('select');filter.setAttribute('aria-label','图表分类');
 const search=document.createElement('input');search.type='search';search.placeholder='搜索图表';search.setAttribute('aria-label','搜索图表');
 for(const group of ['全部',...new Set(examples.map(x=>x.group))]){const opt=document.createElement('option');opt.value=opt.textContent=group;filter.append(opt);}
 filters.append(search,filter);
 const summary=document.createElement('div');summary.className='studio-chart-summary';summary.setAttribute('role','status');
 const body=document.createElement('div');body.className='studio-chart-catalog-body';
 host.append(nav,filters,summary,body);

 let showAll=actions.initialAll??false;
 function switchTo(next:boolean){
  if(showAll===next)return;
  actions.endDrag();showAll=next;render();
 }
 function updateStars(){
  for(const button of host.querySelectorAll<HTMLButtonElement>('[data-chart-favorite]')){
   const title=button.dataset.chartTitle!,isSaved=favorites.has(button.dataset.chartFavorite!);
   const label=(isSaved?'取消收藏：':'收藏：')+title;
   button.title=label;button.setAttribute('aria-label',label);button.setAttribute('aria-pressed',String(isSaved));
  }
  if(showAll)summary.textContent=summary.dataset.count+' 种图表 · 已收藏 '+favorites.size+' 项';
 }
 function tile(item:Tile){
  const card=document.createElement('article');card.className='studio-chart-tile';
  const button=document.createElement('button');button.type='button';button.className='studio-chart-select';button.draggable=true;button.title=item.title;
  if(item.starter)button.dataset.studioChartInsert=item.id;
  else button.dataset.studioExample=item.id;
  const thumb=document.createElement('span');thumb.className='studio-chart-thumbnail';thumb.innerHTML=chartPreview(item.id);
  const label=document.createElement('strong');label.textContent=item.title;
  const desc=document.createElement('small');desc.textContent=item.description;
  button.append(thumb,label,desc);button.onclick=item.activate;button.ondragstart=item.onDrag;button.ondragend=actions.endDrag;
  card.append(button);
  if(!item.starter){
   const star=document.createElement('button');star.type='button';star.className='studio-chart-star';star.dataset.chartFavorite=item.id;star.dataset.chartTitle=item.title;star.innerHTML=favoriteIcon;
   star.onclick=()=>{
    const remove=favorites.has(item.id);if(remove)favorites.delete(item.id);else favorites.add(item.id);
    try{localStorage.setItem(favoriteKey,JSON.stringify([...favorites]));}catch{/* Keep the choice for this panel if storage is blocked. */}
    if(showAll)updateStars();
    else{render();(host.querySelector<HTMLButtonElement>('[data-chart-favorite]')??all).focus({preventScroll:true});}
   };
   star.ondragstart=e=>e.preventDefault();
   card.append(star);
  }
  return card;
 }
 const fromExample=(item:StudioExample):Tile=>({id:item.id,title:item.title,description:item.group,activate:()=>actions.openExample(item),onDrag:e=>actions.dragExample(e,item)});
 const starterTiles=()=>STUDIO_CHARTS.map(([id,title,description])=>({id,title,description,activate:()=>actions.openStarter(id),onDrag:(e:DragEvent)=>actions.dragStarter(e,id),starter:true}));
 function grid(items:Tile[]){
  const list=document.createElement('div');list.className='studio-chart-card-grid';list.append(...items.map(tile));return list;
 }
 function heading(text:string){
  const node=document.createElement('h3');node.className='studio-chart-group-heading';node.textContent=text;return node;
 }
 function empty(text:string){
  const node=document.createElement('p');node.className='studio-chart-empty';node.textContent=text;return node;
 }
 function render(){
  quick.setAttribute('aria-pressed',String(!showAll));all.setAttribute('aria-pressed',String(showAll));filters.hidden=!showAll;
  if(showAll){
   const terms=search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
   const selected=filter.value;
   const result=examples.filter(item=>(selected==='全部'||item.group===selected)&&terms.every(t=>(item.title+' '+item.group+' '+item.kind).toLocaleLowerCase().includes(t)));
   summary.dataset.count=String(result.length);
   body.replaceChildren(result.length?grid(result.map(fromExample)):empty('未找到符合条件的图表。试试缩短搜索词或改选分类。'));
  }else{
   const saved=favoriteItems();
   summary.textContent=saved.length?'已收藏 '+saved.length+' 项 · 可直接拖入正文':'拖入正文，或点击卡片配置后插入';
   const parts:HTMLElement[]=[];
   if(saved.length)parts.push(heading('我的收藏'),grid(saved.map(fromExample)));
   else{
    const prompt=empty('在「全部图表」点 ☆，收藏后可从这里拖入正文。');
    const link=document.createElement('button');link.type='button';link.className='studio-chart-inline-link';link.textContent='浏览全部图表';link.onclick=()=>{switchTo(true);search.focus();};prompt.append(link);parts.push(prompt);
   }
   if(actions.includeStarters!==false)parts.push(heading('从 CSV / Excel 建图'),grid(starterTiles()));
   body.replaceChildren(...parts);
  }
  updateStars();
 }
 quick.onclick=()=>switchTo(false);all.onclick=()=>switchTo(true);filter.onchange=search.oninput=render;
 render();
}
