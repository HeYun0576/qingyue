import {safeSvg} from '../assets/images';
import {bindRichChartSelection,type RichChartHit} from '../renderer/rich-renderer';
import {calculatorSpec,chartOption,parseRichJson} from '../renderer/rich-spec.mjs';
import {parseStructuredDiagram,sequenceStyles,structuredDiagramText} from './diagram-model.mjs';
import {applyAiSequence,describeAiSequence} from './ai-sequence.mjs';
import {diagramSchemas,parseExtraDiagram,writeExtraDiagram,timelineItems as rowEvents,setTimelineItems} from './diagram-extra.mjs';
import {appendCanvasConnection,appendCanvasObject,canvasStructure,type CanvasShape} from './visual-chart-canvas';
import {addDataCanvasObject,connectDataCanvasNodes,dataCanvasAdditions,dataCanvasCanRemove,dataCanvasPointRef,dataCanvasStyles,dataDerivedFamily,derivedInputRole,isDataCanvasNetwork,normalizeDataCanvasDraft,removeDataCanvasObject,setDataCanvasStyle,type DataCanvasRef} from './data-chart-canvas.mjs';
import {applySvgLayout,finishSvgLayout,refreshSvgConnections,svgCanvasItems,svgCanConnect,svgCanLayout,svgLocalPoint,svgPreviewMove} from './svg-layout';
import './visual-chart-edit.css';

type Choice=readonly (readonly [string,string])[];
type Field={key:string; label:string; value:string; type?:'number'|'color'; options?:Choice; optional?:boolean};
type Selection={svgIndex?:number;dataRef?:DataCanvasRef;node?:number;canConnect?:boolean;inlineKey?:string|null;key:string; label:string;fields:Field[];serialize:(values:Record<string,string>)=>string};
type Binding={label:string; make:()=>Selection|null; selector?:string; index?:number; target?:Element;uniqueText?:boolean};
type Args={kind:string;preview:HTMLElement;host:HTMLElement;getSource:()=>string;apply:(source:string)=>void;canvas?:boolean};
const array=(value:any):any[]=>Array.isArray(value)?value:value!==undefined&&value!==null?[value]:[];
const object=(v:any):v is Record<string,any>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const normalized=(s:unknown)=>String(s??'').trim().replace(/\s+/g,' ');
const numeric=(v:string)=>{if(!v.trim()||!Number.isFinite(Number(v))||Math.abs(Number(v))>1e15)throw Error('请输入有效数字');return Number(v);};
const checkedText=(v:string,required=false)=>{v=v.trim();if(required&&!v)throw Error('请输入非空文字');if(/[\r\n]/.test(v))throw Error('文字须为单行内容');return v;};
const c=(key:string,label:string,value:unknown,options?:Choice):Field=>({key,label,value:String(value??''),options});
const n=(key:string,label:string,value:unknown,optional=false):Field=>({...c(key,label,value),type:'number',optional});
const color=(key:string,label:string,value:unknown):Field=>({...c(key,label,/^#[a-f\d]{6}$/i.test(String(value))?value:'#536cdf'),type:'color'});
const colorsValid=(v:string)=>/^#[a-f\d]{6}$/i.test(v);
const buildJson=(kind:string,data:any)=>{const text=JSON.stringify(data,null,2);if(kind==='qingyue-ui')calculatorSpec(text);else if(kind==='echarts'||kind==='graph')chartOption(text,kind);return text;};
const fieldsOf=(data:any,keys:Record<string,string>,numericKeys:readonly string[]=[])=>Object.entries(keys).map(([k,label])=>numericKeys.includes(k)?n(k,label,data[k],data[k]===undefined):c(k,label,data[k]));
const vset=(o:any,fields:Field[],v:Record<string,string>)=>{for(const f of fields){const s=v[f.key];if(s===f.value)continue;if(f.type==='number'){if(s===''&&f.optional){delete o[f.key];continue;}o[f.key]=numeric(s);}else o[f.key]=checkedText(s);}};
const direction:Choice=[['TD','从上到下'],['TB','从上到下（TB）'],['LR','从左到右'],['BT','从下到上'],['RL','从右到左']];
function mermaidBindings(source:string,preview:HTMLElement,keep:Binding[]){
 const d=parseStructuredDiagram(source);
 if(d){
  const names=d.nodes.map(x=>[x.id,x.label] as const),end=d.family==='state'?[['[*]','开始／结束'] as const]:[];
  const messageShapes=d.family==='sequence'?[...preview.querySelectorAll('svg [data-et="message"]')]:[];
  for(const [i,item] of d.nodes.entries()){
   const shapes:Choice=d.family==='flow'?[['rect','矩形'],['decision','判断'],['round','圆角'],['stadium','端点'],['circle','圆形'],['subroutine','子流程'],['database','数据库']]:d.family==='sequence'?[['participant','参与者'],['actor','角色']]:[];
   const make=():Selection=>({key:'node-'+i,label:'节点 · '+item.label,fields:[c('label','文字',item.label),...(shapes.length?[c('shape','形状',item.shape,shapes)]:[]),...(d.family==='flow'?[c('direction','布局方向',d.direction,direction)]:[])],serialize:v=>{const draft=structuredClone(d);const target=draft.nodes[i];target.label=v.label;if(v.shape)target.shape=v.shape;if(v.direction)draft.direction=v.direction;return structuredDiagramText(draft);}});
   keep.push({label:item.label,make});
   if(d.family==='sequence'){
    const participantId=CSS.escape(item.id);
    const top=preview.querySelector('svg g[data-et="participant"][data-id="'+participantId+'"]');
    const bottom=preview.querySelector('svg .actor-bottom[name="'+participantId+'"]')?.parentElement;
    for(const box of [top,bottom])if(box){
     keep.push({label:'节点 · '+item.label,make,target:box});
     const text=box.querySelector('text.actor, text');if(text)keep.push({label:item.label,make,target:text});
    }
   }
   if(d.family!=='sequence')for(const target of preview.querySelectorAll('g.node[id]')){
    const prefix=d.family==='state'?'state-':'flowchart-';
    if(new RegExp('(?:^|-)'+prefix+item.id+'-\\d+$').test(target.id))keep.push({label:'',make,target});
   }
  }
  for(const [i,item] of d.edges.entries()){
   const styles:Choice=d.family==='flow'?[['-->','箭头'],['---','直线'],['-.->','虚线'],['==>','粗箭头']]:d.family==='sequence'?sequenceStyles:[];
   const make=():Selection=>({key:'edge-'+i,label:d.family==='sequence'?'消息 '+(i+1):'连线 '+(i+1),fields:[c('label','标注',item.label),c('from','连接起点',item.from,[...end,...names]),c('to','连接终点',item.to,[...end,...names]),...(styles.length?[c('style','线型',item.style,styles)]:[])],serialize:v=>{const draft=structuredClone(d);const target=draft.edges[i];target.label=v.label;target.from=v.from;target.to=v.to;if(v.style)target.style=v.style;return structuredDiagramText(draft);}});
   if(item.label)keep.push({label:item.label,make});
   if(d.family==='sequence'&&messageShapes.length===d.edges.length){
    const shape=messageShapes[i];
    if((shape.getAttribute('data-id')==='i'+i||shape.classList.contains('i'+i))&&shape.getAttribute('data-from')===item.from&&shape.getAttribute('data-to')===item.to){
     keep.push({label:'消息 '+(i+1),make,target:shape});
     const text=shape.previousElementSibling;
     if(text?.matches('text.messageText')&&normalized(text.textContent)===normalized(item.label))keep.push({label:item.label,make,target:text});
    }
   }
   if(d.family==='flow'&&d.edges.filter(x=>x.from===item.from&&x.to===item.to).length===1)for(const target of preview.querySelectorAll('path.flowchart-link[id]'))if(target.id.startsWith('L_'+item.from+'_'+item.to+'_'))keep.push({label:'',make,target});
   if(d.family==='state'){
    const path=[...preview.querySelectorAll('path.transition[id]')].find(el=>el.id.endsWith('-edge'+i));
    const label=preview.querySelector('g.edgeLabel > g.label.edge'+i);
    if(path)keep.push({label:'',make,target:path});
    if(label&&normalized(label.textContent))keep.push({label:'',make,target:label});
   }
  }
  return;
 }
 // Branched sequences cannot roundtrip through the legacy flat structured
 // model. Use the same line-specific writer as AI instead of guessing by label.
 const seq=(()=>{try{return describeAiSequence(source);}catch{return undefined;}})();
 if(seq){
  const shapes=[...preview.querySelectorAll('svg [data-et="message"]')];
  const messages=seq.objects.filter(o=>/^m\d+$/.test(o.id));
  for(const o of seq.objects){
   const fields=o.fields.map(f=>c(f.key,f.label,f.value,f.choices));
   const make=():Selection=>({key:'branch-'+o.id,label:o.label,fields,inlineKey:'label',
    serialize:v=>{
     const edits=fields.filter(f=>v[f.key]!==f.value).map(f=>({type:'set',id:o.id,field:f.key,value:v[f.key]}));
     return edits.length?applyAiSequence(source,edits).source:source;
    },
   });
   const index=messages.indexOf(o);
   if(index>=0){
    if(shapes.length!==messages.length)continue;
    // Mermaid IDs count alt/else directives as events. Use ordered
    // rendered message elements, but bind only after verifying both endpoints
    // and the adjacent label; never search by a duplicate label.
    const target=shapes[index],from=o.fields.find(f=>f.key==='from')?.value,to=o.fields.find(f=>f.key==='to')?.value;
    const label=target.previousElementSibling;
    if(target.getAttribute('data-from')===from&&target.getAttribute('data-to')===to&&
       label?.matches('text.messageText')&&normalized(label.textContent)===normalized(o.fields[0]?.value)){
     keep.push({label:'',make,target});keep.push({label:'',make,target:label});
    }
   }else{
    const id=CSS.escape(o.id.slice(2)),top=preview.querySelector('svg g[data-et="participant"][data-id="'+id+'"]'),
     bottom=preview.querySelector('svg .actor-bottom[name="'+id+'"]')?.parentElement;
    for(const target of [top,bottom])if(target)keep.push({label:'',make,target});
   }
  }
  return;
 }
 const extra=parseExtraDiagram(source);if(!extra)return;
 const schema=diagramSchemas[extra.family];
 const svg=preview.querySelector('svg');if(!svg)return;
 const ids=extra.rows.filter(x=>x.type==='block').map(x=>[x.values.id,x.values.id] as const);
 const nodes=[...svg.querySelectorAll('g.node[id]')], bind=(target:Element|null|undefined,make:Binding['make'])=>{if(target)keep.push({label:'',target,make});};
 const textTarget=(node:Element|null|undefined)=>node?.querySelector('text,.nodeLabel,.edgeLabel,foreignObject span')||node;
 const exact=(tag:string,id:string)=>[...svg.querySelectorAll(tag+'[id]')].find(el=>el.id===svg.id+'-'+id);
 const blockNode=(id:string)=>nodes.find(x=>new RegExp('-(?:entity|classId)-'+id+'-\\d+$').test(x.id));
 const relationPaths=[...svg.querySelectorAll('path.relation[id],path.relationshipLine[id]')];
 const taskBoxes=[...svg.querySelectorAll('.taskWrapper .timeline-node')],eventBoxes=[...svg.querySelectorAll('.eventWrapper .timeline-node')];
 const timelineRows=extra.rows.filter(r=>r.type==='event');
 const timelineItems=timelineRows.flatMap(rowEvents);
 let timeline=0,eventIdx=0,section=0,relation=0;
 for(const [i,row] of extra.rows.entries()){
  const [title,defs]=schema[row.type];
  const serialize=(v:Record<string,string>,events?:string[])=>{
   const draft=structuredClone(extra);
   if(row.type==='block'&&v.id!==row.values.id){
    if(ids.some(([id])=>id===v.id))throw Error('名称已存在');
    for(const r of draft.rows)for(const k of ['owner','source','target'])if(r.values[k]===row.values.id)r.values[k]=v.id;
   }
   if(row.type==='task'&&v.id!==row.values.id){
    for(const r of draft.rows)if(r.values.start?.startsWith('after ')){
     r.values.start='after '+r.values.start.slice(6).split(' ').map(x=>x===row.values.id?v.id:x).join(' ');
    }
   }
   draft.rows[i].values={...row.values,...v};if(events)setTimelineItems(draft.rows[i],events);return writeExtraDiagram(draft);
  };
  const labelKey=({block:'id',task:'name',event:'period',relation:'label',member:'member',field:'member',title:'text',section:'text',node:'text'} as Record<string,string>)[row.type];
  const make=():Selection=>({key:'extra-'+i,label:title,node:i,canConnect:row.type==='block'||row.type==='task'||row.type==='node',inlineKey:labelKey,
   fields:defs.map(([k,l,d,opts])=>c(k,l,row.values[k]??d,opts||(['owner','source','target'].includes(k)&&ids.length?ids:undefined))),serialize});
  const mainLabel=row.values[labelKey];
  if(mainLabel)keep.push({label:mainLabel,make});
  if(extra.family==='gantt'){
   if(row.type==='task'){
    bind(exact('rect',row.values.id),make);bind(exact('text',row.values.id+'-text'),make);
   }else if(row.type==='section'){bind(svg.querySelector('text.sectionTitle'+section++),make);}
   else if(row.type==='title')bind(svg.querySelector('text.titleText'),make);
  }else if(extra.family==='mindmap'){
   const node=exact('g.node','node_'+i);
   if(node&&normalized(node.textContent)===normalized(mainLabel)){bind(node,make);bind(textTarget(node),make);}
  }else if(extra.family==='timeline'&&row.type==='event'){
   const idx=timeline++,box=taskBoxes[idx];
   if(taskBoxes.length===timelineRows.length&&normalized(box?.textContent)===normalized(mainLabel)){bind(box,make);bind(textTarget(box),make);}
   const items=rowEvents(row);
   for(const [j,value] of items.entries()){
    const eBox=eventBoxes[eventIdx++];
    const eventMake=():Selection=>({key:'extra-'+i+'-event-'+j,node:i,canConnect:false,inlineKey:'text',label:'事件',fields:[c('text','事件名称',value)],serialize:v=>{
     const next=[...items];next[j]=v.text;return serialize({},next);
    }});
    if(eventBoxes.length===timelineItems.length&&normalized(eBox?.textContent)===normalized(value)){bind(eBox,eventMake);bind(textTarget(eBox),eventMake);}
    else keep.push({label:value,make:eventMake});
   }
  }else if(row.type==='block'){
   const box=blockNode(row.values.id);bind(box,make);bind(textTarget(box?.querySelector('g.label-group,g.label.name')),make);
  }else if(row.type==='relation'){
   const path=relationPaths[relation++];
   // Class and ER edges are emitted in declaration order; verify endpoints as
   // well so an unexpected parser reorder cannot edit the wrong relationship.
   const fragment=extra.family==='classDiagram'?'id_'+row.values.source+'_'+row.values.target+'_':
    'id_'+(blockNode(row.values.source)?.id.slice(svg.id.length+1)||'')+'_'+(blockNode(row.values.target)?.id.slice(svg.id.length+1)||'')+'_';
   if(path?.id.startsWith(svg.id+'-'+fragment)){
    bind(path,make);
    const key=path.id.slice(svg.id.length+1);
    const el=svg.querySelector('g.edgeLabel > g.label.'+CSS.escape(key));
    if(normalized(el?.textContent))bind(textTarget(el),make);
   }
  }else if(row.type==='field'||row.type==='member'){
   const node=blockNode(row.values.owner),same=extra.rows.filter(r=>r.type===row.type&&r.values.owner===row.values.owner&&r.values.method===row.values.method);
   const members=node?.querySelectorAll(row.type==='field'?'g.attribute-name':row.values.method==='yes'?'g.methods-group > g.label':'g.members-group > g.label');
   const el=members?.[same.indexOf(row)];
   const value=normalized(el?.textContent).replace(/\(\)\s*$/,'');
   if(value===row.values.member||value.endsWith(' '+row.values.member)||/^[+~#-]/.test(value)&&value.slice(1)===row.values.member){
    bind(el,make);bind(textTarget(el),make);
   }
  }
 }
}
const svgShapes:Record<string,readonly string[]>={rect:['x','y','width','height','rx'],ellipse:['cx','cy','rx','ry'],circle:['cx','cy','r'],line:['x1','y1','x2','y2'],text:['x','y','font-size'],tspan:[]};
const svgNames:Record<string,string>={rect:'矩形',ellipse:'椭圆',circle:'圆形',line:'直线',text:'文字',tspan:'文字',path:'路径',polyline:'折线',polygon:'多边形'};
const svgFieldNames:Record<string,string>={x:'横向位置',y:'纵向位置',width:'宽度',height:'高度',x1:'起点 X',y1:'起点 Y',x2:'终点 X',y2:'终点 Y',cx:'中心 X',cy:'中心 Y',rx:'横向半径',ry:'纵向半径',r:'半径','font-size':'字号','stroke-width':'线条宽度'};
function svgBindings(source:string,preview:HTMLElement,keep:Binding[]){
 const image=preview.querySelector('.qy-rich-block img');if(!image||source.length>512*1024)return;
 const doc=new DOMParser().parseFromString(safeSvg(source),'image/svg+xml');
 const svg=doc.documentElement;
 const disp=document.importNode(svg,true);disp.classList.add('studio-visual-inline-svg');disp.setAttribute('role','img');disp.setAttribute('aria-label','可选中形状的矢量图');
 // Keep SVG fragment IDs unique to this preview; never change stored IDs.
 const prefix='qy-visual-svg-'+Math.random().toString(36).slice(2)+'-', ids=new Map<string,string>();
 for(const el of [disp,...disp.querySelectorAll('[id]')].filter(x=>x.id)){const id=el.id;ids.set(id,prefix+id);el.id=prefix+id;}
 for(const el of disp.querySelectorAll('*'))for(const a of Array.from(el.attributes)){const ref=/^url\(\s*#([\w.-]+)\s*\)$/i.exec(a.value);if(ref&&ids.has(ref[1]))el.setAttribute(a.name,'url(#'+ids.get(ref[1])+')');}
 image.replaceWith(disp);
 const originals=svgCanvasItems(svg),visible=svgCanvasItems(disp);
 for(const [i,el] of originals.entries()){
  if(i>=350)break;
  if(el.closest('defs,marker,clipPath,mask,symbol,pattern'))continue;
  const tag=el.localName,keys=[...(svgShapes[tag]||[]),'stroke-width'],paint=['line','polyline'].includes(tag)?'stroke':'fill',paints=paint==='stroke'?['stroke']:['fill','stroke'];
  const plain=[...el.childNodes].find(x=>x.nodeType===3&&x.textContent?.trim());
  const label=(svgNames[tag]||'组合')+' '+(i+1);
  const make=():Selection=>({key:'svg-'+i,svgIndex:i,label,fields:[
   ...(plain&&['text','tspan'].includes(tag)?[c('text','文字内容',plain.textContent)]:[]),
   ...keys.map(k=>el.getAttribute(k)&&!/^[-+.\d]+$/.test(el.getAttribute(k)!)?null:n(k,svgFieldNames[k],el.getAttribute(k),true)).filter((v):v is Field=>v!==null),
   ...paints.map(channel=>c(channel,channel==='stroke'?'线条颜色':'填充颜色',el.getAttribute(channel)??'')),
  ],serialize:v=>{
   const draft=doc.cloneNode(true) as XMLDocument,target=svgCanvasItems(draft.documentElement)[i];
   const textNode=[...target.childNodes].find(x=>x.nodeType===3&&x.textContent?.trim());
   if(textNode&&v.text!==undefined)textNode.textContent=checkedText(v.text);
   for(const k of keys)if(v[k]!==undefined&&v[k]!==String(el.getAttribute(k)??'')){
    if(!v[k].trim()){target.removeAttribute(k);continue;}
    const value=numeric(v[k]);if(Math.abs(value)>100000||(['width','height','rx','ry','r','font-size','stroke-width'].includes(k)&&value<0))throw Error('请检查形状位置及尺寸');target.setAttribute(k,String(value));
   }
   for(const channel of paints)if(v[channel]!==String(el.getAttribute(channel)??'')){
    const shade=v[channel].trim();if(shade&&!/^#(?:[a-f\d]{3}|[a-f\d]{6})$|^none$/i.test(shade))throw Error('颜色请输入 #RRGGBB、#RGB 或 none');
    if(shade)target.setAttribute(channel,shade);else target.removeAttribute(channel);
   }
   return safeSvg(new XMLSerializer().serializeToString(draft.documentElement));
  }});
  visible[i]?.setAttribute('data-studio-svg-index',String(i));
  keep.push({label:'',make,target:visible[i]});
 }
}
function jsonBindings(kind:string,source:string,keep:Binding[]){
 const data=parseRichJson(source),save=()=>buildJson(kind,data);
 const put=(key:string,tag:string,value:unknown,set:(s:string)=>void,selector?:string,index?:number)=>{
  if(typeof value!=='string'||!value.trim())return;
  keep.push({label:value,selector,index,make:()=>({key,label:tag,fields:[c('text','文字',value)],serialize:v=>{set(checkedText(v.text,true));return save();}})});
 };
 if(typeof data.title==='string')put('title','图表标题',data.title,v=>{data.title=v;});
 else for(const [i,title] of array(data.title).entries())if(object(title)){
  put('title-'+i,'图表标题',title.text,v=>{title.text=v;});
  put('subtitle-'+i,'图表副标题',title.subtext,v=>{title.subtext=v;});
 }
 for(const [dim,collection] of [['xAxis',data.xAxis],['yAxis',data.yAxis]] as const)for(const [j,axis] of array(collection).entries()){
  if(!object(axis))continue;
  put(dim+'-title-'+j,'坐标轴标题',axis.name,v=>{axis.name=v;});
  for(const [i,value] of (Array.isArray(axis.data)?axis.data:[]).entries()){
   const old=object(value)?value.value:value;
   put(dim+'-'+j+'-'+i,'分类标签',old,v=>{if(object(value))value.value=v;else axis.data[i]=v;});
  }
 }
 if(Array.isArray(data.radar?.indicator))data.radar.indicator.forEach((item:any,i:number)=>{if(object(item))put('radar-'+i,'雷达轴标签',item.name,v=>{item.name=v;});});
 for(const [i,series] of array(data.series).entries()){
  if(!object(series))continue;
  put('series-'+i,'系列名称',series.name,v=>{const old=series.name;series.name=v;for(const legend of array(data.legend))if(Array.isArray(legend?.data))legend.data=legend.data.map((l:any)=>l===old?v:object(l)&&l.name===old?{...l,name:v}:l);});
  if(series.type==='gauge'&&series.detail?.show!==false&&Array.isArray(series.data)){
   for(const [index,item] of series.data.entries()){
    const value=object(item)?item.value:item;
    if(typeof value!=='number'||item?.detail?.show===false)continue;
    keep.push({label:String(value),uniqueText:true,make:()=>jsonChartHit(kind,source,{seriesIndex:i,dataIndex:index,name:item?.name,data:item,dataType:'node'})});
   }
  }
 }
 if(kind==='dashboard'&&Array.isArray(data.metrics))for(const [i,item] of data.metrics.entries()){
  if(!object(item))continue;
  const label=String(item.label??'指标'),fields=fieldsOf(item,{label:'名称',value:'显示值',unit:'单位',detail:'说明',progress:'进度 (0–100)'},typeof item.value==='number'?['value','progress']:['progress']);
  const make=(inlineKey?:string):Selection=>({key:'metric-'+i,dataRef:{series:0,index:i},inlineKey,label:'指标 · '+label,fields,serialize:v=>{
   if(v.progress.trim()&&(numeric(v.progress)<0||numeric(v.progress)>100))throw Error('进度应为 0–100');
   checkedText(v.label,true);const next={...item};vset(next,fields,v);
   data.metrics[i]=next;return save();
  }});
  keep.push({label,selector:'.qy-metric',index:i,make:()=>make('label')});
  keep.push({label:'',selector:'.qy-metric-value',index:i,make:()=>make('value')});
 }
 if(kind==='qingyue-ui'){
  for(const [i,item] of array(data.inputs).entries())if(object(item)){
   const label=String(item.label||item.id),fields=fieldsOf(item,{label:'滑块名称',value:'默认值',min:'最小值',max:'最大值',step:'步长',unit:'单位'},['value','min','max','step']);
   const make=(inlineKey:string):Selection=>({key:'calc-input-'+i,dataRef:{series:0,index:i,item:'input'},inlineKey,label:'输入 · '+label,fields,serialize:v=>{
    const next={...item};vset(next,fields,v);const draft={...data,inputs:data.inputs.map((x:unknown,j:number)=>i===j?next:x)};return buildJson(kind,draft);
   }});
   keep.push({label,selector:'.qy-calculator-input',index:i,make:()=>make('label')});
   keep.push({label:'',selector:'.qy-calculator-input > strong',index:i,make:()=>make('value')});
  }
  for(const [i,item] of array(data.outputs).entries())if(object(item)){
   const label=String(item.label??'结果'),fields=fieldsOf(item,{label:'结果名称',unit:'单位',decimals:'小数位'},['decimals']);
   keep.push({label,selector:'.qy-metric',index:i,make:()=>({key:'calc-out-'+i,dataRef:{series:0,index:i,item:'output'},label:'结果 · '+label,fields,serialize:v=>{checkedText(v.label,true);vset(item,fields,v);return save();}})});
  }
 }
}
export function jsonChartFields(kind:string,source:string){
 const entries:Binding[]=[];jsonBindings(kind,source,entries);
 return [...new Map(entries.flatMap(entry=>{const target=entry.make();return target?[[target.key,target] as const]:[];})).values()];
}
function validateSankey(links:any[]){
 const nodes=new Map<string,string[]>(),seen=new Set<string>(),visiting=new Set<string>();
 for(const {source,target,value} of links){
  if(typeof source!=='string'||typeof target!=='string'||typeof value!=='number'||!Number.isFinite(value)||value<=0)throw Error('桑基图连线需要两个有效端点和正权重');
  if(!nodes.has(source))nodes.set(source,[]);
  nodes.get(source)!.push(target);
 }
 const visit=(key:string)=>{
  if(visiting.has(key))throw Error('桑基图连线不能成环');
  if(seen.has(key))return;
  visiting.add(key);for(const child of nodes.get(key)||[])visit(child);
  visiting.delete(key);seen.add(key);
 };
 for(const key of nodes.keys())visit(key);
}
export function jsonChartHit(kind:string,source:string,hit:RichChartHit):Selection|null{
 const data=parseRichJson(source),simpleGraph=kind==='graph'&&Array.isArray(data.nodes)&&Array.isArray(data.links);
 const series=simpleGraph?{type:'graph',data:data.nodes,links:data.links}:array(data.series)[hit.seriesIndex];
 if(!series||data.dataset||series.encode)return null;
 const dataRef=dataCanvasPointRef(kind,source,hit)??undefined;
 const save=(derived=false)=>buildJson(kind,derived?normalizeDataCanvasDraft(kind,data):data);
 if(hit.dataType==='edge'&&Array.isArray(series.links)){
  const link=series.links[hit.dataIndex];if(!object(link)||!series.data)return null;
  const ids:Choice=series.data.filter(object).map((p:any)=>[String(p.id??p.name),String(p.name??p.id)]);
  if(!ids.some(([id])=>id===String(link.source))||!ids.some(([id])=>id===String(link.target)))return null;
  const label='连接 '+(hit.dataIndex+1),fields=[c('source','连接起点',link.source,ids),c('target','连接终点',link.target,ids),n('value','权重',link.value,series.type!=='sankey')];
  return {key:'edge-'+hit.seriesIndex+'-'+hit.dataIndex,dataRef,label,fields,serialize:v=>{
   if(v.source===v.target&&series.type==='sankey')throw Error('桑基图不能连接到本节点');
   if(v.value&&series.type==='sankey'&&numeric(v.value)<=0)throw Error('桑基图权重必须大于 0');
   const patched={...link};vset(patched,fields,v);
   const previous=series.links[hit.dataIndex];
   series.links[hit.dataIndex]=patched;
   try{if(series.type==='sankey')validateSankey(series.links);return save();}
   finally{series.links[hit.dataIndex]=previous;}
  }};
 }
 const pool=series.data;if(!Array.isArray(pool))return null;
 let owner=pool,index=hit.dataIndex;
 if(['tree','treemap','sunburst'].includes(series.type)){
  const path=dataRef?.path;if(!path?.length)return null;
  for(let i=0;i<path.length-1;i++){owner=owner[path[i]]?.children;if(!Array.isArray(owner))return null;}
  index=path[path.length-1];
 }
 const point=owner[index];if(point==null)return null;
 const value=object(point)?point.value:point;
 const scatter=series.type==='scatter'||series.type==='effectScatter';
 const symbolSize=object(point)?point.symbolSize??series.symbolSize:series.symbolSize;
 const mappedDiameter=array(data.visualMap).some(vm=>object(vm)&&
   ['inRange','outOfRange','target','controller'].some(key=>vm[key]?.symbolSize!=null||vm[key]?.inRange?.symbolSize!=null||vm[key]?.outOfRange?.symbolSize!=null));
 const radarAxes=series.type==='radar'?array(data.radar)[series.radarIndex??0]?.indicator:undefined;
 const canSetDiameter=scatter&&!series.large&&!mappedDiameter&&Array.isArray(value)
   &&(symbolSize==null||typeof symbolSize==='number'&&Number.isFinite(symbolSize));
 // Radar/K-line/box-plot/etc. retain the original vector and edit only one coordinate.
 const dimNames:Record<string,string[]>={scatter:['X','Y','第三维数值'],effectScatter:['X','Y','第三维数值'],heatmap:['列索引','行索引','数值'],boxplot:['最小值','下四分位','中位数','上四分位','最大值'],candlestick:['开盘','收盘','最低','最高']};
 const fields:Field[]=[];
 if(object(point)&&(typeof point.name==='string'||simpleGraph))fields.push(c('name','名称',point.name??point.id));
 if(simpleGraph){fields.push(n('size','节点尺寸',point.symbolSize??28));fields.push(c('symbol','节点形状',point.symbol||'circle',[['circle','圆形'],['roundRect','圆角矩形'],['diamond','菱形'],['triangle','三角']]));}
 const family=dataDerivedFamily(kind,data);
 const derived=family&&!derivedInputRole(family,hit.seriesIndex,hit.dataIndex,series.data.length);
 if(typeof value==='number'&&!derived)fields.push(n('value','数值',value));
 if(canSetDiameter)fields.push(n('bubble-diameter','气泡直径（像素）',symbolSize??10));
 if(Array.isArray(value))value.slice(0,24).forEach((v,i)=>{if(typeof v==='number')fields.push(n('value-'+i,(typeof radarAxes?.[i]?.name==='string'?radarAxes[i].name:dimNames[series.type]?.[i])??'数值 '+(i+1),v));});
 if(!['sankey','heatmap'].includes(series.type)&&['number','object'].includes(typeof point))fields.push(color('color','图形颜色',point?.itemStyle?.color??series.itemStyle?.color));
 if(!fields.length)return null;
 return {key:'point-'+hit.seriesIndex+'-'+hit.dataIndex+(series.type==='radar'?'-'+(hit.dimensionIndex??'group'):''),dataRef,inlineKey:series.type==='radar'?(hit.dimensionIndex===undefined?null:'value-'+hit.dimensionIndex):series.type==='heatmap'||series.type==='boxplot'?'value-2':series.type==='candlestick'?'value-1':series.type==='gauge'?'value':undefined,label:hit.name||String(series.name||'图形数据')+' · 第 '+(index+1)+' 项',fields,serialize:v=>{
  const changed=(k:string)=>fields.some(f=>f.key===k&&f.value!==v[k]);
  let editedVector:unknown[]|undefined;
  if(Array.isArray(value)){
   editedVector=value.map((x,i)=>changed('value-'+i)?numeric(v['value-'+i]):x);
   const nums=editedVector.map(Number);
   if(series.type==='boxplot'&&nums.some((x,i)=>i>0&&x<nums[i-1]))throw Error('箱线图数值需从最小值依次递增');
   if(series.type==='candlestick'&&(nums[2]>Math.min(nums[0],nums[1])||nums[3]<Math.max(nums[0],nums[1])))throw Error('K 线最高、最低需包含开盘、收盘价格');
   if(series.type==='heatmap'){
    if(nums.slice(0,2).some((x,i)=>!Number.isInteger(x)||x<0||x>=([data.xAxis,data.yAxis][i]?.data?.length??Infinity)))throw Error('热力图行列必须在图表范围内');
    if(editedVector.slice(0,2).some((v,i)=>v!==value[i])&&pool.some((v,i)=>{const p=object(v)?v.value:v;return i!==index&&Array.isArray(p)&&p[0]===nums[0]&&p[1]===nums[1];}))throw Error('该位置已有单元格');
   }
   if(series.type==='radar'&&nums.some((x,i)=>x<(radarAxes?.[i]?.min??0)||x>(radarAxes?.[i]?.max??Infinity)))throw Error('雷达数值须在维度范围内');
  }
  if(changed('value')&&['pie','funnel','treemap','sunburst'].includes(series.type)&&numeric(v.value)<0)throw Error('此图形的数据不能为负数');
  if(changed('name')){
   const label=checkedText(v.name,true),old=point.name;
   if(series.type==='sankey'){
    if(pool.some(p=>p!==point&&p.name===label))throw Error('节点名称不能重复');
    for(const l of series.links){if(l.source===old)l.source=label;if(l.target===old)l.target=label;}
   }
   point.name=label;for(const legend of array(data.legend))if(Array.isArray(legend?.data))legend.data=legend.data.map((l:any)=>l===old?label:l);
  }
  if(changed('symbol'))point.symbol=v.symbol;
  if(changed('size')){const size=numeric(v.size);if(size<8||size>80)throw Error('节点尺寸需在 8–80');point.symbolSize=size;}
  if(changed('value')){const next=numeric(v.value);if(series.type==='gauge'&&(next<(series.min??0)||next>(series.max??100)))throw Error('数值须在仪表盘范围内');if(object(point))point.value=next;else owner[index]=next;}
  if(editedVector){if(object(point))point.value=editedVector;else owner[index]=editedVector;}
  if(changed('bubble-diameter')){
   const diameter=numeric(v['bubble-diameter']);
   if(diameter<1||diameter>120)throw Error('气泡直径需在 1–120 像素内');
   const current=owner[index],next=object(current)?current:{value:current};
   next.symbolSize=diameter;owner[index]=next;
  }
  if(changed('color')&&colorsValid(v.color)){
   const current=owner[index],next=object(current)?current:{value:current};
   next.itemStyle={...next.itemStyle,color:v.color};owner[index]=next;
  }
  return save(changed('value'));
 }};
}

export function mountVisualChartEditing({kind,preview,host,getSource,apply,canvas=false}:Args){
 let pending:Selection|null=null,bindings:Binding[]=[],renderedSource='',disposed=false;
 let targets=new Map<Element,Binding>(),selected:Element|undefined;
 let pointer:{x:number;y:number}|undefined,connection:'off'|'first'|'second'='off',origin:number|undefined,inlineField:Field|undefined;
 let show:'properties'|'inline'|null=null;
 const layoutSvg=canvas&&kind==='svg';
 const chosen=new Set<number>(),past:string[]=[],future:string[]=[];
 let expectedHistory='',skipClick=false;
 type KeyboardRestore={source:string;focusIndex:number;indices:number[];nodeId?:string;tag?:string};
 let keyboardMove:KeyboardRestore|undefined;
 type DragItem={index:number;el:SVGGraphicsElement;matrix:DOMMatrix;prior:string|null;dx:number;dy:number};
 let drag:{id:number;x:number;y:number;items:DragItem[];root:SVGSVGElement;started:boolean}|undefined;
 const liveSvg=()=>preview.querySelector<SVGSVGElement>('svg.studio-visual-inline-svg');
 const liveItems=()=>{const svg=liveSvg();return svg?svgCanvasItems(svg):[];};
 function paintChosen(){
  if(!layoutSvg)return;
  liveItems().forEach((el,i)=>{el.classList.toggle('studio-svg-picked',chosen.has(i));});
 }
 host.classList.add('studio-visual-attributes');preview.classList.add('studio-visual-chart-preview');
 if(canvas){host.classList.add('studio-chart-canvas-controls');preview.classList.add('studio-chart-canvas');if(!preview.hasAttribute('tabindex'))preview.tabIndex=0;}
 const heading=document.createElement('strong'),hint=document.createElement('p'),form=document.createElement('form'),error=document.createElement('small');
 heading.textContent='图中编辑';hint.textContent='点击图里的文字、节点、连线或数据标记，修改它的属性。';
 hint.className='studio-visual-chart-hint';form.className='studio-visual-chart-form';form.hidden=true;error.className='studio-visual-chart-error';error.setAttribute('role','status');
 const inlinePadding=document.createElement('div');inlinePadding.className='studio-chart-inline-padding';inlinePadding.setAttribute('aria-hidden','true');
 const overlay=document.createElement('div'),tools=document.createElement('div'),panel=document.createElement('div'),inlineBox=document.createElement('div'),inlineInput=document.createElement('input');
 overlay.className='studio-chart-canvas-layer';tools.className='studio-chart-context-tools';panel.className='studio-chart-context-panel';
 inlineBox.className='studio-chart-inline';inlineInput.type='text';inlineInput.spellcheck=false;
 const toolsIcon=(icon:string,label:string,onClick:()=>void,visibleLabel=false)=>{
  const button=document.createElement('button'),i=document.createElement('i');button.type='button';button.className='studio-chart-icon';button.title=label;button.setAttribute('aria-label',label);
  i.className='codicon codicon-'+icon;i.setAttribute('aria-hidden','true');button.append(i);
  if(visibleLabel){const text=document.createElement('span');text.textContent=label;button.append(text);}
  button.addEventListener('click',onClick);return button;
 };
 const edit=toolsIcon('edit','修改图中文字',()=>startInline());
 const props=toolsIcon('settings-gear','修改图形属性',()=>{
  if(!pending||!pending.fields.length)return;if(show==='properties'&&dirty()){showError('请先应用或取消当前图形改动。');return;}show=show==='properties'?null:'properties';form.hidden=show!=='properties';panel.hidden=form.hidden;
  layout();if(show==='properties')(form.querySelector('input,select') as HTMLElement|null)?.focus({preventScroll:true});
 });
 const connect=toolsIcon('git-pull-request','连接到另一个节点',()=>{
  const node=currentNode();if(node===undefined)return;if(dirty()){showError('请先应用或取消当前图形改动。');return;}connection='second';origin=node;show=null;updateCanvasTools();layout();
 });
 const remove=toolsIcon('trash','删除选中项',()=>{
  if(layoutSvg){changeSvg('delete');return;}
  if(kind==='mermaid'&&pending){removeMermaid();return;}
  if(!pending?.dataRef||dirty()||renderedSource!==getSource())return;
  if(!window.confirm(kind==='graph'||dataNetwork?'删除选中的节点或连线？删除节点时会一并删除与它相连的线。':'从图表删除选中项？'))return;
  try{submit(removeDataCanvasObject(kind,renderedSource,pending.dataRef));}catch(e){showError(e);}
 });
 tools.append(edit,props,connect,remove);panel.append(form);
 const inlineApply=toolsIcon('check','应用文字',()=>commitInline());const inlineCancel=toolsIcon('close','取消图中文字修改',()=>cancelInline());
 inlineInput.setAttribute('aria-label','在图上编辑文字');inlineBox.append(inlineInput,inlineApply,inlineCancel);
 overlay.append(tools,panel,inlineBox);
 const toolbar=document.createElement('div');toolbar.className='studio-chart-canvas-toolbar';
 const type=document.createElement('select');type.setAttribute('aria-label','新增图形类型');
 const add=toolsIcon('add','添加形状',()=>{
  if(!renderedSource||renderedSource!==getSource())return;if(dirty()){showError('请先应用或取消当前图形改动。');return;}
  try{submit(appendCanvasObject(kind,renderedSource,type.value as CanvasShape,pending?.node));}catch(e){showError(e);}
 },true);
 const group=toolsIcon('layers','编组',()=>changeSvg('group'),true);
 const ungroup=toolsIcon('split-horizontal','取消编组',()=>changeSvg('ungroup'));
 const forward=toolsIcon('arrow-up','置于顶层',()=>changeSvg('front'));
 const backward=toolsIcon('arrow-down','置于底层',()=>changeSvg('back'));
 const undoSvg=toolsIcon('discard','撤销图形操作',()=>historyCanvas(false));
 const redoSvg=toolsIcon('redo','重做图形操作',()=>historyCanvas(true));
 const removeSvg=toolsIcon('trash','删除所选图形',()=>changeSvg('delete'));
 const link=toolsIcon('git-pull-request','连接',()=>{
  if(dirty()){showError('请先应用或取消当前图形改动。');return;}
  if(connection!=='off'){connection='off';origin=undefined;}
  else{const node=currentNode();connection=node===undefined?'first':'second';origin=node;show=null;}
  updateCanvasTools();layout();
 },true);
 let dataNetwork=false,structure:ReturnType<typeof canvasStructure>=null,additionsKey='';
 const dataAddChoice=document.createElement('select');dataAddChoice.setAttribute('aria-label','新增项目类型');
 const dataAdd=toolsIcon('add','添加数据',()=>{
  if(dirty()){showError('请先应用或取消当前图形改动。');return;}
  try{submit(addDataCanvasObject(kind,renderedSource,dataAddChoice.value,pending?.dataRef));}catch(e){showError(e);}
 },true);dataAdd.classList.add('studio-data-canvas-add');
 const styles=document.createElement('details'),stylesButton=document.createElement('summary'),stylesBody=document.createElement('div');
 styles.className='studio-data-canvas-appearance';stylesButton.className='studio-chart-icon';
 const styleIcon=document.createElement('i');styleIcon.className='codicon codicon-symbol-color';styleIcon.setAttribute('aria-hidden','true');
 stylesButton.append(styleIcon,'外观');styles.append(stylesButton,stylesBody);
 const updateDataTools=()=>{
  const additions=dataCanvasAdditions(kind,renderedSource,pending?.dataRef);
  const key=JSON.stringify(additions);
  if(key!==additionsKey){additionsKey=key;const prev=dataAddChoice.value;dataAddChoice.replaceChildren(...additions.map(({key,label})=>new Option(label,key)));if(additions.some(a=>a.key===prev))dataAddChoice.value=prev;}
  dataAdd.hidden=!additions.length;dataAddChoice.hidden=additions.length<2;
  const label=additions.length===1?additions[0].label:'添加';dataAdd.setAttribute('aria-label',label);dataAdd.title=label;dataAdd.querySelector('span')!.textContent=label;
 };
 const placeAppearance=()=>{if(styles.open)stylesBody.style.setProperty('--appearance-left',styles.getBoundingClientRect().left-toolbar.getBoundingClientRect().left+'px');};
 styles.addEventListener('toggle',placeAppearance);
 styles.addEventListener('keydown',event=>{if(event.key==='Escape'&&styles.open){event.stopPropagation();styles.open=false;stylesButton.focus();}});
 const updateToolbar=()=>{if(!canvas)return;
  structure=renderedSource?canvasStructure(kind,renderedSource):null;
  try{dataNetwork=isDataCanvasNetwork(kind,renderedSource);}catch{dataNetwork=false;}
  styles.open=false;stylesBody.replaceChildren();
  try{for(const style of dataCanvasStyles(kind,renderedSource)){
   const label=document.createElement('label'),picker=document.createElement('select');picker.className='studio-data-canvas-style';picker.dataset.style=style.id;picker.setAttribute('aria-label',style.label);
   if(!style.choices.some(([v])=>v===style.current))picker.add(new Option('保留当前',''));
   for(const [v,name] of style.choices)picker.add(new Option(name,v));
   picker.value=style.current;label.append(style.label,picker);stylesBody.append(label);
   picker.onchange=()=>{const next=picker.value;picker.value=style.current;if(!next)return;
    if(dirty()){showError('请先应用或取消当前图形改动。');return;}
    try{submit(setDataCanvasStyle(kind,renderedSource,style.id,next));}catch(e){showError(e);}
   };
  }}catch(e){showError(e);}
  styles.hidden=!stylesBody.childElementCount;
  const prev=type.value;type.replaceChildren(...(structure?.types||[]).map(([v,l])=>new Option(l,v)));if([...type.options].some(x=>x.value===prev))type.value=prev;
  type.hidden=!structure||structure.types.length<2;add.hidden=!structure;link.hidden=!structure?.connect&&!dataNetwork;
  if(structure){add.title=structure.newLabel;add.setAttribute('aria-label',structure.newLabel);add.querySelector('span')!.textContent=structure.newLabel;}
  updateCanvasTools();
 };
 function updateCanvasTools(){
  if(!canvas)return;
  link.setAttribute('aria-pressed',String(connection!=='off'));
  props.hidden=!pending?.fields.length;
  const svg=liveSvg(),items=svg?svgCanvasItems(svg):[];
  const sorted=[...chosen],canGroup=sorted.length>1&&sorted.every(i=>items[i]?.parentElement===items[sorted[0]]?.parentElement&&!items[i]?.hasAttribute('data-studio-from'));
  group.hidden=!layoutSvg;group.disabled=!canGroup;
  for(const b of [ungroup,forward,backward,removeSvg])b.hidden=!layoutSvg;
  undoSvg.hidden=redoSvg.hidden=!layoutSvg&&!past.length&&!future.length;
  ungroup.disabled=!sorted.length||sorted.some(i=>!items[i]?.hasAttribute('data-studio-group'));
  forward.disabled=backward.disabled=removeSvg.disabled=!chosen.size;
  undoSvg.disabled=!past.length;redoSvg.disabled=!future.length;
  hint.textContent=connection==='first'?'先点起点，再点终点。再点「连接」退出。':connection==='second'?'点选要连接到的节点。Esc 取消。':layoutSvg?'拖动摆放 · Shift 多选 · 双击改字':'双击改字，单击选中图形。';
  const field=editableLabel(),editLabel=field?.type==='number'?'修改图中数值':'修改图中文字';
  edit.hidden=!field;
  if(edit.title!==editLabel){edit.title=editLabel;edit.setAttribute('aria-label',editLabel);}
  connect.hidden=(!structure?.connect&&!dataNetwork)||currentNode()===undefined;
  try{remove.hidden=layoutSvg?!chosen.size:kind==='mermaid'?!mermaidRemovalKey():!dataCanvasCanRemove(kind,renderedSource,pending?.dataRef);updateDataTools();}
  catch{remove.hidden=dataAdd.hidden=dataAddChoice.hidden=true;}
  tools.hidden=!pending||connection!=='off'||show==='inline';
  panel.hidden=show!=='properties'||!pending;
  form.hidden=panel.hidden;inlineBox.hidden=show!=='inline'||!pending;
  const feedbackParent=panel.hidden?host:panel;
  if(error.parentElement!==feedbackParent)feedbackParent.append(error);
 }
 if(canvas){add.hidden=type.hidden=link.hidden=true;toolbar.append(add,type,dataAdd,dataAddChoice,link,group,ungroup,forward,backward,removeSvg,undoSvg,redoSvg,styles,hint);host.replaceChildren(toolbar,error);}
 else host.replaceChildren(heading,hint,form,error);
 const showError=(e:unknown)=>{
  error.textContent=e instanceof Error?e.message:String(e);
  if(canvas&&show==='inline')inlineInput.setCustomValidity(error.textContent);
  else if(canvas&&show==='properties'){
   layout();
   if(error.parentElement===panel)panel.scrollTop=Math.max(0,error.offsetTop+error.offsetHeight+5-panel.clientHeight);
  }
 };
 const graphicRect=():DOMRect|null=>selected?.isConnected?selected.getBoundingClientRect():pointer?new DOMRect(pointer.x,pointer.y,1,1):null;
 const relative=(n:number,v:number,max:number)=>Math.max(n,Math.min(v,Math.max(n,max)));
 function layout(){
  if(!canvas)return;
  updateCanvasTools();placeAppearance();
  const r=graphicRect();if(!r||!preview.isConnected||!overlay.isConnected)return;
  const p=preview.getBoundingClientRect(),sx=preview.scrollLeft,sy=preview.scrollTop,k=5;
  const x=r.left-p.left,y=r.top-p.top;
  const showTools=tools.offsetWidth||110,hh=tools.offsetHeight||29;
  tools.style.left=(sx+relative(k,x+r.width/2-showTools/2,preview.clientWidth-showTools-k))+'px';
  tools.style.top=(sy+relative(k,y>hh+8?y-hh-4:y+r.height+4,preview.clientHeight-hh-k))+'px';
  const fw=Math.min(260,preview.clientWidth-2*k),fh=Math.min(panel.offsetHeight||170,preview.clientHeight-k*2);
  panel.style.left=(sx+relative(k,x+r.width+7,preview.clientWidth-fw-k))+'px';
  panel.style.top=(sy+relative(k,y+r.height+6,preview.clientHeight-fh-k))+'px';
  const iw=Math.min(preview.clientWidth-2*k,Math.max(150,r.width+66)),ih=inlineBox.offsetHeight||31;
  inlineBox.style.width=iw+'px';inlineBox.style.left=(sx+relative(k,x,preview.clientWidth-iw-k))+'px';
  inlineBox.style.top=(sy+relative(k,y+(r.height-ih)/2,preview.clientHeight-ih-k))+'px';
 }
 const submit=(value:string,nudge?:Omit<KeyboardRestore,'source'>)=>{
  if(renderedSource!==getSource())return;
  if(layoutSvg)value=finishSvgLayout(value);
  if(value===renderedSource)return;
  if(!canvas){apply(value);return;}
  const before=renderedSource,priorExpected=expectedHistory;
  keyboardMove=nudge?{...nudge,source:value}:undefined;
  expectedHistory=value;
  try{apply(value);}catch(e){keyboardMove=undefined;expectedHistory=priorExpected;throw e;}
  past.push(before);if(past.length>40)past.shift();future.length=0;
  updateCanvasTools();
 };
 function historyCanvas(redo:boolean){
  if(!canvas||!renderedSource||renderedSource!==getSource())return;
  if(dirty()){showError('请先应用或取消当前图形改动。');return;}
  const from=redo?future:past,to=redo?past:future,value=from.pop();if(value===undefined)return;
  const before=renderedSource,priorExpected=expectedHistory;
  expectedHistory=value;
  try{apply(value);to.push(before);updateCanvasTools();}
  catch(e){from.push(value);expectedHistory=priorExpected;showError(e);}
 }
 function changeSvg(type:'delete'|'group'|'ungroup'|'front'|'back'){
  if(!layoutSvg||!chosen.size||renderedSource!==getSource())return;
  if(dirty()){showError('请先应用或取消当前图形改动。');return;}
  try{submit(applySvgLayout(renderedSource,{type,indices:[...chosen]}));}catch(e){showError(e);}
 }
 function mermaidRemovalKey(){
  if(kind!=='mermaid')return undefined;
  const match=/^(node|edge|extra)-(\d+)$/.exec(pending?.key||'');if(!match)return undefined;
  const index=Number(match[2]),d=parseStructuredDiagram(renderedSource);
  if(match[1]==='node'&&d?.nodes.length===1)return undefined;
  return {type:match[1],index};
 }
 function removeMermaid(){
  if(dirty()||renderedSource!==getSource())return;
  const selection=mermaidRemovalKey();if(!selection)return;
  try{
   const d=parseStructuredDiagram(renderedSource);
   if(d&&selection.type==='edge'){d.edges.splice(selection.index,1);submit(structuredDiagramText(d));}
   else if(d&&selection.type==='node'&&d.nodes.length>1){
    const node=d.nodes[selection.index];if(!node)return;
    const incident=d.edges.filter(e=>e.from===node.id||e.to===node.id);
    if(incident.length&&!window.confirm('删除这个节点及其 '+incident.length+' 条连线？'))return;
    d.nodes.splice(selection.index,1);d.edges=d.edges.filter(e=>e.from!==node.id&&e.to!==node.id);submit(structuredDiagramText(d));
   }else if(selection.type==='extra'){
    const extra=parseExtraDiagram(renderedSource),row=extra?.rows[selection.index];if(!extra||!row)return;
    const rejected=row.type==='task'&&extra.rows.some(r=>r.values.start?.startsWith('after ')&&r.values.start.slice(6).split(' ').includes(row.values.id));
    if(rejected)throw Error('其他任务仍依赖它，请先调整那些任务的起始关系。');
    const depend=row.type==='block'?extra.rows.filter(r=>r!==row&&[r.values.owner,r.values.source,r.values.target].includes(row.values.id)):[];
    if(depend.length&&!window.confirm('一并删除这个元素的字段和关联连线？'))return;
    // A mind-map parent cannot be removed while it owns children; preserve hierarchy.
    if(extra.family==='mindmap'&&row.type==='node'&&Number(extra.rows[selection.index+1]?.values.depth)>Number(row.values.depth))throw Error('请先移动或删除其子节点。');
    extra.rows=extra.rows.filter(r=>r!==row&&!depend.includes(r));submit(writeExtraDiagram(extra));
   }
  }catch(e){showError(e);}
 }
 const currentNode=()=>{if(layoutSvg){const svg=liveSvg(),idx=pending?.svgIndex,el=idx===undefined?undefined:liveItems()[idx];return svg&&el&&svgCanConnect(el,svg)?idx:undefined;}const m=/^node-(\d+)$/.exec(pending?.key||'');const ref=pending?.dataRef;return dataNetwork&&ref&&!ref.edge?ref.index:pending?.canConnect===false?undefined:pending?.node??(kind==='mermaid'&&m?Number(m[1]):undefined);};
 const editableLabel=()=>{
  const f=pending?.fields;if(!f)return;
  const inlineKey=pending?.inlineKey;if(inlineKey===null)return undefined;if(inlineKey)return f.find(x=>x.key===inlineKey);
  const name=f.find(v=>!v.options&&!v.type&&['label','text','name','period','member','id'].includes(v.key));
  const value=f.find(v=>v.type==='number'&&['value','value-2','value-0'].includes(v.key));
  return pending?.dataRef&&!pending.dataRef.item&&(kind==='echarts'||kind==='graph')&&selected&&!['text','tspan'].includes(selected.localName)?value??name:name??value;
 };
 const dirty=()=>!!pending&&((show==='inline'&&inlineField&&inlineInput.value!==inlineField.value)||(!form.hidden&&pending.fields.some(f=>new FormData(form).get(f.key)!==f.value)));
 function startInline(target?:Element){
  const f=editableLabel();if(!canvas||!f||renderedSource!==getSource())return;
  if(dirty()&&show!=='inline'){showError('请先应用或取消当前图形改动。');return;}
  if(show==='inline')return;
  if(target)selected=target;
  show='inline';inlineField=f;inlineInput.inputMode=f.type==='number'?'decimal':'text';inlineInput.setAttribute('aria-label',f.type==='number'?'在图上编辑数值':'在图上编辑文字');inlineInput.setAttribute('aria-description',f.label);inlineInput.setCustomValidity('');inlineInput.value=f.value;error.textContent='';
  // A mirrored actor near the last chart line needs a little trailing scroll
  // room: move the figure within its viewport before drawing the input on top.
  const bounds=preview.getBoundingClientRect(),rect=graphicRect();
  if(rect){
   const mid=rect.top+rect.height/2,top=bounds.top+25,bottom=bounds.top+preview.clientHeight-25;
   if(mid>bottom){preview.append(inlinePadding);preview.scrollTop+=mid-bottom;}
   else if(mid<top)preview.scrollTop-=top-mid;
  }
  layout();
  inlineInput.focus({preventScroll:true});inlineInput.select();
 }
 function restoreObjectFocus(){
  if((selected instanceof HTMLElement||selected instanceof SVGElement)&&selected.isConnected&&selected.hasAttribute('tabindex'))selected.focus({preventScroll:true});
 }
 function cancelInline(){show=null;inlineField=undefined;inlineInput.setCustomValidity('');error.textContent='';layout();selected?.setAttribute('aria-selected','true');restoreObjectFocus();}
 function commitInline(){
  if(!pending||!inlineField||renderedSource!==getSource())return;
  if(inlineInput.value===inlineField.value){cancelInline();return;}
  try{const v=Object.fromEntries(pending.fields.map(x=>[x.key,x.value]));v[inlineField.key]=inlineInput.value;submit(pending.serialize(v));}
  catch(e){showError(e);inlineInput.reportValidity();}
 }
 inlineInput.addEventListener('input',()=>{inlineInput.setCustomValidity('');error.textContent='';});
 inlineInput.addEventListener('keydown',event=>{
  if(event.isComposing)return;
  if(event.key==='Enter'){event.preventDefault();event.stopPropagation();commitInline();}
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();cancelInline();}
 });
 function select(make:()=>Selection|null,element?:Element){
  let next:Selection|null;try{next=make();}catch(e){showError(e);return;}
  if(!next||next.key===pending?.key&&element===selected)return;
  if(canvas&&dirty()){showError('请先应用或取消当前图形改动。');return;}
  selected?.classList.remove('studio-visual-chart-selected');
  selected?.removeAttribute('aria-selected');selected=element;
  selected?.classList.add('studio-visual-chart-selected');selected?.setAttribute('aria-selected','true');
  pending=next;error.textContent='';form.hidden=canvas;form.replaceChildren();show=null;
  const title=document.createElement('span');title.className='studio-visual-chart-selection-title';title.textContent=next.label;form.append(title);
  for(const f of next.fields){
   const label=document.createElement('label'),caption=document.createElement('span');caption.textContent=f.label;
   const input=f.options?document.createElement('select'):document.createElement('input');
   if(input instanceof HTMLSelectElement)for(const [v,l] of f.options!)input.add(new Option(l,v));
   else{input.type=f.type||'text';if(f.type==='number')input.step='any';}
   input.name=f.key;input.setAttribute('aria-label',f.label);input.value=f.value;label.append(caption,input);form.append(label);
  }
  const submitButton=document.createElement('button');submitButton.type='submit';submitButton.className='button primary studio-visual-chart-apply';submitButton.textContent='应用到预览';form.append(submitButton);
  if(canvas){
   const cancel=toolsIcon('close','取消属性修改',()=>{for(const f of next!.fields){const input=form.elements.namedItem(f.key) as HTMLInputElement|HTMLSelectElement;if(input)input.value=f.value;}show=null;error.textContent='';layout();restoreObjectFocus();});
   cancel.classList.add('studio-visual-chart-cancel');form.append(cancel);layout();
  }
 }
 form.addEventListener('input',()=>{if(canvas&&show==='properties'&&error.textContent){error.textContent='';layout();}});
 form.addEventListener('submit',event=>{
  event.preventDefault();if(!pending||renderedSource!==getSource())return;
  try{const values=Object.fromEntries(new FormData(form)) as Record<string,string>;submit(pending.serialize(values));}
  catch(e){showError(e);}
 });
 const findTarget=(target:EventTarget|null)=>{
  if(!(target instanceof Element)||target.closest('button,input,select,.studio-chart-canvas-layer'))return;
  let el:Element|null=target;
  while(el&&el!==preview){const match=targets.get(el);if(match)return {match,el};el=el.parentElement;}
 };
 function svgTarget(raw:EventTarget|null,grouped=true){
  let found=findTarget(raw);
  const svg=liveSvg();if(!svg||!found)return found;
  if(grouped){let wrapper=found.el.closest('g[data-studio-group]');while(wrapper){const outer=wrapper.parentElement?.closest('g[data-studio-group]');if(!outer)break;wrapper=outer;}
   if(wrapper){const match=targets.get(wrapper);if(match)found={el:wrapper,match};}
  }
  return found;
 }
 function pickSvg(event:Pick<MouseEvent,'shiftKey'>,found:NonNullable<ReturnType<typeof findTarget>>){
  const index=found.match.make()?.svgIndex,svg=liveSvg();if(index===undefined||!svg||!svgCanLayout(found.el,svg)||dirty())return;
  if(event.shiftKey&&connection==='off'){if(chosen.has(index))chosen.delete(index);else chosen.add(index);}
  else{chosen.clear();chosen.add(index);}
  paintChosen();layout();
 }
 function onDomSelect(event:MouseEvent){
  if(skipClick){skipClick=false;return;}
  const found=layoutSvg?svgTarget(event.target):findTarget(event.target);
  if(!found){if(layoutSvg&&!dirty()&&connection==='off'&&event.target instanceof Element&&event.target.closest('svg.studio-visual-inline-svg')){clearSelection();}return;}
  if(layoutSvg){
   const svg=liveSvg();if(svg&&!svgCanLayout(found.el,svg)){if(!dirty()&&connection==='off')clearSelection();return;}
   pickSvg(event,found);
  }
  pointer={x:event.clientX,y:event.clientY};
  select(found.match.make,found.el);
  finishConnection();
 }
 function finishConnection(focus?:Omit<KeyboardRestore,'source'>){
  if(!canvas||connection==='off'||dirty())return;
  const node=currentNode();
  if(node===undefined){showError('请选择图中的节点或参与者。');return;}
  if(connection==='first'){connection='second';origin=node;updateCanvasTools();return;}
  if(origin!==undefined){
   try{submit(layoutSvg?applySvgLayout(renderedSource,{type:'connect',from:origin,to:node}):dataNetwork?connectDataCanvasNodes(kind,renderedSource,origin,node):appendCanvasConnection(renderedSource,origin,node),focus);}
   catch(e){showError(e);}
  }
 }
 function onDouble(event:MouseEvent){
  if(!canvas||connection!=='off')return;
  const hit=layoutSvg?svgTarget(event.target,false):findTarget(event.target);if(!hit||dirty())return;
  event.preventDefault();select(hit.match.make,hit.el);startInline(hit.el);
 }
 function clearSelection(){
  chosen.clear();paintChosen();selected?.classList.remove('studio-visual-chart-selected');selected?.removeAttribute('aria-selected');
  selected=undefined;pending=null;show=null;layout();
 }
 function onKey(event:KeyboardEvent){
  const typing=event.isComposing||(event.target instanceof Element&&event.target.closest('input,textarea,select,[contenteditable]'));
  if(canvas&&!typing&&!event.altKey&&(event.ctrlKey||event.metaKey)&&['z','y'].includes(event.key.toLowerCase())){
   event.preventDefault();event.stopPropagation();historyCanvas(event.key.toLowerCase()==='y'||event.shiftKey);return;
  }
  if(layoutSvg&&!typing){
   if(event.key==='Delete'&&chosen.size){event.preventDefault();event.stopPropagation();changeSvg('delete');return;}
   if(event.key==='Escape'&&chosen.size&&!show&&connection==='off'){event.preventDefault();event.stopPropagation();clearSelection();return;}
   const dir=({ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]} as Record<string,number[]>)[event.key];
   if(dir&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!dirty()&&connection==='off'){
    const root=liveSvg(),raw=findTarget(event.target),item=svgTarget(event.target);
    const focused=item?.match.make()?.svgIndex;
    const nodes=liveItems();
    const movable=(index:number)=>!!root&&!!nodes[index]&&svgCanLayout(nodes[index],root)&&!nodes[index].hasAttribute('data-studio-from');
    const indices=(focused!==undefined&&(!chosen.has(focused)||!chosen.size)?[focused]:[...chosen]).filter(movable);
    if(indices.length){
     event.preventDefault();event.stopPropagation();
     const step=event.shiftKey?10:1,focusIndex=raw?.match.make()?.svgIndex??indices[0];
     try{
      submit(applySvgLayout(renderedSource,{type:'move',moves:indices.map(index=>({index,dx:step*dir[0],dy:step*dir[1]}))}),{focusIndex,indices});
     }catch(e){showError(e);}
     return;
    }
   }
  }
  if(event.key==='Escape'&&canvas&&(show||connection!=='off')){
   event.preventDefault();event.stopPropagation();
   if(show==='inline')cancelInline();else if(show==='properties')form.querySelector<HTMLButtonElement>('.studio-visual-chart-cancel')?.click();
   connection='off';origin=undefined;layout();return;
  }
  if((event.key==='Enter'||event.key===' ')&&event.target instanceof Element&&targets.has(event.target)){
   event.preventDefault();
   if(canvas&&connection!=='off'){
    const found=layoutSvg?svgTarget(event.target):findTarget(event.target);if(!found||dirty())return;
    if(layoutSvg)pickSvg(event,found);
    select(found.match.make,found.el);
    const nodeId=layoutSvg?found.el.closest('[data-studio-node]')?.getAttribute('data-studio-node'):undefined;
    const restore=layoutSvg&&nodeId?{nodeId,tag:event.target.localName,focusIndex:found.match.make()?.svgIndex??0,indices:[]}:undefined;
    finishConnection(restore);
    return;
   }
   select(targets.get(event.target)!.make,event.target);
   if(canvas){if(editableLabel())startInline();else props.click();}
   else (form.querySelector('input,select') as HTMLElement|null)?.focus();
  }
 }
 const rememberPointer=(event:PointerEvent)=>{
  pointer={x:event.clientX,y:event.clientY};
  if(!layoutSvg||event.button!==0||event.shiftKey||dirty()||connection!=='off')return;
  const found=svgTarget(event.target),root=liveSvg();if(!found||!root||!svgCanLayout(found.el,root)||found.el.hasAttribute('data-studio-from'))return;
  const index=found.match.make()?.svgIndex;if(index===undefined)return;
  const all=liveItems(),indices=chosen.has(index)?[...chosen]:[index];
  const items:DragItem[]=indices.flatMap(i=>{
   const el=all[i],parent=el?.parentElement as unknown as SVGGraphicsElement|null;
   const matrix=parent?.getScreenCTM?.();
   if(!el||!matrix||!svgCanLayout(el,root)||el.hasAttribute('data-studio-from')||indices.some(j=>j!==i&&all[j]?.contains(el)))return [];
   return [{index:i,el,matrix,prior:el.getAttribute('transform'),dx:0,dy:0}];
  });
  if(items.length)drag={id:event.pointerId,x:event.clientX,y:event.clientY,items,root,started:false};
 };
 const moveSvg=(event:PointerEvent)=>{
  if(!drag||drag.id!==event.pointerId)return;
  if(!drag.started&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<4)return;
  if(!drag.started){
   drag.started=true;preview.setPointerCapture(event.pointerId);preview.classList.add('studio-svg-dragging');
   chosen.clear();drag.items.forEach(x=>chosen.add(x.index));paintChosen();tools.hidden=true;
  }
  const r=drag.root.getBoundingClientRect(),pX=Math.max(r.left,Math.min(event.clientX,r.right)),pY=Math.max(r.top,Math.min(event.clientY,r.bottom));
  try{
   for(const x of drag.items){
    const start=svgLocalPoint(x.matrix,drag.x,drag.y),end=svgLocalPoint(x.matrix,pX,pY);
    x.dx=end.x-start.x;x.dy=end.y-start.y;svgPreviewMove(x.el,x.dx,x.dy,x.prior);
   }
   refreshSvgConnections(drag.root);
  }catch(e){stopDrag(false);showError(e);}
 };
 function stopDrag(commit:boolean){
  const run=drag;if(!run)return;drag=undefined;
  if(!run.started)return;
  preview.classList.remove('studio-svg-dragging');if(preview.hasPointerCapture(run.id))preview.releasePointerCapture(run.id);
  for(const x of run.items)if(x.prior===null)x.el.removeAttribute('transform');else x.el.setAttribute('transform',x.prior);
  refreshSvgConnections(run.root);
  if(commit){skipClick=true;setTimeout(()=>{skipClick=false;},0);
   try{submit(applySvgLayout(renderedSource,{type:'move',moves:run.items}));}catch(e){showError(e);}
  }
  layout();
 }
 const releaseSvg=(e:PointerEvent)=>{if(drag?.id===e.pointerId)stopDrag(e.type==='pointerup');};
 if(layoutSvg){window.addEventListener('pointermove',moveSvg);window.addEventListener('pointerup',releaseSvg);window.addEventListener('pointercancel',releaseSvg);}
 preview.addEventListener('click',onDomSelect);preview.addEventListener('keydown',onKey);
 if(canvas){
  preview.addEventListener('dblclick',onDouble);preview.addEventListener('pointerdown',rememberPointer);preview.addEventListener('scroll',layout,{passive:true});window.addEventListener('resize',layout);
 }
 const unbind=bindRichChartSelection(preview,(hit,element,double,position)=>{
  if(renderedSource!==getSource()||element&&targets.has(element))return;
  if(position)pointer=position;
  if(double&&(connection!=='off'||dirty()))return;
  select(()=>jsonChartHit(kind,renderedSource,hit),element);
  if(double){
   if(pending?.inlineKey===null){if(show!=='properties')props.click();}
   else startInline(element);
  }else finishConnection();
 });
 const matchDom=()=>{
  targets=new Map();
  const byLabel=new Map<string,Binding[]>();
  for(const b of bindings){
   const direct=b.target||(b.selector&&b.index!==undefined?preview.querySelectorAll(b.selector)[b.index]:undefined);
   if(direct&&preview.contains(direct))targets.set(direct,b);
   if(!direct&&normalized(b.label)){
    const key=normalized(b.label),all=byLabel.get(key)||[];all.push(b);byLabel.set(key,all);
   }
  }
  const uniqueLabels=new Map<string,number>();
  if(bindings.some(b=>b.uniqueText))for(const item of preview.querySelectorAll('svg text')){
   const key=normalized(item.textContent);uniqueLabels.set(key,(uniqueLabels.get(key)??0)+1);
  }
  for(const el of preview.querySelectorAll('svg text,svg tspan,svg .nodeLabel,svg .edgeLabel,svg foreignObject span,.qy-rich-title')){
   if(targets.has(el))continue;
   const key=normalized(el.textContent),label=byLabel.get(key);
   if(label?.length===1&&(!label[0].uniqueText||el.localName==='text'&&uniqueLabels.get(key)===1))targets.set(el,label[0]);
  }
  // Limit tab stops. Advanced forms also support keyboard navigation through
  // large graphs and graphics containing repeated labels.
  let tabStops=0;
  for(const [el,b] of targets){el.classList.add('studio-visual-chart-target');if(tabStops++<40){el.setAttribute('tabindex','0');el.setAttribute('role','button');el.setAttribute('aria-label','编辑图形 · '+(b.label||b.make()?.label||'属性'));}}
 };
 return {
  hasUnapplied:()=>!!dirty(),
  refresh(){
   if(disposed)return;
   if(selected){selected.classList.remove('studio-visual-chart-selected');selected.removeAttribute('aria-selected');}
   pending=null;selected=undefined;inlineField=undefined;show=null;connection='off';origin=undefined;bindings=[];form.hidden=true;form.replaceChildren();error.textContent='';renderedSource=getSource();
   chosen.clear();if(canvas&&expectedHistory&&expectedHistory!==renderedSource){past.length=0;future.length=0;expectedHistory='';}
   try{
    if(kind==='mermaid')mermaidBindings(renderedSource,preview,bindings);
    else if(kind==='svg')svgBindings(renderedSource,preview,bindings);
    else jsonBindings(kind,renderedSource,bindings);
    matchDom();
    const nudge=keyboardMove;keyboardMove=undefined;
    const focused=document.activeElement;
    if(nudge?.source===renderedSource&&(!focused||focused===document.body||focused===preview)){
     const items=liveItems();
     const sameNode=(item:Element)=>!!nudge.nodeId&&item.closest('[data-studio-node]')?.getAttribute('data-studio-node')===nudge.nodeId;
     const target=nudge.nodeId?items.find(item=>sameNode(item)&&item.localName===nudge.tag&&item.hasAttribute('tabindex'))
       :items[nudge.focusIndex]??items[nudge.indices[0]];
     if(target&&targets.has(target)){
      if(nudge.nodeId){
       const group=items.findIndex(item=>item.getAttribute('data-studio-node')===nudge.nodeId);
       if(group>=0)chosen.add(group);
      }else nudge.indices.forEach(index=>{if(items[index])chosen.add(index);});
      paintChosen();target.focus({preventScroll:true});
     }
    }
   }catch(e){keyboardMove=undefined;showError(e);}
   const supported=bindings.length||kind==='echarts'||kind==='graph';
   if(canvas){preview.append(overlay);updateToolbar();if(!supported)hint.textContent='这张图暂无可直接选中的元素，请展开高级设置。';}
   else hint.textContent=supported?'点击图形、文字或连线，在这里修改属性。' : '这张图暂无可直接选中的元素，请使用数据与样式。';
  },
  suspend(){stopDrag(false);chosen.clear();inlinePadding.remove();pending=null;selected=undefined;renderedSource='';show=null;connection='off';origin=undefined;form.hidden=true;form.replaceChildren();error.textContent='';targets.clear();overlay.remove();updateToolbar();},
  dispose(){
   disposed=true;stopDrag(false);if(layoutSvg){window.removeEventListener('pointermove',moveSvg);window.removeEventListener('pointerup',releaseSvg);window.removeEventListener('pointercancel',releaseSvg);}unbind();preview.removeEventListener('click',onDomSelect);preview.removeEventListener('keydown',onKey);
   if(canvas){preview.removeEventListener('dblclick',onDouble);preview.removeEventListener('pointerdown',rememberPointer);preview.removeEventListener('scroll',layout);window.removeEventListener('resize',layout);}
   targets.clear();overlay.remove();inlinePadding.remove();
  },
 };
}
