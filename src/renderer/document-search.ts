import {findLiteral,MAX_SEARCH_MATCHES,type SearchMatch} from '../../electron/search-core.mjs';

// Range highlights are paint-only: no mark nodes are injected into Markdown, links, Office, or exports.
type HighlightInstance = {priority:number};
type HighlightRegistry = {set(name:string,value:HighlightInstance):void;delete(name:string):void};
const registry=()=> (CSS as unknown as {highlights:HighlightRegistry}).highlights;
const HighlightCtor=()=> (window as unknown as {Highlight:new (...ranges:Range[])=>HighlightInstance}).Highlight;
let paintedRanges:RangeHit[]|null=null;
const excluded='script,style,button,input,textarea,select,option,[hidden],.header-anchor,.copy-code,.katex-mathml,.qy-chart-canvas,svg,.qy-rich-export,.studio-table-repeated-header,pre code.language-mermaid,pre code.language-echarts,pre code.language-graph,pre code.language-svg,pre code.language-dashboard,pre code.language-qingyue-ui';
const block='p,li,td,th,pre,h1,h2,h3,h4,h5,h6,blockquote,div,section,figcaption,dt,dd,summary,article';
type Segment={node:Text;start:number;end:number};
export type RangeHit={range:Range;line:number|null};
export function findRendered(root:HTMLElement,query:string,matchCase=false):{matches:RangeHit[];truncated:boolean}{
  const matches:RangeHit[]=[];
  if(!query)return {matches,truncated:false};
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  let group:Element|null=null,segments:Segment[]=[],parts:string[]=[],length=0,truncated=false;
  function flush(){
    if(!segments.length)return;
    const found=findLiteral(parts.join(''),query,matchCase,MAX_SEARCH_MATCHES-matches.length);
    let cursor=0;
    for(const hit of found.matches){
      while(cursor<segments.length-1&&segments[cursor].end<=hit.start)cursor++;
      const first=segments[cursor];let lastIndex=cursor;
      while(lastIndex<segments.length-1&&segments[lastIndex].end<hit.end)lastIndex++;
      const last=segments[lastIndex];
      const range=document.createRange();range.setStart(first.node,hit.start-first.start);range.setEnd(last.node,hit.end-last.start);
      const mapped=first.node.parentElement?.closest<HTMLElement>('[data-qy-line]')?.dataset.qyLine;
      matches.push({range,line:mapped?Number(mapped):null});
    }
    truncated ||= found.truncated;
    group=null;segments=[];parts=[];length=0;
  }
  let node:Node|null;
  while((node=walker.nextNode())){
    const text=node as Text,parent=text.parentElement;
    if(!text.data||!parent||parent.closest(excluded))continue;
    if(parent.closest('details:not([open])')&&!parent.closest('summary'))continue;
    const next=parent.closest(block)||root;
    if(group!==next){flush();if(matches.length>=MAX_SEARCH_MATCHES){truncated=true;break;}group=next;}
    const prev=segments.at(-1)?.node;
    // Do not concatenate text across visible line breaks within the same block.
    if(prev){
      // A cheap sibling test handles the common <br> case, without cloning document content.
      if(prev.parentNode===text.parentNode){
        let sibling=prev.nextSibling;
        while(sibling&&sibling!==text){if(sibling instanceof HTMLBRElement){flush();group=next;break;}sibling=sibling.nextSibling;}
      }
    }
    segments.push({node:text,start:length,end:length+text.data.length});parts.push(text.data);length+=text.data.length;
  }
  if(!truncated&&matches.length<MAX_SEARCH_MATCHES)flush();
  return {matches,truncated};
}
export function clearRenderedHighlights(){
  const r=registry();if(!r)return;
  r.delete('qy-search-match');r.delete('qy-search-current');paintedRanges=null;
}
export function paintRenderedHighlights(matches:RangeHit[],active=-1){
  const r=registry(),Ctor=HighlightCtor();
  if(!r||!Ctor)return;
  r.delete('qy-search-current');
  if(paintedRanges!==matches){
    r.delete('qy-search-match');
    if(matches.length)r.set('qy-search-match',new Ctor(...matches.map(m=>m.range)));
    paintedRanges=matches;
  }
  if(active>=0&&matches[active]){
    const current=new Ctor(matches[active].range);current.priority=1;r.set('qy-search-current',current);
  }
}
export function revealRenderedHit(hit:RangeHit,scroll:HTMLElement){
  const rect=hit.range.getBoundingClientRect(),view=scroll.getBoundingClientRect();
  if(rect.width===0&&rect.height===0)return;
  if(rect.top<view.top+64||rect.bottom>view.bottom-36)scroll.scrollTop+=rect.top-view.top-scroll.clientHeight*.36;
  if(rect.left<view.left+12||rect.right>view.right-12)scroll.scrollLeft+=rect.left-view.left-scroll.clientWidth*.25;
}
export function appendHighlightedText(root:HTMLElement,value:string,query:string,matchCase:boolean){
  const {matches}=findLiteral(value,query,matchCase,200);
  let cursor=0;
  for(const hit of matches){
    root.append(document.createTextNode(value.slice(cursor,hit.start)));
    const mark=document.createElement('mark');mark.className='qy-project-hit';mark.textContent=value.slice(hit.start,hit.end);root.append(mark);cursor=hit.end;
  }
  root.append(document.createTextNode(value.slice(cursor)));
}
