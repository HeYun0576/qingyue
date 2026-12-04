import {safeSvg} from '../assets/images';

const ns='http://www.w3.org/2000/svg';
export const svgCanvasSelector='rect,ellipse,circle,line,text,tspan,path,polyline,polygon,g[data-studio-group]';
const protectedParent='defs,marker,clipPath,mask,symbol,pattern';
const uid=()=>('s'+crypto.randomUUID().replaceAll('-',''));
const bounded=(n:number)=>Math.round(n*1000)/1000;
export const svgCanvasItems=(root:Element)=>Array.from(root.querySelectorAll<SVGGraphicsElement>(svgCanvasSelector));
export function svgFrame(el:Element,root:Element){
 if(el.localName!=='rect'||el.parentElement!==root)return false;
 const v=(root.getAttribute('viewBox')||'').trim().split(/[ ,]+/).map(Number);
 const width=Number(root.getAttribute('width')),height=Number(root.getAttribute('height'));
 const [x,y,w,h]=v.length===4?v:[0,0,width,height];
 return w>0&&h>0&&Number(el.getAttribute('x')||0)===x&&Number(el.getAttribute('y')||0)===y&&Number(el.getAttribute('width'))===w&&Number(el.getAttribute('height'))===h;
}
export function svgCanLayout(el:Element,root:Element){
 return !el.closest(protectedParent)&&el.localName!=='tspan'&&!svgFrame(el,root);
}
export function svgCanConnect(el:Element,root:Element){
 return svgCanLayout(el,root)&&!el.hasAttribute('data-studio-from')&&!['line','polyline','path'].includes(el.localName);
}
export function svgLocalPoint(matrix:DOMMatrix,x:number,y:number){
 const p=new DOMPoint(x,y).matrixTransform(matrix.inverse());
 if(!Number.isFinite(p.x)||!Number.isFinite(p.y))throw Error('这个形状的变换不可逆，无法移动。');
 return p;
}
function transform(dx:number,dy:number,value:string|null){
 return 'translate('+bounded(dx)+' '+bounded(dy)+')'+(value?.trim()?' '+value:'');
}
export type SvgMove={index:number;dx:number;dy:number};
export function svgPreviewMove(el:Element,dx:number,dy:number,prior:string|null){
 el.setAttribute('transform',transform(dx,dy,prior));
}
export function svgLayoutAnchor(el:SVGGraphicsElement,root:SVGSVGElement){
 const src=el.getScreenCTM(),base=root.getScreenCTM();
 if(!src||!base)return null;
 try{
  const b=el.getBBox(),matrix=base.inverse().multiply(src);
  const corners=[[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]].map(([x,y])=>new DOMPoint(x,y).matrixTransform(matrix));
  const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y);
  if(![...xs,...ys].every(Number.isFinite))return null;
  const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
  return {x:(minX+maxX)/2,y:(minY+maxY)/2,rx:Math.max(.01,(maxX-minX)/2),ry:Math.max(.01,(maxY-minY)/2)};
 }catch{return null;}
}
export function refreshSvgConnections(root:SVGSVGElement){
 const nodes=new Map<string,SVGGraphicsElement>();
 for(const el of root.querySelectorAll<SVGGraphicsElement>('[data-studio-node]')){
  const id=el.getAttribute('data-studio-node')!;
  if(/^[a-z][a-z0-9-]{0,48}$/i.test(id)&&svgCanConnect(el,root))nodes.set(id,el);
 }
 const memo=new Map<SVGGraphicsElement,ReturnType<typeof svgLayoutAnchor>>();
 const get=(id:string|null)=>{const el=id&&nodes.get(id);if(!el)return null;if(!memo.has(el))memo.set(el,svgLayoutAnchor(el,root));return memo.get(el);};
 for(const link of Array.from(root.children).filter(el=>el.localName==='path'&&el.hasAttribute('data-studio-from'))){
  const a=get(link.getAttribute('data-studio-from')),b=get(link.getAttribute('data-studio-to'));
  if(!a||!b){link.remove();continue;}
  let dx=b.x-a.x,dy=b.y-a.y;
  if(Math.abs(dx)+Math.abs(dy)<.001){dx=1;dy=0;}
  const start=1/Math.max(Math.abs(dx)/a.rx,Math.abs(dy)/a.ry),end=1/Math.max(Math.abs(dx)/b.rx,Math.abs(dy)/b.ry);
  let ax=a.x+dx*start,ay=a.y+dy*start,bx=b.x-dx*end,by=b.y-dy*end;
  if(start+end>=1){ax=a.x;ay=a.y;bx=b.x;by=b.y;if(ax===bx&&ay===by)bx+=1;}
  let d='M'+[ax,ay].map(bounded).join(' ')+' L'+[bx,by].map(bounded).join(' ');
  if(link.getAttribute('data-studio-route')==='elbow'){
   if(Math.abs(dy)>=Math.abs(dx)*.35){
    const sign=Math.sign(dy)||1,y1=a.y+sign*a.ry,y2=b.y-sign*b.ry,mid=(y1+y2)/2;
    if((y2-y1)*sign>0)d='M'+[a.x,y1].map(bounded).join(' ')+' V'+bounded(mid)+' H'+bounded(b.x)+' V'+bounded(y2);
   }
  }
  link.setAttribute('d',d);
 }
}
type Command={type:'move';moves:SvgMove[]}|{type:'delete'|'group'|'ungroup'|'front'|'back';indices:number[]}|{type:'connect';from:number;to:number};
function documentSvg(source:string){
 return new DOMParser().parseFromString(safeSvg(source),'image/svg+xml').documentElement as unknown as SVGSVGElement;
}
export function svgLayoutNodeId(el:Element){
 const id=el.getAttribute('data-studio-node');
 if(id&&/^[a-z][a-z0-9-]{0,48}$/i.test(id))return id;
 const next=uid();el.setAttribute('data-studio-node',next);return next;
}
export function addSvgLayoutLink(root:SVGSVGElement,first:Element,second:Element){
 const a=svgLayoutNodeId(first),b=svgLayoutNodeId(second);
 if(a===b)throw Error('请选择两个不同的形状。');
 if(Array.from(root.children).some(e=>e.getAttribute('data-studio-from')===a&&e.getAttribute('data-studio-to')===b))throw Error('这两个形状之间已有这条连线。');
 const path=root.ownerDocument.createElementNS(ns,'path');
 path.setAttribute('data-studio-from',a);path.setAttribute('data-studio-to',b);
 path.setAttribute('d','M0 0 L1 1');path.setAttribute('fill','none');path.setAttribute('stroke','#64748b');
 path.setAttribute('stroke-width','2.5');path.setAttribute('stroke-linecap','round');
 let marker=Array.from(root.querySelectorAll('defs marker[data-studio-arrow]')).find(m=>/^[\w.-]+$/.test(m.id));
 if(!marker){
  let defs=Array.from(root.children).find(e=>e.localName==='defs');
  if(!defs){defs=root.ownerDocument.createElementNS(ns,'defs');root.prepend(defs);}
  marker=root.ownerDocument.createElementNS(ns,'marker');marker.id='qy-'+uid();marker.setAttribute('data-studio-arrow','1');
  for(const [k,v] of Object.entries({viewBox:'0 0 10 10',refX:'9',refY:'5',markerWidth:'4',markerHeight:'4',orient:'auto-start-reverse'}))marker.setAttribute(k,v);
  const tip=root.ownerDocument.createElementNS(ns,'path');tip.setAttribute('d','M0 0 L10 5 L0 10 Z');tip.setAttribute('fill','#64748b');marker.append(tip);defs.append(marker);
 }
 path.setAttribute('marker-end','url(#'+marker.id+')');
 const background=Array.from(root.children).find(el=>svgFrame(el,root));
 root.insertBefore(path,background?.nextSibling??root.firstChild);
}
export function applySvgLayout(source:string,command:Command){
 const root=documentSvg(source),items=svgCanvasItems(root);
 const targets=(indices:number[])=>{
  const selected=[...new Set(indices)].map(i=>items[i]);
  if(!selected.length||selected.some(el=>!el||!svgCanLayout(el,root)))throw Error('请选中可编辑的形状。');
  return selected.filter(el=>!selected.some(parent=>el!==parent&&parent.contains(el)));
 };
 if(command.type==='move'){
  for(const el of targets(command.moves.map(m=>m.index))){
   if(el.hasAttribute('data-studio-from'))continue;
   const {dx,dy}=command.moves.find(m=>items[m.index]===el)!;
   if(!Number.isFinite(dx)||!Number.isFinite(dy)||Math.abs(dx)>100000||Math.abs(dy)>100000)throw Error('移动距离超出范围。');
   el.setAttribute('transform',transform(dx,dy,el.getAttribute('transform')));
  }
 }else if(command.type==='connect'){
  const a=items[command.from],b=items[command.to];
  if(!a||!b||a===b||a.contains(b)||b.contains(a)||!svgCanConnect(a,root)||!svgCanConnect(b,root))throw Error('请选择两个独立的形状或组合。');
  if(items.length>=350)throw Error('图中元素已达上限。');
  addSvgLayoutLink(root,a,b);
 }else{
  const selected=targets(command.indices);
  if(command.type==='delete'){
   const ids=new Set(selected.flatMap(el=>[el,...el.querySelectorAll('[data-studio-node]')].map(n=>n.getAttribute('data-studio-node')).filter(Boolean)));
   for(const line of root.querySelectorAll('[data-studio-from]'))if(ids.has(line.getAttribute('data-studio-from'))||ids.has(line.getAttribute('data-studio-to')))line.remove();
   for(const el of selected)el.remove();
  }else if(command.type==='group'){
   if(selected.length<2||selected.some(el=>el.parentElement!==selected[0].parentElement||el.hasAttribute('data-studio-from')))throw Error('请多选同一图层的形状；连接线不编组。');
   if(items.length>=350)throw Error('图中元素已达上限。');
   const order=Array.from(selected[0].parentElement!.children).filter(el=>selected.includes(el as SVGGraphicsElement));
   const group=root.ownerDocument.createElementNS(ns,'g');group.setAttribute('data-studio-group','1');order[0].before(group);group.append(...order);
  }else if(command.type==='ungroup'){
   if(selected.some(e=>e.localName!=='g'||!e.hasAttribute('data-studio-group')))throw Error('请先选择组合。');
   for(const group of selected){
    const children=Array.from(group.children),id=group.getAttribute('data-studio-node');
    const successor=children.find(el=>svgCanConnect(el,root));
    if(id&&successor){
     const next=svgLayoutNodeId(successor);
     for(const line of root.querySelectorAll('[data-studio-from]'))for(const attr of ['data-studio-from','data-studio-to'])if(line.getAttribute(attr)===id)line.setAttribute(attr,next);
    }
    for(const child of children){
     const inherited=group.getAttribute('transform');
     if(inherited)child.setAttribute('transform',inherited+' '+(child.getAttribute('transform')||''));
     group.before(child);
    }
    group.remove();
   }
  }else{
   for(const el of command.type==='front'?selected:[...selected].reverse()){
    const parent=el.parentNode as Element;if(command.type==='front')parent.append(el);
    else if(parent===root){const frame=Array.from(root.children).find(x=>svgFrame(x,root));root.insertBefore(el,frame?.nextSibling??root.firstChild);}
    else parent.prepend(el);
   }
  }
 }
 return new XMLSerializer().serializeToString(root);
}
export function withMountedSvg<T>(root:SVGSVGElement, run:(live:SVGSVGElement)=>T):T{
 const temporary=document.createElement('div');
 temporary.style.cssText='position:fixed;left:-10000px;top:0;width:960px;height:720px;visibility:hidden;pointer-events:none;';
 const live=document.importNode(root,true);temporary.append(live);document.body.append(temporary);
 try{return run(live);}
 finally{temporary.remove();}
}
export function finishSvgLayout(source:string){
 const root=documentSvg(source);
 if(!root.querySelector('[data-studio-from]'))return new XMLSerializer().serializeToString(root);
 return withMountedSvg(root,live=>{refreshSvgConnections(live);return safeSvg(new XMLSerializer().serializeToString(live));});
}
