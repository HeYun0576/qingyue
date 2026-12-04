import {chartOption, calculatorSpec, parseRichJson} from '../renderer/rich-spec.mjs';
import {jsonChartFields,jsonChartHit} from './visual-chart-edit';
import {dataCanvasStyles,dataDerivedFamily,derivedInputRole,setDataCanvasStyle} from './data-chart-canvas.mjs';
import {describeDataStructure,applyDataStructure,applyDataStructureField} from './ai-data-structure.mjs';
import {assertAiDataValueIntent} from './ai-data-intent.mjs';
import {describeAiExtra,applyAiExtra} from './ai-extra.mjs';
import {describeAiState,applyAiState} from './ai-state.mjs';
import {describeAiFlow,applyAiFlow} from './ai-flow.mjs';
import {describeAiSequence,applyAiSequence} from './ai-sequence.mjs';
import type {StudioAiComponent,StudioAiComponentResult,StudioAiComponentField} from './ai-operations.mjs';

const dataKinds=new Set(['echarts','graph','dashboard','qingyue-ui']);
const list=(v:any):any[]=>Array.isArray(v)?v:v==null?[]:[v];
const trim=(s:unknown,max=120)=>String(s??'').replace(/[\x00-\x1f\x7f]/gu,' ').trim().slice(0,max);
type Writer={id:string;label:string;fields:StudioAiComponentField[];apply:(fields:Record<string,string>)=>string};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const fail=(msg:string):never=>{throw Error(msg);};
function writers(kind:string,source:string):Writer[]{
 if(!dataKinds.has(kind)||source.length>60000)return [];
 const raw=parseRichJson(source);
 if(kind==='echarts'||kind==='graph')chartOption(source,kind);
 else if(kind==='qingyue-ui')calculatorSpec(source);
 const roots=kind==='graph'&&Array.isArray(raw.nodes)&&Array.isArray(raw.links)?
  [{type:'graph',name:raw.title,data:raw.nodes,links:raw.links}]:list(raw.series);
 const family=dataDerivedFamily(kind,raw);
 const result:Writer[]=[];
 const manual=(id:string,label:string,s:ReturnType<typeof jsonChartHit>,inputRole?:string)=>{
  if(!s||result.length>=55)return;
  const fields=s.fields
   .filter(f=>/^[\w-]{1,36}$/.test(f.key)&&(!f.options||f.options.length<=24))
   .slice(0,16).map(f=>({key:f.key,label:f.key==='value'&&inputRole?inputRole+'（修改后本机自动重算'+(family==='waterfall'?'辅助基线与期末值':'累积占比曲线')+'）':f.label,value:f.value,...(f.type?{type:f.type}:{}),...(f.options?{choices:f.options.map(([value,name])=>[value,trim(name,80)] as [string,string])}:{})}));
  if(!fields.length)return;
  result.push({id,label:trim(label,150),fields,apply:patch=>s.serialize({...Object.fromEntries(s.fields.map(f=>[f.key,f.value])),...patch})});
 };
 // Include a bounded selection surface for existing objects, not raw options.
 for(const item of jsonChartFields(kind,source))if(!/^[xy]Axis-\d+-\d+$/.test(item.key)&&!(family&&/^series-\d+$/u.test(item.key)))manual(item.key,item.label,item);
 const styles=dataCanvasStyles(kind,source);
 for(const s of styles){
  if(result.length>=55)break;
  result.push({id:'style-'+s.id,label:s.label,fields:[{key:'value',label:s.label,value:s.current,choices:s.choices}],apply:p=>setDataCanvasStyle(kind,source,s.id,p.value)});
 }
 if(raw.dataset||roots.some(r=>r?.encode))return result;
 for(const [si,series] of roots.entries()){
  if(result.length>=55)break;
  if(!series||series.silent||!Array.isArray(series.data))continue;
  if(['tree','treemap','sunburst','custom'].includes(series.type))continue;
  const x=list(raw.xAxis)[series.xAxisIndex??0],y=list(raw.yAxis)[series.yAxisIndex??0];
  const categories=(x?.type==='category'?x:y?.type==='category'?y:undefined)?.data;
  const seriesName=trim(series.name||'系列 '+(si+1),65);
  for(let i=0;i<series.data.length&&result.length<55;i++){
   const p=series.data[i],category=categories?.[i],vector=Array.isArray(p)?p:p?.value;
   const heat=series.type==='heatmap'&&Array.isArray(vector)&&x?.data?.[vector[0]]!==undefined&&y?.data?.[vector[1]]!==undefined?
    String(x.data[vector[0]]?.value??x.data[vector[0]])+' / '+String(y.data[vector[1]]?.value??y.data[vector[1]]):undefined;
   const point=trim(p?.name??heat??category?.value??category??('第 '+(i+1)+' 项'),70);
   const role=family?derivedInputRole(family,si,i,series.data.length):undefined;
   if(family&&!role)continue; // Never offer model-supplied totals, invisible placeholders or derived curve points.
   manual('s'+(si+1)+'-p'+(i+1),seriesName+' · '+point+'（第 '+(i+1)+' 项）',jsonChartHit(kind,source,{seriesIndex:si,dataIndex:i,name:point,data:p,dataType:'node'}),role??undefined);
  }
  for(let i=0;i<(series.links?.length??0)&&result.length<55;i++){
   const l=series.links[i];manual('s'+(si+1)+'-e'+(i+1),seriesName+' · '+trim(l?.source,50)+' → '+trim(l?.target,50),jsonChartHit(kind,source,{seriesIndex:si,dataIndex:i,dataType:'edge'}));
  }
 }
 return result;
}
export function describeAiComponent(kind:string,source:string):StudioAiComponent|undefined{
 try{
  if(kind==='mermaid')return describeAiSequence(source)??describeAiFlow(source)??describeAiState(source)??describeAiExtra(source);
  const structure=describeDataStructure(kind,source);
  const derived=kind==='echarts'?dataDerivedFamily(kind,parseRichJson(source)):undefined;
  const objects=[...(structure?.objects??[]),...writers(kind,source).map(({id,label,fields})=>({id,label,fields}))].slice(0,55);
  if(!objects.length)return undefined;
  return {kind:'data',objects,...(derived?{derived}:{}),...(structure?{structure:structure.name}:{})};
 }catch{return undefined;}
}
export function applyAiComponent(kind:string,source:string,commands:unknown,prompt=''):StudioAiComponentResult{
 if(!Array.isArray(commands)||!commands.length||commands.length>8)throw Error('每轮支持 1–8 项组件修改。');
 if(kind==='mermaid'){
  const header=source.trimStart();
  if(header.startsWith('sequenceDiagram'))return applyAiSequence(source,commands);
  if(/^(?:flowchart|graph)\s/u.test(header))return applyAiFlow(source,commands);
  if(/^stateDiagram-v2\b/u.test(header))return applyAiState(source,commands);
  return applyAiExtra(source,commands);
 }
 if(commands.some(cmd=>record(cmd)&&cmd.type!=='set')){
  const properties=commands.filter(cmd=>record(cmd)&&cmd.type==='set');
  if(!properties.length)return applyDataStructure(kind,source,commands,prompt);
  // Titles have stable chart-level IDs. Point IDs are positional and may
  // change when the same plan inserts or removes a category, slice or band.
  if(kind!=='echarts'||!properties.every(cmd=>cmd.field==='text'&&typeof cmd.id==='string'&&/^(?:title(?:-\d+)?|subtitle-\d+)$/u.test(cmd.id)))
   return fail('图表增删时可同时修改主标题或副标题；单点数据或其他属性请单独发送。');
  const titled=applyAiComponent(kind,source,properties,prompt);
  const structure=applyDataStructure(kind,titled.source,commands.filter(cmd=>!record(cmd)||cmd.type!=='set'),prompt);
  return {...structure,detail:[...titled.detail,...structure.detail]};
 }
 const original=writers(kind,source);
 const allowed=describeAiComponent(kind,source)?.objects.map(o=>o.id)??[];
 const detail:string[]=[];
 let next=source;
 // Sequential calculations keep derived data coherent; validate the complete plan
 // before publishing anything to the real document.
 for(const cmd of commands){
  if(!record(cmd)||Object.keys(cmd).length!==4||cmd.type!=='set'||typeof cmd.id!=='string'||typeof cmd.field!=='string'||(typeof cmd.value!=='string'&&typeof cmd.value!=='number'))
   return fail('不支持这项组件操作。');
  if(!allowed.includes(cmd.id))return fail('这张图没有提供此对象。');
  const structural=applyDataStructureField(kind,next,cmd,prompt);
  if(structural){next=structural.source;detail.push(...structural.detail);continue;}
  const expected=allowed.includes(cmd.id)?original.find(x=>x.id===cmd.id):undefined,target=writers(kind,next).find(x=>x.id===cmd.id);
  const field=target?.fields.find(f=>f.key===cmd.field);
  if(!expected?.fields.some(f=>f.key===cmd.field)||!target||!field)return fail('这张图没有对应的可编辑对象或属性。');
  const value=String(cmd.value).trim();
  if(!value||value.length>60000||/[<>\x00-\x1f\x7f]/u.test(value)||
    field.choices&&!field.choices.some(([v])=>v===value)||field.type==='color'&&!/^#[a-f\d]{6}$/i.test(value)||
    field.type==='number'&&(!Number.isFinite(Number(value))||Math.abs(Number(value))>1e15))
   return fail('属性值无效，请使用图表支持的值。');
  if(value===field.value)continue;
  assertAiDataValueIntent(kind,field.key,field.type,field.value,value,prompt);
  next=target.apply({[field.key]:value});
  detail.push('「'+target.label+'」'+field.label+'：'+(field.value||'原设置')+' → '+value);
 }
 if(next.length>60000)return fail('修改后的组件超出大小限制。');
 return {source:next,detail,removals:0,disconnects:0};
}
