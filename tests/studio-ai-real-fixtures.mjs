// Synthetic, offline fixtures. The desktop acceptance driver owns model calls.
// verify(beforeDiskText, afterDiskText) throws on the first collateral change.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import MarkdownIt from 'markdown-it';
import {parseExtraDiagram,writeExtraDiagram} from '../src/studio/diagram-extra.mjs';
import {describeAiState} from '../src/studio/ai-state.mjs';
import {encodeScene,sceneBindings} from '../src/studio/scenes.mjs';
import {mindMapSnapshot} from '../src/studio/studio-spec.mjs';
import {serializeEmbeddedAssets,splitEmbeddedAssets,embeddedReferences} from '../electron/embedded-assets.mjs';

const examples=JSON.parse(readFileSync(new URL('../src/studio/rich-examples.json',import.meta.url),'utf8'));
const item=id=>examples.find(x=>x.id===id);
const pre='# 周会验收手记\n\n这是相邻的保留段落：优先级和负责人均未变更。\n\n';
const post='\n\n## 备注\n\n请保留这一行，也不要新增验收注释。\n';
const fixtures=[];
const one=(text,a,b)=>{assert.equal(text.split(a).length,2,'验收基准中旧标签应唯一');return text.replace(a,b);};
function block(id,kind,source,prompt,check){
 const opening='~~~'+kind+'\n',ending='\n~~~',markdown=pre+opening+source+ending+post;
 const verify=(before,after)=>{
  const eol=before.includes('\r\n')?'\r\n':'\n';
  const adapt=x=>eol==='\n'?x:x.replaceAll('\n','\r\n');
  assert.equal(before,adapt(markdown),'磁盘基准与验收输入不同');
  const prefix=adapt(pre+opening),suffix=adapt(ending+post);
  assert(after.startsWith(prefix),'前文或围栏改变');assert(after.endsWith(suffix),'后文或围栏改变');
  const newBody=after.slice(prefix.length,-suffix.length).replaceAll('\r\n','\n');
  assert.notEqual(newBody,source,'原目标没有修改');check(source,newBody);
  return true;
 };
 fixtures.push({id,kind,markdown,prompt,line:5,verify});
}
function json(id,example,prompt,expected){
 const entry=item(example);
 block(id,entry.kind,entry.source,prompt,(a,b)=>{const obj=JSON.parse(a);expected(obj);assert.deepEqual(JSON.parse(b),obj,'应只改要求的 JSON 字段及必要引用');});
}
function mermaid(id,example,prompt,old,newValue,{extra=false}={}){
 const e=item(example);
 block(id,'mermaid',e.source,prompt,(a,b)=>{
  const out=one(a,old,newValue);
  if(extra){const parsed=parseExtraDiagram(out),actual=parseExtraDiagram(b);assert(parsed&&actual,'图必须仍可结构化编辑');assert.equal(writeExtraDiagram(actual),writeExtraDiagram(parsed));}
  else if(id==='state'){const expected=describeAiState(out);assert(expected);assert.deepEqual(describeAiState(b),expected);}
  else assert.equal(b,out);
 });
}
json('bar','echarts-2','周一的数据后来补录了，麻烦把柱状图里周一的流量调整为 137。',o=>o.series[0].data[0]=137);
json('pie','echarts-9','图里“图片”那一块的数值要更正为 52，其他切片原样。',o=>o.series[0].data[1].value=52);
json('scatter','echarts-10','第一个散点的 Y 数据录错了，请改成 119，横坐标、气泡直径维持原样。',o=>o.series[0].data[0].value[1]=119);
json('radar','echarts-11','请将雷达图里方案 A 的流畅度评分调整为 94。',o=>o.series[0].data[0].value[0]=94);
json('boxplot','echarts-13','看下箱线图，直连这一组的中位数需要更正为 18。',o=>o.series[0].data[0][2]=18);
json('candle','echarts-21','K 线图中 D1 的收盘数据修正一下，改成 25。',o=>o.series[0].data[0][1]=25);
json('sankey','echarts-16','把桑基图中的移动入口更名为移动接入。请保留它原来的所有连线和权重。',o=>{const s=o.series[0];s.data.find(p=>p.name==='移动入口').name='移动接入';for(const edge of s.links){if(edge.source==='移动入口')edge.source='移动接入';if(edge.target==='移动入口')edge.target='移动接入';}});
json('tree','echarts-19','把树状图「文档」分支里的「解析」改叫「正文解析」，别移动节点。',o=>o.series[0].data[0].children[0].children[0].name='正文解析');
json('graph','graph-24','网络拓扑图上的核心路由 A 现在叫汇聚核心，改一下它的显示名称。',o=>o.nodes[0].name='汇聚核心');
json('dashboard','dashboard-37','监控面板里的在线设备一项，请把它的名称写成“在线终端”。',o=>o.metrics[0].label='在线终端');
json('calculator','qingyue-ui-39','我想让带宽计算器的第一个滑块叫作目标码率，公式保持现有算法。',o=>o.inputs[0].label='目标码率');
mermaid('flow','mermaid-26','流程图负责询问用户的第一个框，文字换成收集问题。','A[用户提出问题]','A[收集问题]');
mermaid('sequence','mermaid-27','请把用户发给主控端的那条时序消息重写成“提交操作指令”。','U->>C: 输入鼠标指令','U->>C: 提交操作指令');
mermaid('state','mermaid-29','任务状态机里，失败回到待处理的迁移文字需要改为重新入队。','Failed --> Queued: 重试','Failed --> Queued: 重新入队');
mermaid('gantt','mermaid-28','请将甘特图图片资源分组的存储设计任务重命名为资源设计，时间安排不用动。','存储设计 :a1','资源设计 :a1',{extra:true});
mermaid('mindmap-mermaid','mermaid-32','阅读这条思维导图分支里有个数学公式，请让它显示为数学排版。','数学公式','数学排版',{extra:true});
mermaid('timeline','mermaid-33','时间轴第一阶段的外部图片资源请更名为外部素材，另外几个事件照旧。','外部图片资源','外部素材',{extra:true});
mermaid('er','mermaid-31','请把 ER 图中 DOCUMENT 到 ASSET 的关系标签从 contains 改成 stores。','ASSET : contains','ASSET : stores',{extra:true});
mermaid('uml','mermaid-30','类图的 AssetManager 里有个 deduplicate 方法，请把它改名为 compact。','+deduplicate()','+compact()',{extra:true});
json('grouped-bar','echarts-3','请把分组柱状图「接口分析」中通过系列的数据更正为 86，另一组数值照旧。',o=>o.series[0].data[1]=86);
json('stacked-bar','echarts-4','一月的技术报告重新盘点了，堆叠柱状图里的数值要改为 19。',o=>o.series[0].data[0]=19);
json('horizontal','echarts-5','请在水平条形图把第二个分类的名称从图片与附件改成图片和音频。',o=>o.yAxis.data[1]='图片和音频');
json('line','echarts-6','折线图 09:00 的直连数据应当更正为 22，其他时段不用调整。',o=>o.series[0].data[1]=22);
json('area','echarts-7','面积图一月的峰值流量需要更正为 34。',o=>o.series[0].data[0]=34);
json('combo','echarts-8','请把双轴图一月份的流量值由 32 调整为 36，不动折线。',o=>o.series[0].data[0]=36);
json('heatmap','echarts-12','周一的 00—04 时段那一个热力格，请将数值更正为 3。',o=>o.series[0].data[0][2]=3);
json('waterfall','echarts-14','瀑布图新增 A 的增加量需要更新为 35，后续的辅助基线和终值按原数据重算。',o=>{
  const [base,plus,minus,ends]=o.series.map(s=>s.data);plus[1]=35;let sum=ends[0];
  for(let i=1;i<base.length-1;i++){const next=sum+plus[i]-minus[i];base[i]=Math.min(sum,next);sum=next;}ends[ends.length-1]=sum;
});
json('funnel','echarts-15','漏斗的预览环节实测是 735，请把这一层的数值改成 735。',o=>o.series[0].data[1].value=735);
json('gauge','echarts-17','仪表盘上的利用率需要调整为 81。',o=>o.series[0].data[0].value=81);
json('treemap','echarts-18','矩形树图中有块叫图片资源，麻烦更名为视觉资源。',o=>o.series[0].data[0].name='视觉资源');
json('sunburst','echarts-20','旭日图文档分支下面的文本需要改个名字，叫纯文字。',o=>o.series[0].data[0].children[0].name='纯文字');
json('histogram','echarts-22','直方图第一个区间的频数应该是 6，请改成 6。',o=>o.series[0].data[0]=6);
json('pareto','echarts-23','帕累托图中网络故障次数更正为 44，并同步更新累积占比曲线。',o=>{const [freq,cum]=o.series.map(s=>s.data);freq[0]=44;const sum=freq.reduce((a,b)=>a+b);let n=0;for(let i=0;i<freq.length;i++)cum[i]=Math.round((n+=freq[i])/sum*10000)/100;});
json('knowledge-graph','graph-25','知识关系图的中心节点富 Markdown 请换个名字，叫结构化文档。',o=>o.nodes[0].name='结构化文档');
json('document-panel','dashboard-38','请把概览面板里拓扑图的数字更新为 4，其他数据保持不变。',o=>o.metrics[1].value=4);
json('latency-calculator','qingyue-ui-40','延迟计算器第二个输出结果的小数位改为 3，不要改变公式。',o=>o.outputs[1].decimals=3);
for(const [id,example,oldLabel,newLabel,prompt] of [
 ['svg-renderer','svg-1','统一解析与结构校验','解析及结构校验','渲染架构图里负责统一解析与结构校验的节点，文字换成解析及结构校验。'],
 ['svg-network','svg-34','02 · 单节点中继','02 · 中继传输','远程连接架构 SVG 里第二栏的标题请改成“02 · 中继传输”。'],
 ['svg-fec','svg-35','发送端','发送设备','请把纠错示意图里发送端这个标签改叫发送设备，接收端不要动。'],
 ['svg-storage','svg-36','传统方式','外置资源方式','对比图左侧写了传统方式，我希望写成外置资源方式。'],
]){
 block(id,'svg',item(example).source,prompt,(a,b)=>assert.equal(b.replace(/\s*\/>/gu,'/>'),one(a,'>'+oldLabel+'<','>'+newLabel+'<').replace(/\s*\/>/gu,'/>')));
}
block('svg','svg','<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 140"><g><rect x="10" y="10" width="120" height="40" fill="#eeeeee"/><text x="20" y="34">接入入口</text></g><text x="180" y="34">保留出口</text></svg>',
 '架构图左边矩形里的接入入口叫法不妥，请帮我改为业务入口。',(a,b)=>assert.equal(b.replace(/\s*\/>/gu,'/>'),one(a,'接入入口','业务入口')));
const md=new MarkdownIt(),assetId=bytes=>'qy-image-'+createHash('sha256').update(bytes).digest('hex');
function native(id,kind,doc,snapshot,prompt,expected,assets=new Map()){
 const scene=encodeScene(kind,'qy-studio-scene-'+(kind==='mindmap'?'a':'b').repeat(32),doc,snapshot);
 const body=pre+scene.snippet+post,markdown=serializeEmbeddedAssets(body,assets);
 fixtures.push({id,kind,markdown,prompt,line:5,verify(before,after){
  const crlf=before.includes('\r\n'),normal=v=>v.replaceAll('\r\n','\n');
  assert.equal(normal(before),markdown);assert.equal(after.includes('\r\n'),crlf);
  const disk=splitEmbeddedAssets(normal(after)),bindings=sceneBindings(disk.body,md.parse(disk.body,{references:embeddedReferences(disk.assets)}));
  assert.equal(bindings.length,1,'应只保留一个可重开的原生场景');const [changed]=bindings;
  assert.equal(changed.id,scene.id);assert.equal(changed.kind,kind);assert.equal(disk.body,pre+changed.original+post,'不可改动周边正文');
  expected(scene.source,changed.source);
  if(kind==='mindmap'){assert.equal(changed.snapshot,mindMapSnapshot(changed.source).markdown);assert.equal(disk.assets.size,0);}
  else{
   assert.notEqual(changed.snapshot,snapshot);const match=/\[(qy-image-[a-f0-9]{64})\]$/u.exec(changed.snapshot);assert(match);
   const uri=disk.assets.get(match[1]);assert.match(uri,/^data:image\/(?:png|webp|jpeg);base64,/u);
   assert.equal(assetId(Buffer.from(uri.slice(uri.indexOf(',')+1),'base64')),match[1]);
   for(const [k,v] of disk.assets)if(k!==match[1])assert.equal(assets.get(k),v,'不能隐式改写其他图片资源');
  }
  return true;
 }});
}
const tree={layout:'mindMap',data:{text:'项目'},children:[{data:{text:'交付'},children:[{data:{text:'排期'}}]},{data:{text:'测试'},children:[{data:{text:'排期'}}]}]};
native('native-mindmap','mindmap',tree,mindMapSnapshot(tree).markdown,'原生思维导图里有两个排期，请只把测试分支下的那个改名为回归排期。',(a,b)=>{const wanted=structuredClone(a);wanted.children[1].children[0].data.text='回归排期';assert.deepEqual(b,wanted);});
const shape=(id,type,x)=>({id,type,x,y:20,width:100,height:60,angle:0,strokeColor:'#222222',backgroundColor:'#ddeeff',fillStyle:'solid',strokeWidth:2,strokeStyle:'solid',roughness:0,opacity:100,groupIds:[],frameId:null,index:null,roundness:null,seed:29,version:1,versionNonce:1,isDeleted:false,boundElements:null,updated:1,link:null,locked:false});
const board={elements:[shape('box','rectangle',20),shape('oval','ellipse',150)],appState:{viewBackgroundColor:'#ffffff'},files:{}};
const previewBytes=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="280" height="100"><rect x="20" y="20" width="100" height="60" fill="#ddeeff" stroke="#222"/><ellipse cx="200" cy="50" rx="50" ry="30" fill="#ddeeff" stroke="#222"/></svg>');
const previewId=assetId(previewBytes);
native('whiteboard','whiteboard',board,'![白板快照]['+previewId+']','请将白板上左侧矩形的填充色换成 #66cc99，右边的椭圆保持原样。',(a,b)=>{
 const wanted=structuredClone(a),el=wanted.elements[0],actual=b.elements[0];el.backgroundColor='#66cc99';el.version++;
 assert(Number.isFinite(actual.updated));assert(Number.isSafeInteger(actual.versionNonce));el.updated=actual.updated;el.versionNonce=actual.versionNonce;assert.deepEqual(b,wanted);
},new Map([[previewId,'data:image/svg+xml;base64,'+previewBytes.toString('base64')]]));
export {fixtures};
export default fixtures;
