import {PUBLICATION_PRESETS,normalizePublication,publicationGeometry} from '../../electron/studio-publication.mjs';
import {planPhysicalSheets,type PagePreferences,type PhysicalBlock} from './pagination-plan.mjs';

export const publicationForPage=(settings:PagePreferences)=>normalizePublication({...PUBLICATION_PRESETS.minimal,...settings,title:'页面排版',pageNumbers:false});
export const geometryForPage=(settings:PagePreferences)=>publicationGeometry(publicationForPage(settings));

type TableState={rows:HTMLTableRowElement[];body:HTMLTableSectionElement;parts:HTMLTableElement[];cols:HTMLTableColElement;width:number};
const splitTables=new WeakMap<HTMLTableElement,TableState>();
const sourceTableOf=new WeakMap<HTMLElement,HTMLTableElement>();
const markerClass='studio-page-break',sheetClass='studio-document-sheet',bodyClass='studio-document-sheet-body';
function makeSheet(){
 const section=document.createElement('section'),body=document.createElement('div');
 section.className=sheetClass;body.className=bodyClass;section.append(body);return {section,body};
}
function mountedChildren(root:HTMLElement){
 return [...root.children].flatMap(node=>{
  if(!(node instanceof HTMLElement)||node.classList.contains('qy-rich-export'))return [];
  if(node.classList.contains(sheetClass))return [...(node.firstElementChild?.children??[])].filter((item):item is HTMLElement=>item instanceof HTMLElement);
  return [node];
 });
}
export function documentFlowBlocks(root:HTMLElement):HTMLElement[]{
 return mountedChildren(root).filter(node=>!sourceTableOf.has(node));
}
/** Table rows including continuation bodies, but not cloned repeated headers. */
export function documentTableRows(root:HTMLElement,line:number){
 const table=root.querySelector<HTMLTableElement>('table[data-qy-line="'+line+'"]');
 if(!table)return [];
 const state=splitTables.get(table);
 return state?[...(table.tHead?.rows??[]),...state.rows]:[...table.rows];
}
/** Canonical unsplit snapshot for HTML and DOCX; PDF takes the visual sections. */
export function cloneDocumentFlowBlocks(root:HTMLElement):HTMLElement[]{
 return documentFlowBlocks(root).map(node=>{
  const copy=node.cloneNode(true) as HTMLElement;
  const state=node instanceof HTMLTableElement?splitTables.get(node):undefined;
  if(state&&copy instanceof HTMLTableElement){
   copy.querySelector(':scope > colgroup.studio-table-columns')?.remove();
   copy.tBodies[0]?.replaceChildren(...state.rows.map(row=>row.cloneNode(true)));
   copy.style.removeProperty('table-layout');
  }
  return copy;
 });
}
export function documentBlockAt(root:HTMLElement,target:Element|null){
 for(let node=target;node&&node!==root;node=node.parentElement){
  if(node instanceof HTMLElement&&(node.parentElement===root||node.parentElement?.classList.contains(bodyClass))){
   const candidate=sourceTableOf.get(node)??node;
   if(candidate.dataset.qyLine)return candidate;
  }
 }
 return null;
}
export function documentBlockFragment(root:HTMLElement,target:Element|null){
 const table=target?.closest<HTMLElement>('.studio-table-continuation');
 return table&&root.contains(table)?table:null;
}
/** Components can surround a table, but cannot split its one Markdown block.
 * First fragment exposes the leading boundary, last fragment the trailing one.
 */
export function documentTableBoundary(block:HTMLElement,fragment:HTMLElement,y:number){
 const box=fragment.getBoundingClientRect(),before=y<box.top+box.height/2;
 const state=block instanceof HTMLTableElement?splitTables.get(block):undefined;
 if(!state)return before;
 if(fragment===block&&before)return true;
 if(fragment===state.parts.at(-1)&&!before)return false;
 return null;
}
export function documentBlockArea(root:HTMLElement,block?:HTMLElement|null){
 return block?.parentElement?.classList.contains(bodyClass)?block.parentElement:root;
}
function unsplit(table:HTMLTableElement){
 const state=splitTables.get(table);if(!state)return;
 state.body.append(...state.rows);state.cols.remove();table.style.removeProperty('table-layout');
 for(const part of state.parts)part.remove();
 splitTables.delete(table);
}
function verticalMargin(node:HTMLElement){
 const css=getComputedStyle(node);return (parseFloat(css.marginTop)||0)+(parseFloat(css.marginBottom)||0);
}
function splitCandidate(node:HTMLElement){
 if(!(node instanceof HTMLTableElement)||!node.dataset.qyLine||!node.tHead||node.tBodies.length!==1||node.tFoot||node.caption)return false;
 const head=[...node.tHead.rows],columns=head[0]?.cells.length||0;
 return head.length===1&&columns>0&&[...head,...node.tBodies[0].rows].every(row=>row.cells.length===columns&&[...row.cells].every(cell=>cell.rowSpan===1&&cell.colSpan===1));
}
function tableColumns(table:HTMLTableElement,scale:number){
 const colgroup=document.createElement('colgroup');colgroup.className='studio-table-columns';
 for(const cell of table.tHead!.rows[0].cells){
  const col=document.createElement('col');col.style.width=(cell.getBoundingClientRect().width/scale).toFixed(3)+'px';colgroup.append(col);
 }
 return colgroup;
}
/** A display-only duplicate header; strip editing/selection/interactive clones. */
function copyHeader(table:HTMLTableElement){
 const head=table.tHead!.cloneNode(true) as HTMLTableSectionElement;
 head.classList.add('studio-table-repeated-header');
 head.querySelectorAll('.studio-visual-trigger,.studio-visual-editor,.qy-rich-export').forEach(node=>node.remove());
 head.querySelectorAll('[id],[tabindex],[data-studio-visual-target],[data-qy-line],[contenteditable]').forEach(node=>{
  for(const key of ['id','tabindex','data-studio-visual-target','data-qy-line','contenteditable'])node.removeAttribute(key);
 });
 head.querySelectorAll('.studio-visual-editable,.studio-visual-active').forEach(node=>node.classList.remove('studio-visual-editable','studio-visual-active'));
 head.querySelectorAll('a,input,button,select,textarea').forEach(node=>node.setAttribute('tabindex','-1'));
 return head;
}

export function mountDocumentPagination(root:HTMLElement,scroll:HTMLElement,settings:()=>PagePreferences,editing:()=>boolean,updated:(count:number,overflow:boolean,nodesMoved:boolean)=>void){
 const observed=new Set<HTMLElement>();let frame=0,active=true,delayed=false;
 let signature='',lastNodes:HTMLElement[]=[];
 const observer=new ResizeObserver(()=>schedule());
 observer.observe(scroll);
 function synchronizeObservers(nodes:HTMLElement[]){
  const next=new Set(nodes);
  for(const node of observed)if(!next.has(node)){observer.unobserve(node);observed.delete(node);}
  for(const node of next)if(!observed.has(node)){observer.observe(node);observed.add(node);}
 }
 function captureViewportAnchor(){
  const viewport=scroll.getBoundingClientRect(),guide=viewport.top+viewport.height*.5;
  let crossing:{node:HTMLElement;y:number}|undefined,nearest:typeof crossing,distance=Infinity;
  for(const block of mountedChildren(root)){
   if(block.classList.contains(markerClass))continue;
   const bounds=block.getBoundingClientRect();
   if(bounds.top>=viewport.bottom)break;
   if(bounds.bottom<=viewport.top||!bounds.height)continue;
   const candidates=block instanceof HTMLTableElement&&block.tBodies[0]?.rows.length?[...block.tBodies[0].rows]:[block];
   for(const node of candidates){
    const rect=node.getBoundingClientRect();
    if(rect.top>=viewport.bottom)break;
    if(rect.bottom<=viewport.top||!rect.height)continue;
    const anchor={node,y:rect.top-viewport.top};
    if(rect.top<viewport.top)crossing??=anchor;
    else{const reference=node instanceof HTMLTableRowElement?(rect.top+rect.bottom)*.5:rect.top;const next=Math.abs(reference-guide);if(next<distance){nearest=anchor;distance=next;}}
   }
  }
  return nearest??crossing;
 }
 function layout(force=false){
  if(!active)return;
  if((editing()||root.dataset.studioBlockResizing==='true')&&!force){delayed=true;return;}
  delayed=false;
  const config=settings(),g=geometryForPage(config),mm=96/25.4;
  // Capture the position before a scale change alters every visible block.
  const hasSheets=!!root.querySelector(':scope > .'+sheetClass);
  const properties=[
   ['width',g.widthMm+'mm'],['height',g.heightMm+'mm'],['body',g.contentWidthMm+'mm'],['margin',config.marginMm+'mm'],
   ['zoom',String(Math.min(1,Math.max(.15,Math.floor(Math.max(1,scroll.clientWidth-28)/(g.widthMm*mm)*1000)/1000)))],
  ] as const;
  const geometryChanged=properties.some(([key,value])=>root.style.getPropertyValue('--qy-sheet-'+key)!==value);
  let anchor=hasSheets&&geometryChanged?captureViewportAnchor():undefined;
  for(const [key,value] of properties)if(root.style.getPropertyValue('--qy-sheet-'+key)!==value)root.style.setProperty('--qy-sheet-'+key,value);
  const nodes=documentFlowBlocks(root);
  let moveNodes=!hasSheets;
  if(!hasSheets){
   const stage=makeSheet();
   stage.body.append(...nodes.filter(n=>!n.classList.contains(markerClass)));root.prepend(stage.section);
  }
  const scale=root.offsetWidth>0?root.getBoundingClientRect().width/root.offsetWidth:1;
  const pxScale=scale>0?scale:1;
  const contentWidth=g.contentWidthMm*mm;
  const budget=g.contentHeightMm*mm-5;
  const measure=nodes.map((node):PhysicalBlock=>{
   const margins=verticalMargin(node);
   if(node.classList.contains(markerClass))return {height:0,break:true};
   const heading=/^H[1-6]$/.test(node.tagName);
   const table=node instanceof HTMLTableElement?node:null;
   let state=table?splitTables.get(table):undefined;
   if(table&&state&&state.width!==contentWidth){unsplit(table);state=undefined;moveNodes=true;}
   const natural=node.getBoundingClientRect().height/pxScale+margins;
   if(table&&(state||splitCandidate(table))&&table.tBodies[0]){
    const rows=state?.rows??[...table.tBodies[0].rows];
    // Pixel rounding at sub-1 zoom can change a row's fractional height when
    // it moves across sheets. Reserve whole CSS pixels at page boundaries.
    const heights=rows.map(row=>Math.ceil(row.getBoundingClientRect().height/pxScale));
    const sum=heights.reduce((a,b)=>a+b,0);
    const displayedSum=state?[...table.tBodies[0].rows].reduce((size,row)=>size+row.getBoundingClientRect().height/pxScale,0):sum;
    const overhead=Math.ceil(Math.max(margins,natural-displayedSum));
    return {height:sum+overhead,table:{overhead,rows:heights}};
   }
   return {height:Math.ceil(natural),heading};
  });
  const plan=planPhysicalSheets(measure,budget),nextSignature=JSON.stringify(plan),overflow=plan.some(item=>item.overflow);
  const nodesMoved=moveNodes||signature!==nextSignature||nodes.length!==lastNodes.length||nodes.some((node,i)=>node!==lastNodes[i]);
  if(nodesMoved){
   if(hasSheets&&!anchor)anchor=captureViewportAnchor();
   const oldSheets=[...root.querySelectorAll<HTMLElement>(':scope > .'+sheetClass)];
   const parts=new Map<number,Map<number,HTMLTableElement>>();
   // Measure all new col widths before mutating any rows, then keep the
   // actual row nodes so listeners, cell editors and source targets follow them.
   const ranges=new Map<number,Array<{from:number;to:number}>>();
   for(const item of plan)for(const entry of item.entries)if(entry.from!==undefined&&entry.to!==undefined){
    const list=ranges.get(entry.index)??[];list.push({from:entry.from,to:entry.to});ranges.set(entry.index,list);
   }
   const newColumns=new Map<number,HTMLTableColElement>();
   for(const [index,range] of ranges){
    const table=nodes[index] as HTMLTableElement;
    if(range.length>1&&!splitTables.has(table))newColumns.set(index,tableColumns(table,pxScale));
   }
   for(const [index,node] of nodes.entries()){
    if(!(node instanceof HTMLTableElement))continue;
    const sub=ranges.get(index);
    if(!sub||sub.length<2){unsplit(node);continue;}
    const current=splitTables.get(node);
    const body=current?.body??node.tBodies[0];
    const rows=current?.rows??[...body.rows];
    const cols=current?.cols??newColumns.get(index)!;
    if(current){for(const part of current.parts)part.remove();}
    else{node.prepend(cols);node.style.tableLayout='fixed';}
    const state={rows,body,parts:[] as HTMLTableElement[],cols,width:contentWidth};
    const lookup=new Map<number,HTMLTableElement>();parts.set(index,lookup);
    for(const {from,to} of sub){
     if(from===0){body.replaceChildren(...rows.slice(from,to));lookup.set(from,node);continue;}
     const part=node.cloneNode(false) as HTMLTableElement;
     part.removeAttribute('id');part.removeAttribute('data-qy-line');
     part.classList.add('studio-table-continuation');part.dataset.qyTableLine=node.dataset.qyLine;
     part.append(cols.cloneNode(true),copyHeader(node));
     part.createTBody().append(...rows.slice(from,to));
     lookup.set(from,part);sourceTableOf.set(part,node);state.parts.push(part);
    }
    splitTables.set(node,state);
   }
   const next=document.createDocumentFragment();
   for(const [i,item] of plan.entries()){
    const {section,body}=makeSheet();
    for(const entry of item.entries)body.append(parts.get(entry.index)?.get(entry.from??0)??nodes[entry.index]);
    section.dataset.overflow=String(item.overflow);
    const label='第 '+(i+1)+' 页'+(item.overflow?' · 内容超过一张纸':'');
    section.dataset.pageLabel=label;section.setAttribute('aria-label',label);
    if(!item.entries.length)section.dataset.emptySheet='true';
    next.append(section);
    if(item.breakAfter!==undefined)next.append(nodes[item.breakAfter]);
   }
   oldSheets.forEach(sheet=>sheet.remove());root.prepend(next);
   signature=nextSignature;lastNodes=nodes;
  }
  if(anchor?.node.isConnected&&root.contains(anchor.node)){
   const top=scroll.scrollTop+anchor.node.getBoundingClientRect().top-scroll.getBoundingClientRect().top-anchor.y;
   scroll.scrollTo({top,behavior:'instant'});
  }
  synchronizeObservers(mountedChildren(root).filter(node=>!node.classList.contains(markerClass)));
  updated(plan.length,overflow,nodesMoved);
 }
 function schedule(){if(active&&!frame)frame=requestAnimationFrame(()=>{frame=0;layout();});}
 function edited(){if(delayed)schedule();}
 root.addEventListener('focusout',edited);
 void document.fonts.ready.then(schedule);
 layout();
 return {schedule,layout,dispose(){
  active=false;cancelAnimationFrame(frame);observer.disconnect();root.removeEventListener('focusout',edited);
  const nodes=documentFlowBlocks(root);nodes.forEach(node=>{if(node instanceof HTMLTableElement)unsplit(node);});
  root.querySelectorAll(':scope > .'+sheetClass).forEach(sheet=>sheet.remove());root.prepend(...nodes);
  for(const property of ['width','height','body','margin','zoom'])root.style.removeProperty('--qy-sheet-'+property);
 }};
}
