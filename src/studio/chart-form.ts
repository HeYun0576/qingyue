import {mountExtraDiagramStructure,mountMermaidStructure,mountSvgStructure} from './diagram-form';
import {parseRichJson} from '../renderer/rich-spec.mjs';
import {safeSvg} from '../assets/images';

const COLOR=/^#[a-f\d]{6}$/i;
const DEFAULT_COLORS=['#526dd8','#2fa58f','#edab57','#df6982','#9173cc'];
export function mountChartForm(host:HTMLElement,kind:string,source:string,changed:()=>void){
 const group=(name:string)=>{const root=document.createElement('details'),title=document.createElement('summary');title.textContent=name;root.append(title);host.append(root);return root;};
 const field=(root:HTMLElement,name:string,value:string,type='text')=>{
  const row=document.createElement('label'),title=document.createElement('span'),input=document.createElement('input');
  title.textContent=name;input.type=type;input.value=value;input.addEventListener('input',changed);
  row.append(title,input);root.append(row);return input;
 };
 function palette(root:HTMLElement,initial:string[],label='配色'){
  const list=document.createElement('div');list.className='studio-color-list';const selections:HTMLInputElement[]=[];
  const add=document.createElement('button');add.type='button';add.className='button ghost';add.textContent='添加颜色';
  const remove=document.createElement('button');remove.type='button';remove.className='button ghost';remove.textContent='移除最后一种';
  let edited=false;
  const push=(value:string)=>{
   const fieldInput=field(list,label+' '+(selections.length+1),value,'color');
   fieldInput.addEventListener('input',()=>{edited=true;});
   selections.push(fieldInput);add.disabled=selections.length>=12;remove.disabled=!selections.length;
  };
  initial.slice(0,12).forEach(push);root.append(list,add,remove);remove.disabled=!selections.length;
  add.onclick=()=>{edited=true;push(DEFAULT_COLORS[selections.length%DEFAULT_COLORS.length]);changed();};
  remove.onclick=()=>{edited=true;selections.pop()?.parentElement?.remove();add.disabled=false;remove.disabled=!selections.length;changed();};
  // Native color inputs normalize hex case and the editor only displays 12
  // colors. Neither is an instruction to recolor a chart when only its title changed.
  return ()=>edited?selections.map(input=>input.value):undefined;
 }
 if(kind==='svg'){
  const svg=new DOMParser().parseFromString(safeSvg(source),'image/svg+xml');if(svg.querySelector('parsererror'))throw Error('无法解析矢量图');
  const fields=group('图中文字');fields.open=true;
  const edits=[...svg.querySelectorAll('text,tspan')].slice(0,180).flatMap((el,i)=>{
   const text=[...el.childNodes].find(n=>n.nodeType===Node.TEXT_NODE&&n.textContent?.trim());
   return text?[{text,initial:text.textContent!,input:field(fields,'文字 '+(i+1),text.textContent!)}]:[];
  });
  const colors=group('替换图中颜色'),refs=[...svg.querySelectorAll('[fill],[stroke],[stop-color]')].flatMap(el=>['fill','stroke','stop-color'].flatMap(key=>{
   const val=el.getAttribute(key);return val&&COLOR.test(val)?[{el,key,val}]:[];
  }));
  const inputs=[...new Set(refs.map(r=>r.val))].slice(0,80).map((val,i)=>({val,input:field(colors,'颜色 '+(i+1),val,'color')}));
  const structure=mountSvgStructure(host,svg,changed);
  return {write:()=>{
   for(const item of edits)item.text.textContent=item.input.value;
   const table=new Map(inputs.map(({val,input})=>[val,input.value]));
   for(const {el,key,val} of refs)if(table.has(val))el.setAttribute(key,table.get(val)!);
   structure();return safeSvg(new XMLSerializer().serializeToString(svg.documentElement));
  }};
 }
 if(kind==='mermaid'){
  // Only bind recognised visible labels. Structural punctuation remains fixed;
  // unrecognised lines are preserved verbatim and remain usable in source mode.
  const structured=mountMermaidStructure(host,source,changed)??mountExtraDiagramStructure(host,source,changed);
  const fields=structured?null:group('节点与标注文字');if(fields)fields.open=true;
  const tint=group('图表配色');tint.open=true;
  const stamp=/^%% qy-studio-accent: (#[0-9a-f]{6})[ \t]*$/im;
  const current=stamp.exec(source)?.[1];
  const shade=field(tint,'强调色',current||'#5279b8','color');
  const reset=document.createElement('button');reset.type='button';reset.className='button ghost';reset.textContent='恢复默认配色';
  let resetColor=false;
  shade.addEventListener('input',()=>{resetColor=false;});
  reset.onclick=()=>{resetColor=true;shade.value='#5279b8';changed();};tint.append(reset);
  const slots:{start:number;end:number;input:HTMLInputElement;initial:string}[]=[];
  const lines=source.split('\n');let offset=0;
  for(const [i,line] of lines.entries()){
   if(fields&&i&&slots.length<120){
    const bracket=[...line.matchAll(/\[([^\[\]]+?)\]|\|([^|]+?)\||\(\(([^()]+?)\)\)|\{([^{}]+?)\}/g)].filter(m=>/[\p{L}\p{N}]/u.test(m[1]??m[2]??m[3]??m[4]??''));
    const free=bracket.length?bracket:[...line.matchAll(/(?:^\s*(?:title|section)\s+|\bas\s+|:\s*)([^\n:]+?)(?=\s*:\s*\S|\s*$)/g)];
    const parts=free.length?free:lines[0].trim()==='mindmap'&&/^\s+[\p{L}]/u.test(line)?[Object.assign([line,line.trim()],{index:0})]:[];
    for(const m of parts){
     const val=m.slice(1).find(v=>v!==undefined)?.trim();if(!val||val==='*'||val.length>150)continue;
     const start=offset+(m.index??0)+m[0].indexOf(val);
     slots.push({start,end:start+val.length,initial:val,input:field(fields,'标注 '+(slots.length+1),val)});
    }
   }
   offset+=line.length+1;
  }
  if(fields&&!slots.length){const note=document.createElement('p');note.textContent='这个图没有可识别的文字字段。可在 Markdown 源码中编辑图形结构。';fields.append(note);}
  return {write:()=>{
   let next=structured?.()??source;
   for(const s of slots.slice().reverse())if(s.initial!==s.input.value){
    if(!/^[\p{L}\p{N}\p{Zs}，。！？、·（）_+./-]+$/u.test(s.input.value)||!s.input.value.trim())throw Error('标注只支持单行文字及常用标点，不支持图形语法');
    next=next.slice(0,s.start)+s.input.value+next.slice(s.end);
   }
   if(resetColor)next=next.replace(/^%% qy-studio-accent: #[0-9a-f]{6}[ \t]*\n?/im,'');
   else if(shade.value!==(current||'#5279b8')&&COLOR.test(shade.value)){
    const line='%% qy-studio-accent: '+shade.value;next=stamp.test(next)?next.replace(stamp,line):next.trimEnd()+'\n'+line;
   }
   return next;
  }};
 }
 const data=parseRichJson(source),style=group('标题与配色');style.open=true;
 const title=field(style,'图表标题',typeof data.title==='string'?data.title:String(data.title?.text??''));
 const originalTitle=title.value;
 const chart=kind==='echarts'||kind==='graph';
 const titleOption=kind==='echarts'||kind==='graph'&&!Array.isArray(data.nodes);
 const subtitle=titleOption&&!Array.isArray(data.title)?field(style,'图表副标题',String(data.title?.subtext??'')):null;
 const originalSubtitle=subtitle?.value;
 const titleObject=(current:any)=>typeof current==='string'?{text:current}:current&&typeof current==='object'&&!Array.isArray(current)?{...current}:{};
 const existing=Array.isArray(data.color)?data.color.filter((v:unknown)=>typeof v==='string'&&COLOR.test(v)):[];
 const colors=chart?palette(style,existing):null;
 const tint=!chart?field(style,'强调色',COLOR.test(data.accent||'')?data.accent:'#4d68cb','color'):null;
 const originalTint=tint?.value;
 const outputFields=kind==='qingyue-ui'&&Array.isArray(data.outputs)?group('计算结果属性'):null;
 const outputs=outputFields?data.outputs.slice(0,12).map((entry:any,i:number)=>({
  label:field(outputFields,'结果 '+(i+1),String(entry.label??'')),
  unit:field(outputFields,'单位 '+(i+1),String(entry.unit??'')),
  decimals:field(outputFields,'小数位 '+(i+1),String(entry.decimals??2),'number'),
 })):null;
 return {write:(updated:string)=>{
  const next=parseRichJson(updated),value=title.value.trim();
  if(title.value!==originalTitle){
   if(titleOption){if(Array.isArray(next.title))throw Error('暂不支持修改复合标题');next.title={...titleObject(next.title),text:value};}
   else next.title=value;
  }
  if(subtitle&&subtitle.value!==originalSubtitle){
   const sub=subtitle.value.trim(),title=titleObject(next.title);
   if(sub)title.subtext=sub;else delete title.subtext;
   next.title=title;
  }
  if(tint&&tint.value!==originalTint)next.accent=tint.value;
  if(outputs&&next.outputs.length===outputs.length)for(const [i,result] of outputs.entries()){
   const decimals=Number(result.decimals.value);
   if(!result.label.value.trim()||!Number.isInteger(decimals)||decimals<0||decimals>6)throw Error('请填结果名称，小数位需为 0–6');
   next.outputs[i]={...next.outputs[i],label:result.label.value.trim(),unit:result.unit.value.trim(),decimals};
  }
  const chosen=colors?.();
  if(chosen&&chosen.join().toLowerCase()!==existing.join().toLowerCase()){
   if(!chosen.length)delete next.color;
   else{
    next.color=chosen;
    const paint=(obj:Record<string,any>|undefined,key:string,color:string)=>{if(obj&&Object.hasOwn(obj,key)&&obj[key]!=='transparent')obj[key]=color;};
    if(kind==='echarts'&&Array.isArray(next.series)){
     for(const [i,series] of next.series.entries()){
      const c=chosen[i%chosen.length];
      for(const style of ['itemStyle','lineStyle','areaStyle'])paint(series[style],'color',c);
      if(series.type==='gauge')paint(series.progress?.itemStyle,'color',c);
      if(['pie','funnel','scatter'].includes(series.type)&&Array.isArray(series.data))series.data.forEach((point:any,j:number)=>paint(point?.itemStyle,'color',chosen[j%chosen.length]));
     }
     if(next.visualMap?.inRange)next.visualMap.inRange.color=chosen;
    }
   }
  }
  return JSON.stringify(next,null,2);
 }};
}
