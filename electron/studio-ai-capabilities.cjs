'use strict';
// Stable plan operation names and their preconditions. This manifest is passed
// to the model; it is not an authority token. The host still checks every op.
const tools={
 append:['text','普通 Markdown 标题/多段正文/清单/表格，在文末新增'],
 insertBefore:['target,text','在已授权块前新增普通 Markdown'],
 insertAfter:['target,text','在已授权块后新增普通 Markdown'],
 replace:['target,text','原位替换可编辑普通文本'],
 delete:['target','删除用户要求删除的可编辑普通块'],
 insertCode:['language,text,target?,side?','插入不可执行的代码块'],
 replaceCode:['target,language,text','替换现有普通代码块'],
 insertFlowchart:['direction?,nodes[{id,label}],edges[{from,to,label?}],target?,side?','按节点和关系创建原生可编辑流程图'],
 insertTimeline:['title?,events[{period,text}],target?,side?','原生可编辑年表或时间线'],
 insertChartFromPrompt:['chart,title?,columns,rows,target?,side?','将指令中明示的分类/数值绘成数据图，不编造数值'],
 insertChart:['id,chart,target?','沿用本轮授权 data 的两列生成数据图'],
 insertTemplate:['id,target?','套用 catalog 的 template'],
 insertExample:['id,target?','使用 catalog 的可编辑 example（内置示例数据，并非用户数据）'],
 insertScene:['id,target?,side?','插入 catalog 中已登记的原生 mindmap 或 whiteboard，本操作须独立一轮'],
 insertLocalImage:['id,target?,side?','仅插入用户已选并交给 AI 的 localImage 引用，须独立一轮'],
 changeChartType:['target,chart','切换已有简单折线或柱状数据图的图种'],
 editSvg:['target,commands','操作已公开 diagram 的矢量节点和连线'],
 editComponent:['target,commands','按 component.objects 的对象和字段编辑原生场景/图表/流程等'],
 layoutBlock:['target,action,destination?,side?,width?,align?','复制/移动/对齐/缩放已授权块或操作分页符，须独立一轮'],
};
const catalogOps={insertTemplate:['template'],insertExample:['example'],insertScene:['mindmap','whiteboard'],insertLocalImage:['localImage']};
// Public-facing facets of the same operations. This is product help, not the
// session manifest: never read the current document, targets, or asset list.
const publicFacets=[
 [['append','replace'],'撰写或修改 Markdown 标题、正文、列表和表格'],
 [['insertCode','replaceCode'],'插入和修改不执行的代码块'],
 [['insertTimeline'],'创建可编辑时间线、年表'],
 [['insertFlowchart'],'创建可编辑流程图'],
 [['insertChart','insertChartFromPrompt'],'从明确给出的数值或表格绘制数据图'],
 [['editComponent','editSvg'],'修改受支持的图表节点、字段及 SVG 对象'],
 [['insertTemplate','insertExample'],'使用内置模板和图表示例'],
 [['insertScene'],'插入内置白板或思维导图'],
 [['insertLocalImage'],'插入用户手动选择的图片'],
 [['layoutBlock'],'调整文档块位置与版式'],
];
const productOverview='产品功能简介（与本轮授权无关）：'+publicFacets.filter(([ops])=>ops.every(op=>Object.hasOwn(tools,op))).map(([,label])=>label).join('；')+'。用户只问会不会、能做什么时，可直接介绍相关功能和用途；这不代表已经执行，也不表示读过用户的文档。';
function available(ctx){
 const seen=k=>ctx.catalog.some(c=>catalogOps[k].includes(c.kind));
 const bs=ctx.blocks,has=predicate=>bs.some(predicate),withAnchor=bs.length>0,canInsert=ctx.canAppend||withAnchor;
 if(['replace-lines','replace-code','edit-flowchart','chart-columns'].includes(ctx.restriction))
  return new Set([{ 'replace-lines':'replace','replace-code':'replaceCode','edit-flowchart':'editComponent','chart-columns':'insertChart'}[ctx.restriction]]);
 const modifyOnly=ctx.restriction==='edit-target';
 const selected={
  append:ctx.canAppend,insertBefore:withAnchor,insertAfter:withAnchor,replace:has(b=>b.editable&&b.type!=='display_code'),
  delete:has(b=>b.editable&&b.type!=='display_code'),insertCode:canInsert,replaceCode:has(b=>b.type==='display_code'&&b.editable),
  insertFlowchart:canInsert,insertTimeline:canInsert,insertChartFromPrompt:canInsert,insertChart:canInsert&&!!ctx.data,
  ...Object.fromEntries(Object.keys(catalogOps).map(k=>[k,canInsert&&seen(k)])),
  changeChartType:has(b=>!!b.chartType),editSvg:has(b=>!!b.diagram),editComponent:has(b=>!!b.component),layoutBlock:has(b=>!!b.layout),
 };
 return new Set(Object.keys(tools).filter(k=>selected[k]&&(!modifyOnly||['replace','replaceCode','editSvg','editComponent','changeChartType'].includes(k))));
}
function modelManifest(ctx){
 const usable=available(ctx);
 return 'Studio 文档操作清单（参数后 ? 可省略）。下列状态根据本轮授权和已有对象计算；未启用不代表产品不支持。\n'+
  Object.entries(tools).map(([name,[args,desc]])=>(usable.has(name)?'可用 ':'无本轮目标 ')+name+'('+args+')：'+desc).join('\n');
}
module.exports={tools,catalogOps,available,modelManifest,productOverview};
