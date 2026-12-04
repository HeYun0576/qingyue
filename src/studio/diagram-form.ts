import {diagramSchemas,parseExtraDiagram,writeExtraDiagram} from './diagram-extra.mjs';
import {parseStructuredDiagram,structuredDiagramText} from './diagram-model.mjs';

const btn=(text:string,click:()=>void)=>{
 const b=document.createElement('button');b.type='button';b.className='button ghost';b.textContent=text;b.onclick=click;return b;
};
const wrap=(title:string,control:HTMLElement)=>{
 const row=document.createElement('label'),name=document.createElement('span');name.textContent=title;row.append(name,control);return row;
};
const text=(value:string,changed:(value:string)=>void)=>{
 const el=document.createElement('input');el.value=value;el.oninput=()=>changed(el.value);return el;
};
const select=(choices:readonly (readonly [string,string])[],value:string,changed:(value:string)=>void)=>{
 const el=document.createElement('select');for(const [v,l] of choices)el.add(new Option(l,v));el.value=value;el.onchange=()=>changed(el.value);return el;
};
const details=(label:string,open=false)=>{const d=document.createElement('details');d.open=open;const title=document.createElement('summary');title.textContent=label;d.append(title);return d;};
export function mountMermaidStructure(host:HTMLElement,source:string,changed:()=>void){
 const model=parseStructuredDiagram(source);if(!model)return null;
 const nodes=details(model.family==='sequence'?'参与者':'节点',true),edges=details(model.family==='sequence'?'消息顺序':'连线',true);
 const ns=document.createElement('div'),es=document.createElement('div');ns.className=es.className='studio-diagram-rows';
 let dirty=false,serial=0;
 const update=()=>{dirty=true;changed();};
 const shapeOptions:readonly (readonly [string,string])[]=model.family==='flow'?[['rect','矩形'],['decision','判断'],['round','圆角']]:model.family==='sequence'?[['participant','参与者'],['actor','角色']]:[];
 if(model.family==='flow')nodes.append(wrap('方向',select([['TD','从上到下'],['TB','从上到下（TB）'],['LR','从左到右'],['BT','从下到上'],['RL','从右到左']],model.direction,v=>{model.direction=v;update();})));
 const assoc=()=>[...(model.family==='state'?[['[*]','开始／结束'] as const]:[]),...model.nodes.map(n=>[n.id,n.label||n.id] as const)];
 const drawEdges=()=>{
  const choices=assoc();es.replaceChildren();
  for(const [i,edge] of model.edges.entries()){
   const row=document.createElement('fieldset');const legend=document.createElement('legend');legend.textContent=(model.family==='sequence'?'消息 ':'连线 ')+(i+1);row.append(legend);
   row.append(wrap('起点',select(choices,edge.from,v=>{edge.from=v;update();})),wrap('终点',select(choices,edge.to,v=>{edge.to=v;update();})),wrap('说明',text(edge.label,v=>{edge.label=v;update();})));
   const styles:readonly (readonly [string,string])[]=model.family==='flow'?[['-->','箭头'],['---','直线'],['-.->','虚线'],['==>','粗箭头']]:model.family==='sequence'?[['->>','发送'],['-->>','返回'],['->','实线'],['-->','虚线']]:[];
   if(styles.length)row.append(wrap('连线样式',select(styles,edge.style,v=>{edge.style=v;update();})));
   const controls=document.createElement('div');controls.className='studio-diagram-actions';
   const up=btn('上移',()=>{[model.edges[i-1],model.edges[i]]=[edge,model.edges[i-1]];update();drawEdges();});up.disabled=!i;
   const down=btn('下移',()=>{[model.edges[i+1],model.edges[i]]=[edge,model.edges[i+1]];update();drawEdges();});down.disabled=i===model.edges.length-1;
   controls.append(up,down,btn('删除连线',()=>{model.edges.splice(i,1);update();drawEdges();}));row.append(controls);es.append(row);
  }
 };
 const drawNodes=()=>{
  ns.replaceChildren();
  for(const [i,node] of model.nodes.entries()){
   const row=document.createElement('fieldset'),legend=document.createElement('legend');legend.textContent='编号 '+(i+1);
   const label=text(node.label,v=>{node.label=v;for(const option of es.querySelectorAll<HTMLOptionElement>('option'))if(option.value===node.id)option.textContent=v||node.id;update();});
   row.append(legend,wrap('节点名称',label));
   if(shapeOptions.length)row.append(wrap('形状',select(shapeOptions,node.shape,v=>{node.shape=v;update();})));
   const remove=btn('删除节点',()=>{
    if(model.edges.some(e=>e.from===node.id||e.to===node.id)&&!window.confirm('删除此节点也会移除与它相连的线。继续吗？'))return;
    model.edges=model.edges.filter(e=>e.from!==node.id&&e.to!==node.id);model.nodes.splice(i,1);update();drawNodes();drawEdges();
   });remove.disabled=model.nodes.length===1;row.append(remove);ns.append(row);
  }
 };
 nodes.append(ns,btn('添加节点',()=>{
  if(model.nodes.length>=80)return;
  let id:string;do{id='StudioNode'+(++serial);}while(model.nodes.some(n=>n.id===id));
  model.nodes.push({id,label:'新节点',shape:model.family==='sequence'?'participant':'rect'});update();drawNodes();drawEdges();ns.querySelector<HTMLInputElement>('fieldset:last-child input')?.focus();
 }));
 edges.append(es,btn('添加连线',()=>{
  if(model.edges.length>=200||!model.nodes.length)return;
  model.edges.push({from:model.nodes[0].id,to:(model.nodes[1]||model.nodes[0]).id,label:model.family==='sequence'?'新消息':'',style:model.family==='sequence'?'->>':'-->'});
  update();drawEdges();es.querySelector<HTMLSelectElement>('fieldset:last-child select')?.focus();
 }));
 host.append(nodes,edges);drawNodes();drawEdges();
 return ()=>dirty?structuredDiagramText(model):source;
}
export function mountExtraDiagramStructure(host:HTMLElement,source:string,changed:()=>void){
 const model=parseExtraDiagram(source);if(!model)return null;
 const schema=diagramSchemas[model.family],panel=details('图形内容',true),list=document.createElement('div');
 list.className='studio-diagram-rows';
 const kinds=Object.entries(schema).filter(([k])=>k!=='title'||!model.rows.some(r=>r.type==='title')).map(([key,value])=>[key,value[0]] as const);
 const type=select(kinds,kinds.at(-1)?.[0]||'',()=>{});
 let page=0,dirty=false;
 const update=()=>{dirty=true;changed();};
 const go= (d:number)=>{page=Math.max(0,Math.min(Math.ceil(model.rows.length/5)-1,page+d));draw();};
 const before=btn('上一页',()=>go(-1)),next=btn('下一页',()=>go(1)),count=document.createElement('small');
 const draw=()=>{
  list.replaceChildren();before.disabled=page===0;next.disabled=(page+1)*5>=model.rows.length;
  count.textContent=(page+1)+' / '+Math.max(1,Math.ceil(model.rows.length/5))+' 页';
  for(const [local,row] of model.rows.slice(page*5,page*5+5).entries()){
   const i=page*5+local;
   const card=document.createElement('fieldset'),title=document.createElement('legend');title.textContent=(i+1)+' · '+schema[row.type][0];card.append(title);
   for(const [field,label,initial,options] of schema[row.type][1]){
    const value=row.values[field]??initial;
    const ids=model.rows.filter(x=>x.type==='block').map(x=>[x.values.id,x.values.id] as const);
    const choices=options||(['owner','source','target'].includes(field)&&ids.length?ids:undefined);
    const control=choices?select(choices,value,v=>{row.values[field]=v;update();}):text(value,v=>{row.values[field]=v;update();});
    card.append(wrap(label,control));
   }
   const controls=document.createElement('div');controls.className='studio-diagram-actions';
   const up=btn('前移',()=>{[model.rows[i-1],model.rows[i]]=[row,model.rows[i-1]];page=Math.floor((i-1)/5);update();draw();});up.disabled=!i;
   const down=btn('后移',()=>{[model.rows[i+1],model.rows[i]]=[row,model.rows[i+1]];page=Math.floor((i+1)/5);update();draw();});down.disabled=i===model.rows.length-1;
   controls.append(up,down,btn('删除此项',()=>{
    if(row.type==='block'&&model.rows.some(r=>[r.values.owner,r.values.source,r.values.target].includes(row.values.id))){
     if(!window.confirm('删除后将一起移除此项下的字段和相连的关系。继续吗？'))return;
     model.rows=model.rows.filter(r=>r!==row&&![r.values.owner,r.values.source,r.values.target].includes(row.values.id));
    }else model.rows.splice(i,1);
    go(0);update();
   }));card.append(controls);list.append(card);
  }
 };
 const add=btn('添加此项',()=>{
  if(!schema[type.value]||model.rows.length>=100)return;
  const values=Object.fromEntries(schema[type.value][1].map(([k,,d])=>[k,d]));
  if(type.value==='node'&&!model.rows.length)values.depth='0';
  if(type.value==='task')values.id='task'+(model.rows.length+1);
  const ids=model.rows.filter(r=>r.type==='block').map(r=>r.values.id);
  if(Object.hasOwn(values,'owner')&&ids.length)values.owner=ids[0];
  if(Object.hasOwn(values,'source')&&ids.length){values.source=ids[0];values.target=ids[1]||ids[0];}
  if(type.value==='block'&&ids.includes(values.id))values.id+=model.rows.length+1;
  model.rows.push({type:type.value,values});page=Math.floor((model.rows.length-1)/5);update();draw();
 });
 const nav=document.createElement('div');nav.className='studio-diagram-actions';nav.append(before,count,next);
 panel.append(list,nav,wrap('要添加的内容',type),add);host.append(panel);draw();
 return ()=>dirty?writeExtraDiagram(model):source;
}
export function mountSvgStructure(host:HTMLElement,svg:XMLDocument,changed:()=>void){
 const panel=details('形状与位置'),editor=document.createElement('div');
 type Kind='rect'|'ellipse'|'line'|'text';
 type Shape={tag:Kind;keys:string[];label:string};
 const shapes:Shape[]=[{tag:'rect',keys:['x','y','width','height'],label:'矩形'},{tag:'ellipse',keys:['cx','cy','rx','ry'],label:'椭圆'},
 {tag:'line',keys:['x1','y1','x2','y2'],label:'直线'},{tag:'text',keys:['x','y','font-size'],label:'文字'}];
 const descriptions:Record<string,string>={x:'横向位置',y:'纵向位置',width:'宽度',height:'高度',cx:'中心 X',cy:'中心 Y',rx:'横向半径',ry:'纵向半径',x1:'起点 X',y1:'起点 Y',x2:'终点 X',y2:'终点 Y','font-size':'字号'};
 const live=Array.from(svg.documentElement.children).filter(e=>shapes.some(sh=>sh.tag===e.localName)).slice(0,250);
 // Work on an isolated SVG, never on the rendered page or on disk.
 const added=new Set<Element>(),edited=new Map<Element,Record<string,string>>(),removed=new Set<Element>();
 let selected:Element|null=live[0]??null;
 const picker=document.createElement('select');picker.setAttribute('aria-label','选择矢量形状');
 const kind=select(shapes.map(sh=>[sh.tag,sh.label]),'rect',()=>{});
 const list=()=>{
  picker.replaceChildren();
  for(const [i,e] of live.entries())if(!removed.has(e))picker.add(new Option(shapes.find(sh=>sh.tag===e.localName)!.label+' '+(i+1),String(i)));
  picker.value=selected?String(live.indexOf(selected)):'';
 };
 const draw=()=>{
  const el=selected;if(!el){editor.replaceChildren();return;}
  const shape=shapes.find(s=>s.tag===el.localName)!;
  const pending=edited.get(el)??{};edited.set(el,pending);
  editor.replaceChildren();
  for(const key of shape.keys){
   const current=pending[key]??el.getAttribute(key)??'';
   const input=text(current,v=>{pending[key]=v;changed();});
   input.inputMode='decimal';editor.append(wrap(descriptions[key],input));
  }
  const paint=text(pending[shape.tag==='line'?'stroke':'fill']??el.getAttribute(shape.tag==='line'?'stroke':'fill')??'#486ad4',v=>{pending[shape.tag==='line'?'stroke':'fill']=v;changed();});
  paint.placeholder='#RRGGBB 或 none';editor.append(wrap(shape.tag==='line'?'线条颜色':'填充颜色',paint));
  if(shape.tag==='text'&&added.has(el))editor.append(wrap('文字内容',text(pending.text??el.textContent??'',v=>{pending.text=v;changed();})));
  editor.append(btn('删除选中形状',()=>{
   removed.add(el);selected=live.find(e=>!removed.has(e))??null;changed();list();draw();
  }));
 };
 picker.onchange=()=>{selected=live[Number(picker.value)]??null;draw();};
 const add=btn('添加形状',()=>{
  if(live.length>=250)return;
  const shape=shapes.find(sh=>sh.tag===kind.value)||shapes[0];
  const el=svg.createElementNS('http://www.w3.org/2000/svg',shape.tag);
  const stat:Record<string,string>={x:'24',y:'32',width:'120',height:'56',cx:'100',cy:'75',rx:'55',ry:'34',x1:'20',y1:'48',x2:'160',y2:'48','font-size':'18'};
  for(const key of shape.keys)el.setAttribute(key,stat[key]);
  el.setAttribute(shape.tag==='line'?'stroke':'fill','#486ad4');if(shape.tag==='line')el.setAttribute('stroke-width','3');if(shape.tag==='text')el.textContent='新文字';
  live.push(el);added.add(el);selected=el;changed();list();draw();
 });
 panel.append(wrap('选择矢量形状',picker),wrap('新建类型',kind),add,editor);host.append(panel);list();draw();
 return ()=>{
  // Validate the entire draft before mutating the parsed document.
  for(const [el,fields] of edited)if(!removed.has(el))for(const [key,v] of Object.entries(fields)){
   if(key==='text')continue;
   if(key==='fill'||key==='stroke'){if(!/^#(?:[0-9a-f]{6}|[0-9a-f]{3})$|^none$/i.test(v.trim()))throw Error('颜色请输入 #RRGGBB 或 none');}
   else if(!/^-?(?:\d+\.?\d*|\.\d+)$/.test(v.trim())||Math.abs(Number(v))>100000||(['width','height','rx','ry','font-size'].includes(key)&&Number(v)<=0))throw Error('尺寸需为正数，位置和尺寸不能超过 100000');
  }
  for(const el of removed)el.remove();
  for(const el of added)if(!removed.has(el))svg.documentElement.append(el);
  for(const [el,fields] of edited)if(!removed.has(el))for(const [k,v] of Object.entries(fields)){if(k==='text')el.textContent=v;else el.setAttribute(k,v.trim());}
 };
}
