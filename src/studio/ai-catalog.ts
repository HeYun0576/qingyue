import {studioAiBuiltinScenes} from './ai-scene-insert';
import examples from './rich-examples.json';
import {BLOCK_TEMPLATES,DOCUMENT_TEMPLATES} from './document-layout.mjs';
import {MINDMAP_LAYOUTS} from '../creative/mindmap-data.mjs';

/** Trusted built-in catalog: model receives IDs/labels only, never constructors,
 * executable callbacks, or arbitrary file targets. */
export const studioAiCatalog = [
 ...examples.map(x=>({id:x.id,title:x.title,kind:'example' as const,markdown:'~~~'+x.kind+'\n'+x.source+'\n~~~'})),
 ...DOCUMENT_TEMPLATES.map(x=>({id:'doc-'+x.id,title:x.name,kind:'template' as const,markdown:x.body})),
 ...studioAiBuiltinScenes(),
 ...BLOCK_TEMPLATES.map(x=>({id:'block-'+x.id,title:x.name,kind:'template' as const,markdown:x.body})),
];
export const studioAiCapabilityCoverage=[
 {label:'正文块位置与版式',detail:'直接复制原件块、在文档范围内前后移动，以及调整富组件宽度与对齐，或按正文边界添加和移除分页符。',available:true},
 {label:'正文块',detail:'按选区增删改、追加、Markdown 原位提交和撤销。',available:true},
 {label:'富图表示例',detail:examples.length+' 个已有图种示例可按名称插入；样例数据不能冒充文档数据。',available:true},
 {label:'文档模板、文档块',detail:DOCUMENT_TEMPLATES.length+' 个模板、'+BLOCK_TEMPLATES.length+' 个文档块可插入并继续编辑。',available:true},
 {label:'本机排版检查',detail:'说「检查文档」，定位标题、链接、图片和内置组件配置问题，不调用模型也不改正文。',available:true},
 {label:'本地导出',detail:'直接说「导出 PDF」「导出 Word」「导出 HTML」或「导出 Markdown」。纯导出不发送正文；也可说「润色当前段落，然后导出 PDF」，正文更新后才选择保存位置。',available:true},
 {label:'真实表格生成图表',detail:'用 Markdown 表格的两列生成柱状、折线、面积、饼图、环形或散点图。多列表格可以先选列；简单单系列柱状图和折线图可无损互换。',available:true},
 {label:'已插入的 SVG 架构图',detail:'选中图块后可新增节点、改文字、移动、连线、删除；本轮改动可一起撤销。',available:true},
 {label:'已有数据图的结构增删',detail:'支持对齐分类、多系列数据、饼图切片、层级叶节点及热力图整行整列。新增数值必须明确给出。',available:true},
 {label:'时序图对象',detail:'改参与者、消息、端点和线型；支持在指定分支增加参与者和消息。',available:true},
 {label:'数据图、指标卡和计算器属性',detail:'修改已登记的数值、名称、配色及布局，复杂或不可定位的对象不改。',available:true},
 {label:'原生思维导图',detail:'可换 '+MINDMAP_LAYOUTS.length+' 种布局，改节点文字与颜色、加子主题、跨分支移动和删除末级主题。',available:true},
 {label:'内置可编辑素材',detail:'AI 可从已登记的白板模块或导图布局中选择合适原件，无须记住素材全名。',available:true},
 {label:'原生白板对象',detail:'已有白板可新增形状、绑定箭头、改文字和颜色、编组/取消编组、移动整组并更新跨组直线；源场景和快照一起更新。',available:true},
 {label:'甘特图、ER 图、UML 类图、时间线',detail:'可新建可编辑时间线，改时间点和事件；也可改任务、依赖、工期、实体关系与类成员。',available:true},
 {label:'基础流程图',detail:'可改节点、连线和方向，增删明确指定的节点与连线；保留相邻图块。',available:true},
 {label:'本机已选单张图片',detail:'从我的素材明确选择一张后可以插入；不发送文件名、路径、原图或素材库。',available:true},
 {label:'媒体生成与设置',detail:'媒体生成与应用设置未开放给 AI。',available:false},
 {label:'外部发布与设置',detail:'不由 AI 卡片调用外部发布、覆盖原文件或应用设置。',available:false},
];
