from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import json,sys,mimetypes,os
out=Path(os.environ.get("QY_AI_SCREENSHOTS",str(Path.cwd()))).resolve();out.mkdir(parents=True,exist_ok=True)
dist=sys.argv[1];w=int(sys.argv[2])
fixture='''# 工作区交付周报

交付进展原稿只包含这段内容，需要整理。

## 数据进度

| 月份 | 完成量 |
| --- | --- |
| 10月 | 6 |
| 11月 | 11 |
| 12月 | 14 |

## 保留事项

保留这一段，不交给当前选区的模型处理。
'''
marked_chart_test='--marked-chart-replacement' in sys.argv
chart_close_focus_test='--chart-close-focus' in sys.argv
chart_keyboard_test='--chart-keyboard-draft' in sys.argv or chart_close_focus_test
if marked_chart_test or chart_keyboard_test:
 fixture='# 标记与原图验收\n\n~~~echarts\n{"title":{"text":"图内原标签"},"xAxis":{"type":"category","data":["测试"]},"yAxis":{"type":"value"},"series":[{"type":"bar","data":[23]}]}\n~~~\n\n图后保留批注。\n'
model_save_retry_test='--model-save-retry' in sys.argv
asset_budget_test='--document-image-budget' in sys.argv
filtered_export_test='--markdown-copy-omits-unused-assets' in sys.argv
export_suffix_test='--ordinary-export-format-extension' in sys.argv
if asset_budget_test or filtered_export_test:
 ids=['qy-image-'+x*64 for x in 'abc']
 uri='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWZkAAAAASUVORK5CYII='
 body='# 内嵌图片验收\n\n![正文图]['+ids[0].upper()+']\n\n代码示例：`'+ids[1]+'`。\n'
 fixture=body+'\n\n<!-- qingyue:assets:v1 -->\n\n'+'\n'.join('['+id+']: '+uri for id in ids)+'\n\n<!-- /qingyue:assets -->\n'
svg_test='--svg' in sys.argv
if svg_test:
 examples=json.loads((Path(__file__).resolve().parents[1]/'src/studio/rich-examples.json').read_text())
 arch=next(x['source'] for x in examples if x['id']=='svg-1')
 fixture='# 架构图 AI 验收\n\n保留原文。\n\n~~~svg\n'+arch+'\n~~~\n\n下一段不修改。\n'
components_test='--components' in sys.argv
if components_test:
 examples=json.loads((Path(__file__).resolve().parents[1]/'src/studio/rich-examples.json').read_text())
 take=lambda id:next(x['source'] for x in examples if x['id']==id)
 seq='sequenceDiagram\n participant A as App\n participant B as Gateway\n alt 成功\n   A->>B: 处理返回\n else 回退\n   A-->>B: 处理返回\n end'
 pristine=[seq,seq,take('echarts-3'),take('dashboard-37'),take('qingyue-ui-39')]
 kinds=['mermaid','mermaid','echarts','dashboard','qingyue-ui']
 fixture='# AI 原件编辑验收\n\n'+'\n\n'.join('~~~'+kind+'\n'+src+'\n~~~' for kind,src in zip(kinds,pristine))+'\n\n保留这里的正文。\n'
scene_save_bundle=next((v for v in ('whiteboard','mindmap') if '--'+v+'-source-save-race' in sys.argv),None)
mindmap_test='--mindmap' in sys.argv or scene_save_bundle=='mindmap'
if mindmap_test:
 import subprocess
 src="""import {encodeScene} from './src/studio/scenes.mjs';
import {mindMapSnapshot} from './src/studio/studio-spec.mjs';
const scene={layout:'mindMap',data:{text:'项目规划'},children:[{data:{text:'生产'},children:[{data:{text:'共同主题'}}]},{data:{text:'验收'},children:[{data:{text:'共同主题'}}]}]};
for(const key of ['c','d'])console.log(encodeScene('mindmap','qy-studio-scene-'+key.repeat(32),scene,mindMapSnapshot(scene).markdown).snippet+'\\n');"""
 fixtures=subprocess.check_output(['node','--input-type=module','-e',src],cwd=Path(__file__).resolve().parents[1],text=True)
 fixtures=fixtures.replace('\\n\n','\n\n')
 fixture='# AI 导图验收\n\n'+fixtures+'保留这里的正文。\n'
flow_test='--flow' in sys.argv
if flow_test:
 flow='flowchart TD\n A[同名] --> B[同名]\n B -->|通过| C[归档]'
 fixture='# 流程图验收\n\n~~~mermaid\n'+flow+'\n~~~\n\n~~~mermaid\n'+flow+'\n~~~\n\n保留字句。\n'
group_test='--whiteboard-groups' in sys.argv
whiteboard_test='--whiteboard' in sys.argv or group_test or scene_save_bundle=='whiteboard'
if whiteboard_test:
 import subprocess,base64,hashlib,io
 from PIL import Image,ImageDraw
 old=Image.new('RGB',(520,125),'white')
 draw=ImageDraw.Draw(old);draw.rectangle((20,25,160,90),fill='#e7effb',outline='#4678d3',width=2);draw.ellipse((335,25,480,90),fill='#dbeafe',outline='#4678d3',width=2);draw.text((48,51),'SOURCE A',fill='#24364d')
 buf=io.BytesIO();old.save(buf,format='PNG');payload=buf.getvalue()
 aid='qy-image-'+hashlib.sha256(payload).hexdigest()
 native=dict(strokeColor='#4678d3',backgroundColor='#e7effb',fillStyle='solid',strokeWidth=2,roughness=0,opacity=100,angle=0,groupIds=[],locked=False)
 white={'version':2,'elements':[
  dict(native,id='shapeA',type='rectangle',x=20,y=25,width=140,height=65,boundElements=[{'id':'textA','type':'text'}]),
  dict(native,id='textA',type='text',x=40,y=42,width=96,height=24,text='原始标题',originalText='原始标题',containerId='shapeA',fontSize=20,fontFamily=2,textAlign='center',verticalAlign='middle',autoResize=True,lineHeight=1.25),
  dict(native,id='shapeB',type='ellipse',x=335,y=25,width=145,height=65)],
  'files':{},'appState':{'viewBackgroundColor':'#ffffff'}}
 if group_test:
  white['elements']+=[
   dict(native,id='reviewA',type='diamond',x=630,y=238,width=120,height=85),
   dict(native,id='reviewB',type='rectangle',x=820,y=240,width=140,height=65),
  ]
 src="""import {encodeScene} from './src/studio/scenes.mjs';import {serializeEmbeddedAssets} from './electron/embedded-assets.mjs';
 const {white,aid,uri}=JSON.parse(process.argv[1]),snap='![白板快照]['+aid+']';
 const a=encodeScene('whiteboard','qy-studio-scene-'+'a'.repeat(32),white,snap),b=encodeScene('whiteboard','qy-studio-scene-'+'b'.repeat(32),white,snap);
 const body='# 白板原件验收\\n\\n'+a.snippet+'\\n\\n'+b.snippet+'\\n\\n邻段不变。\\n';process.stdout.write(serializeEmbeddedAssets(body,new Map([[aid,uri]])));"""
 fixture=subprocess.check_output(['node','--input-type=module','-e',src,json.dumps({'white':white,'aid':aid,'uri':'data:image/png;base64,'+base64.b64encode(payload).decode()})],cwd=Path(__file__).resolve().parents[1],text=True)
extra_test='--extra' in sys.argv
if extra_test:
 examples=json.loads((Path(__file__).resolve().parents[1]/'src/studio/rich-examples.json').read_text())
 take=lambda id:next(x['source'] for x in examples if x['id']==id)
 gantt='gantt\n title 发版计划\n dateFormat YYYY-MM-DD\n axisFormat %m-%d\n section 一期\n 复核步骤 :a1, 2026-12-01, 1d\n section 二期\n 复核步骤 :a2, after a1, 2d\n 签收 :a3, after a2, 1d'
 er=take('mermaid-31')
 originals=[gantt,gantt,er,er,take('mermaid-30'),take('mermaid-33')]
 fixture='# 甘特图和 ER 原件验收\n\n'+'\n\n'.join('~~~mermaid\n'+src+'\n~~~' for src in originals)+'\n\n文末保持不动。\n'
structure_chart_header_test='--structure-chart-header' in sys.argv
structure_subtitle_test='--structure-subtitle-batch' in sys.argv
structure_title_test='--structure-title-batch' in sys.argv or structure_chart_header_test or structure_subtitle_test
structure_data_segment_test='--structure-data-segment' in sys.argv
structure_test='--structure' in sys.argv or structure_title_test or structure_data_segment_test
if structure_test:
 examples=json.loads((Path(__file__).resolve().parents[1]/'src/studio/rich-examples.json').read_text())
 take=lambda id:next(x['source'] for x in examples if x['id']==id)
 bar=json.loads(take('echarts-3'));bar['xAxis']['data'][1]=bar['xAxis']['data'][0]
 if structure_title_test or structure_data_segment_test:bar['title']={'text':'分组图原题'}
 if structure_subtitle_test:bar['title']['subtext']='旧说明'
 tree={'title':{'text':'双分支验收'},'series':[{'type':'tree','data':[{'name':'根','children':[{'name':'左','children':[{'name':'同名'}]},{'name':'右','children':[{'name':'同名'}]}]}]}]}
 heat={'title':{'text':'热力图验收'},'xAxis':{'type':'category','data':['一列','二列']},'yAxis':{'type':'category','data':['甲','乙']},'visualMap':{'min':0,'max':10},'series':[{'type':'heatmap','data':[[1,1,8],[0,0,3],[0,1,4],[1,0,5]]}]}
 structures=[bar,bar,tree,json.loads(take('echarts-9')),heat]
 fixture='# 数据图原件验收\n\n'+'\n\n'.join('~~~echarts\n'+json.dumps(data,ensure_ascii=False)+'\n~~~' for data in structures)+'\n\n文末继续保留。\n'
layout_test='--layout' in sys.argv
if layout_test:
 base_chart={'title':{'text':'周报完成量'},'xAxis':{'type':'category','data':['一期','二期']},'yAxis':{'type':'value'},'series':[{'type':'bar','data':[8,14]}]}
 fixture='# 工作区版式验收\n\n先保留这段。\n\n将此段提前。\n\n~~~echarts\n'+json.dumps(base_chart,ensure_ascii=False)+'\n~~~\n\n页尾保持不动。\n'
marked_scene_test='--marked-native-scenes' in sys.argv
scene_insert_test='--scene-insert' in sys.argv or marked_scene_test
if scene_insert_test:
 fixture='# 内置素材插入验收\n\n放置素材锚点。\n\n页尾不改。\n'
personal_asset_test='--personal-asset' in sys.argv
mock_assets=[]
if personal_asset_test:
 import base64,io
 from PIL import Image,ImageDraw
 fixture='# 本机图片授权验收\n\n选中图片放在本段之后。\n\n文末不要改。\n'
 for i,name in enumerate(['仅本地研讨[复核].png','未授权的本机图片.png']):
  img=Image.new('RGB',(420,118),['#e7effb','#ffe3bd'][i])
  draw=ImageDraw.Draw(img);draw.rounded_rectangle((24,22,396,96),radius=14,outline='#4678d3',width=3);draw.text((50,54),'LOCAL IMAGE '+str(i+1),fill='#24364d')
  buf=io.BytesIO();img.save(buf,format='PNG');data=buf.getvalue()
  mock_assets.append(dict(id='local-fixture-asset-'+str(i+1),name=name,mimeType='image/png',size=len(data),createdAt=i+1,data=base64.b64encode(data).decode()))
file_drop_switch_test='--os-image-drop-tab-roundtrip' in sys.argv
os_image_drop_test='--os-image-drop' in sys.argv or file_drop_switch_test
clipboard_image_test='--clipboard-image-at-writing-anchor' in sys.argv
toolbar_image_anchor_test='--toolbar-image-uses-writing-anchor' in sys.argv
toolbar_document_attach_test='--toolbar-file-uses-writing-anchor' in sys.argv
if os_image_drop_test or toolbar_image_anchor_test or toolbar_document_attach_test or clipboard_image_test:
 fixture='# 系统拖放图片验收\n\n前文保持。\n\n定位段落。\n\n~~~text\n测试代码保留\n~~~\n\n末尾保持。\n'
break_test='--page-break' in sys.argv
if break_test:
 fixture='# 页面排版验收\n\n第一页正文不变。\n\n下一节在新一页。\n\n最后一段不变。\n'
export_pages_test='--page-export' in sys.argv
if export_pages_test:
 fixture='# 导出回归验收\n\nFIRST_PAGE_ALPHA\n\n<!-- qy-page-break -->\n\nSECOND_PAGE_BETA\n\n| 编号 | 内容 |\n| --- | --- |\n| EXPORT_ROW_1 | 文字 |\n| EXPORT_ROW_2 | 检查 |\n'
whiteboard_race_test='--whiteboard-export-race' in sys.argv
native_manual_test='--native-manual-roundtrip' in sys.argv or whiteboard_race_test
report_workflow_test='--report-template-chart-workflow' in sys.argv
manual_workflow_test='--manual-workflow' in sys.argv or native_manual_test or report_workflow_test
if manual_workflow_test:
 fixture='# 文档手工流转验收\n\n前文保持。\n\n定位段落。\n\n末尾保持。\n'
chart_types_test='--table-chart-types' in sys.argv
if chart_types_test:
 fixture='# 使用正文数据画图\n\n| 月份 | 完成量 |\n| --- | --- |\n| 10月 | 6 |\n| 11月 | 11 |\n| 12月 | 14 |\n\n| 时间数值 | 指标 Y |\n|---|---|\n| 1.5 | 12 |\n| -2 | 7.5 |\n\n| 区域 | 净值 |\n|---|---|\n| 北 | -3 |\n| 南 | 6 |\n\n末段保留不动。\n'
chart_columns_test='--table-chart-columns' in sys.argv
if chart_columns_test:
 fixture='# 多列表格选列验收\n\n| 序号 | 月份 | 完成量 | 内部值 | 备注 |\n|---|---|---|---|---|\n| 1 | 五月 | 17 | PRIVATE_幕布 | FIRST_MEMO |\n| 2 | 六月 | 28 | PRIVATE_识别 | SECOND_MEMO |\n\n不要动的末段。\n'
table_adapt_test='--table-adapt' in sys.argv
page_row_anchor_test='--page-row-anchor' in sys.argv
paged_search_test='--paged-search' in sys.argv or '--stable-page-reflow' in sys.argv or page_row_anchor_test
long_table_export_test='--verify-long-table-export' in sys.argv
if table_adapt_test or paged_search_test:
 five='| 序号 | 月份 | 完成量 | 类别 | 备注 |\n|---|---|---|---|---|\n| 1 | 五月 | 17 | ONEMORETOREVIEW | LONGENGLISHSTATUSWITHOUTSPACES |\n| 2 | 六月 | 28 | 一段可换行的中文 | 最右列完整可读 |'
 dense='| '+ ' | '.join('字段'+str(i) for i in range(1,13))+' |\n|'+ '|'.join(['---']*12)+'|\n'
 dense+='\n'.join('| '+ ' | '.join(('ROW%02d-END'%r) if i==12 else str((i+r)%7) for i in range(1,13))+' |' for r in range(1,57))
 fixture='# 窄窗宽表实测\n\n'+five+'\n\n'+dense+'\n\n两张表后的正文。\n'
panel_cancel_test='--ai-panel-cancel' in sys.argv
tab_scroll_test='--tab-reading-scroll' in sys.argv
panel_stacked_anchor_test='--side-card-stacked-anchor' in sys.argv
panel_page_test='--side-card-page-scroll' in sys.argv
panel_authoring_test='--side-card-authoring-scroll' in sys.argv or panel_page_test
panel_scroll_test='--side-card-reading-scroll' in sys.argv or panel_authoring_test
tab_isolation_test='--ai-tab-isolation' in sys.argv
draft_isolation_test='--ai-draft-isolation' in sys.argv
if tab_isolation_test:
 fixture='# 甲文验收\n\n第一文档原段 A_ONLY_81\n\n两篇都有的普通段落。\n'
mermaid_mind_test='--mermaid-mindmap' in sys.argv
if mermaid_mind_test:
 base_mind='mindmap\n root((根))\n   甲组\n     同名\n   乙组\n     同名'
 fixture='# Mermaid 导图双分支\n\n~~~mermaid\n'+base_mind+'\n~~~\n\n文末保持。\n'
state_diagram_test='--state-diagram' in sys.argv
if state_diagram_test:
 examples=json.loads((Path(__file__).resolve().parents[1]/'src/studio/rich-examples.json').read_text())
 original_state=next(e['source'] for e in examples if e['id']=='mermaid-29')
 fixture='# 同名状态图编辑验收\n\n'+'\n\n'.join('~~~mermaid\n'+original_state+'\n~~~' for i in range(2))+'\n\n禁止修改这里的末段。\n'
value_intent_test='--ai-value-intent' in sys.argv
if value_intent_test:
 exact_bar={'title':{'text':'月度完成量'},'xAxis':{'type':'category','data':['10月','11月','12月']},'yAxis':{'type':'value'},'series':[{'type':'bar','name':'完成量','data':[6,11,14]}]}
 fixture='# 只改样式不能改数据\n\n~~~echarts\n'+json.dumps(exact_bar,ensure_ascii=False)+'\n~~~\n\n原正文保留。\n'
deferred_compare_test='--deferred-file-compare' in sys.argv
file_compare_test='--file-compare' in sys.argv or deferred_compare_test
if file_compare_test:
 fixture='# 工作区文件对比验收\n\n磁盘里原始保存的一段。\n\n其他段落保持。\n'
file_conflict_test='--file-conflict' in sys.argv
if file_conflict_test:
 fixture='# 冲突保护验收\n\n磁盘原内容 A。\n\n其他内容继续保留。\n'
manual_table_chart_test='--manual-table-chart' in sys.argv
manual_from_continuation='--table-chart-continuation' in sys.argv
if manual_table_chart_test:
 doc_table=[['月份','完成量','计划量']]+([[f'第 {i} 期',str(i+1),str(i+2)] for i in range(1,57)] if manual_from_continuation else [['一月','6','7'],['二月','11','12'],['三月','14','15']])
 doc_rows='\n'.join('| '+' | '.join(row)+' |' for row in [doc_table[0],['---']*3,*doc_table[1:]])
 fixture='# 正文表格手工建图\n\n前文保持。\n\n'+doc_rows+'\n\n后文保持。\n'
large_ai_range_test='--large-ai-range' in sys.argv
if large_ai_range_test:
 parts=[f'第 {i:02d} 个内容块 SCOPE-{i:02d}，保持其他内容。' for i in range(1,86)]
 fixture='\n\n'.join(parts)+'\n'
native_export_test='--chat-local-export' in sys.argv
chain_export_test='--chat-edit-export' in sys.argv
local_check_test='--chat-local-check' in sys.argv
mermaid_preflight_test='--mermaid-preflight' in sys.argv
native_export_configured='--export-configured' in sys.argv or chain_export_test or '--imported-chart-ai-export' in sys.argv
if native_export_test:
 fixture='# Studio 聊天导出验收\n\n本机导出前页。\n\n<!-- qy-page-break -->\n\n本机导出后页。\n'
if local_check_test:
 fixture='# 发布检查样稿\n\n## 检查范围\n\n#### 跳过三级标题\n\n[不存在的标题](#no-such-heading)\n\n正常正文不会改动。\n\n~~~echarts\n这不是图表配置\n~~~\n'
if mermaid_preflight_test:
 fixture='# Mermaid 成稿验收\n\n~~~mermaid\nflowchart LR\n A[原始输入] --> B[正常输出]\n~~~\n\n~~~mermaid\nsequenceDiagram\n this is not a valid event\n~~~\n\n正文和图表不应被改写。\n'
if tab_scroll_test or panel_scroll_test:
 fixture='# 滚动验收\n\n'+('\n'.join(f'## 数据 {i}\n\n```echarts\n'+json.dumps({'xAxis':{'data':['甲','乙']},'yAxis':{},'series':[{'type':'bar','data':[i,2*i]}]})+'\n```\n' for i in range(1,13)))+'\n## 这里是阅读位置标记\n\n'+'\n\n'.join('段落 '+str(i) for i in range(15))
imported_chart_ai_test='--imported-chart-ai-export' in sys.argv
if imported_chart_ai_test:
 import subprocess
 imported_path=os.environ.get('QY_IMPORTED_CHART_FIXTURE')
 if not imported_path:
  capture=out/'import-source';capture.mkdir(exist_ok=True)
  require={'QY_CAPTURE_ROUNDTRIPS':'1','QY_AI_SCREENSHOTS':str(capture)}
  subprocess.run([sys.executable,str(Path(__file__).with_name('test-studio-quick-charts.py')),dist,str(w),'--csv-xlsx-document-roundtrip'],env={**os.environ,**require},check=True)
  imported_path=capture/'imported-chart-document.md'
 fixture=Path(imported_path).read_text()
return_to_tab_export_test='--export-tab-roundtrip' in sys.argv
if return_to_tab_export_test:fixture='# 甲文导出测试\n\n回到甲文也不能自动续导。\n'
tab_authoring_modes_test='--isolated-tab-authoring-modes' in sys.argv
if tab_authoring_modes_test:fixture='# 交付核对清单\n\n本页记录本轮已经确认的交付条件。\n\n## 一、文档与图表\n\n- 正文编辑后可以保存和重开。\n- 图表使用原始数据，导出保留标题与标签。\n- 白板和导图仍可打开原件编辑。\n\n## 二、下一步\n\n将桌面端实机拖放和旧版升级纳入验收。\n\n<!-- qy-page-break -->\n\n## 附件\n\n第二页保留验证记录。\n'
delayed_publisher_test='--delayed-publisher-tab-return' in sys.argv
save_as_tab_test='--save-as-tab-roundtrip' in sys.argv
if save_as_tab_test:fixture='# 甲文副本验收\n\n仅本页。\n'
undo_other_tab_test='--ai-undo-other-tab-keeps-draft' in sys.argv
if undo_other_tab_test:fixture='# 甲文撤销验收\n\n本轮只润色甲文。\n\n此段保留。\n'
authoring_restart_test='--session-restores-tab-authoring' in sys.argv
if authoring_restart_test:fixture='# 甲文恢复验收\n\n第一页。\n\n<!-- qy-page-break -->\n\n第二页。\n'
meeting_test='--simulated-rich-meeting' in sys.argv
code_work_test='--code-range-clear-typing' in sys.argv
if code_work_test:
 fixture='# 行号验收\n\n保留前文 ONLY_BEFORE\n\n第五行原文\n第六行原文\n\n~~~text\nfor action in meeting.actions:\n    record(action.task)\n~~~\n\n保留后文 ONLY_AFTER\n'
edge='--exact-code-lines' in sys.argv
edge_code='~~~python\r\nvalue = 1\r\n~~~'
if edge:
 fixture='# '+'中文长标题用于验证换行之后不会改变源行号'*8+'\r\n\r\n'+edge_code+'\r\n\r\n'+edge_code+'\r\n\r\n这是范围外的段落。\r\n'
natural='--natural-code-lines' in sys.argv
if natural:
 fixture='\n'*66+'## 行动项登记示例\n\n以下代码用于演示，不会执行。\n\n- 列表项\n  续行。\n\n~~~python\nvalue = 1\n'+('x'*260)+'\nprint(value)\n~~~'
meeting_fixture={}
if meeting_test:
 import subprocess
 meeting_fixture=json.loads(subprocess.check_output(['node','-e','console.log(JSON.stringify(require("./tests/studio-meeting-fixture.cjs")))'],cwd=Path(__file__).resolve().parents[1],text=True))
 if '--meeting-real-wording' in sys.argv:meeting_fixture['request']='帮我编写一个会议记录，内容由你自己决定，我只是测试你调用轻阅studio的能力，包含文字段落、柱形图、桑基图、流程图、代码块等内容'
 fixture='# 既有工作区\n\n原段保留 PRIVATE_SOURCE_473。\n\n末尾仍然保留。\n'
plain_chat_test='--plain-chat-multiturn' in sys.argv
legacy_chat_focus='--legacy-chat-focus' in sys.argv
bootstrap=r"""
(()=>{if(top!==self)return;
 const path='/fixture/工作区交付周报.md';
 const tabIsolation=TAB_ISOLATION,fileConflict=__MOCK_FILE_CONFLICT__,nativeExport=__MOCK_LOCAL_EXPORT__,exportConfigured=__MOCK_EXPORT_CONFIGURED__,otherPath='/fixture/乙文验收.md',copyPath='/fixture/另存草稿.md';
 const fixtureOther='# 乙文验收\n\n第二文档原段 B_ONLY_62\n\n两篇都有的普通段落。\n';
 const restoreLayout=MOCK_RESTORE_LAYOUT;
 if(restoreLayout)localStorage.setItem('qingyue-startup-settings',JSON.stringify({defaultView:'preview',startupMode:'restore',rememberFolder:false}));
 window.secondary=localStorage.getItem('qy-ai-fixture-second')??fixtureOther;
 window.secondRevision=1;window.fixtureWrites=[];window.fixtureRelease={};
 window.markdown=localStorage.getItem('qy-ai-fixture')??FIXTURE;
 localStorage.setItem('qingyue-studio-ai-profile',localStorage.getItem('qingyue-studio-ai-profile')??'local-id');
 window.profileTests=[];window.discoveries=[];window.fixtureAssetReads=[];const mockAssets=MOCK_ASSETS;
 window.calls=[];window.cancellations=[];window.exportTests=[];window.progress=new Set();window.studioSession=restoreLayout?JSON.parse(localStorage.getItem('qy-tab-layout-session')||'null'):null;window.fakeRevision=1;
 const revision=()=>({revision:String(window.fakeRevision).padStart(64,'a'),size:window.markdown.length,modifiedAt:window.fakeRevision});
 const revFor=p=>p!==otherPath?revision():{revision:String(window.secondRevision+100).padStart(64,'b'),size:window.secondary.length,modifiedAt:window.secondRevision};
 const models=nativeExport&&!exportConfigured?[]:[{id:'local-id',name:'测试本地模型',mode:'local',baseUrl:'http://127.0.0.1:11434/v1',model:'fixture',hasKey:false,keyStorage:'none'},{id:'cloud-id',name:'测试云端模型',mode:'cloud',baseUrl:'https://example.invalid/v1',model:'fixture-cloud',hasKey:true,keyStorage:'session'}];
 const bridge={
 takeStartupFiles:async()=>restoreLayout&&window.studioSession&&localStorage.getItem('qy-layout-explicit-startup')!=='1'?[]:[path],rendererReady:async()=>[],loadSession:async()=>window.studioSession,
 saveSession:async data=>{if(restoreLayout)localStorage.setItem('qy-tab-layout-session',JSON.stringify(data));window.studioSession=data;return data;},archiveSession:async()=>null,saveHistory:async()=>null,
 openDialog:async()=>tabIsolation?otherPath:null,
 readFile:async p=>({path:p===otherPath?otherPath:path,name:p===otherPath?'乙文验收.md':'工作区交付周报.md',content:p===otherPath?window.secondary:window.markdown,encoding:'utf8',...revFor(p)}),
 statFile:async p=>({isFile:true,...revFor(p)}),
 saveAsDialog:async name=>{
  window.fixtureSaveName=name;
  if(nativeExport&&window.fixtureDelayedPicker)await new Promise(r=>{window.releaseFixturePicker=r;});
  return nativeExport&&window.fixtureCancelPicker?null:nativeExport&&window.fixturePickOverride?window.fixturePickOverride:fileConflict?copyPath:'/fixture/export-'+name;
 },
 exportPdf:async payload=>{exportTests.push({kind:'pdf',...payload});return true;},
 exportHtml:async payload=>{exportTests.push({kind:'html',...payload});return true;},
 writeDocx:async payload=>{exportTests.push({kind:'docx',...payload});return true;},
 writeFile:async v=>{
  if(fileConflict&&v.path===path&&v.expectedRevision!==revision().revision)throw Error('QY_FILE_CONFLICT：磁盘文件已变化或不可读取，未覆盖原文件');
  window.fixtureWrites.push(v.path);
  if(nativeExport&&v.path!==path){exportTests.push({kind:'md',...v});return revision();}
  if(fileConflict&&v.path===copyPath){window.copiedMarkdown=v.content;return {revision:'c'.repeat(64),size:v.content.length,modifiedAt:5};}
  if(v.path===otherPath){window.secondary=v.content;localStorage.setItem('qy-ai-fixture-second',v.content);window.secondRevision++;return revFor(otherPath);}
  window.markdown=v.content;localStorage.setItem('qy-ai-fixture',v.content);window.fakeRevision++;return revision();
 },
 getAssociationStatus:async()=>({registered:false}),getAppInfo:async()=>({version:'0.9.0-alpha.1'}),getFullscreen:async()=>false,getUpdateState:async()=>({status:'idle'}),
 getStudioTray:async()=>({supported:false,enabled:false}),getUserSettings:async()=>({}),toFileUrl:()=>'',listStudioAssets:async()=>mockAssets.map(({data,...meta})=>meta),
 readStudioAsset:async id=>{fixtureAssetReads.push(id);const a=mockAssets.find(x=>x.id===id);if(!a)throw Error('本机素材不存在');return {id:a.id,name:a.name,mimeType:a.mimeType,bytes:Uint8Array.from(atob(a.data),x=>x.charCodeAt(0))};},
 studioAiListProfiles:async()=>models,studioAiSaveProfile:async x=>{const data={id:'added-profile',name:x.name,mode:x.mode,baseUrl:x.baseUrl,model:x.model,proxy:x.proxy,hasKey:!!x.apiKey,keyStorage:x.apiKey?'session':'none',keyByteLength:x.apiKey?new TextEncoder().encode(x.apiKey).length:undefined};models.push(data);return data;},
 studioAiDeleteProfile:async id=>{const idx=models.findIndex(p=>p.id===id);if(idx>=0)models.splice(idx,1);return idx>=0;},
 studioAiDiscoverModels:async input=>{
  window.discoveries.push({url:input.baseUrl,mode:input.mode,usingDraft:!!input.apiKey,proxy:input.proxy});
  if(input.baseUrl.includes('modelscope'))return ['Qwen/Qwen3.8-27B','deepseek-ai/DeepSeek-V3.2'];
  if(input.baseUrl.includes('openai'))throw Error("Error invoking remote method 'studio-ai:discover-models': Error: 无法解析模型服务域名，请检查 DNS 或代理设置。");
  return ['fixture','other-fixture'];
 },
 studioAiTestProfile:async id=>{profileTests.push(id);return {ok:true};},onStudioAiProgress:cb=>{progress.add(cb);return ()=>progress.delete(cb);},
 studioAiCancel:async id=>{cancellations.push(id);return true;},
 studioAiRun:async({requestId,profileId,context,chat,meeting,intent})=>{
  window.calls.push({requestId,profileId,context,chat,meeting,intent});progress.forEach(cb=>cb({requestId,phase:'receiving'}));
  if(intent){
   if(context||chat||meeting||Object.keys(intent).join(',')!=='prompt')throw Error('语义预判错误地带上了额外数据');
   if(intent.prompt==='模拟失败')throw Error('模型暂时无法回复');
   if(intent.prompt==='写一句测试回复')return {kind:'chat',message:'这是一段用于检查渐进显示的测试回复，不会改变当前正文。'};
   if(['等一下','普通问答','你刚才说了什么？'].includes(intent.prompt))return {kind:'chat',message:'这是普通聊天回复。'};
   if(intent.prompt.includes('像同事说话')||intent.prompt==='当前选区会不会太长？')return {kind:'edit',action:'modify',target:{kind:'paragraph',quote:'交付进展原稿'}};
   return {kind:'clarify',message:'请指出希望操作的具体元素。'};
  }
  if(meeting){
   if(window.meetingPartial)throw Error('模型达到生成长度上限，回复未完，未写入正文');
   progress.forEach(cb=>cb({requestId,phase:'retrying'}));
   return MOCK_MEETING;
  }
  if(chat){
   if(chat.prompt==='等一下')await new Promise(r=>{window.releaseChat=r;});
   if(chat.prompt==='模拟失败')throw Error('模型暂时无法回复');
   if(chat.prompt==='写一句测试回复')return '这是一段用于检查渐进显示的测试回复，不会改变当前正文。';
   if(chat.prompt==='你好啊')return '你好，今天想聊些什么？';
   if(chat.prompt==='你刚才说了什么？')return chat.history.length?'我刚才向你问好。':'没有收到上轮聊天';
   return '这是普通聊天回复。';
  }
  if(context.prompt==='你好啊')return {kind:'answer',message:'你好，今天想聊些什么？'};
  if(context.prompt==='把整篇文档的首尾两段分别改写'){
   const first=context.blocks.find(x=>x.text.includes('交付进展原稿'));
   const last=context.blocks.find(x=>x.text.includes('保留这一段'));
   return {kind:'edit',summary:'首尾两段已修改。',operations:[{type:'replace',target:first.id,text:'首段内容已整理。'},{type:'replace',target:last.id,text:'末段内容已整理。'}]};
  }
  if(context.prompt.includes('模拟需要补充'))return {kind:'clarify',message:'请说明目标的效果。'};
  if(context.blocks[0]?.type==='display_code'&&context.prompt.includes('value = 2')){
   if(context.prompt.includes('模拟慢速'))await new Promise(r=>{window.releaseCode=r;});
   return {kind:'edit',summary:'只改指定代码',operations:[{type:'replaceCode',target:context.blocks[0].id,language:'python',text:'value = 2'}]};
  }
  if(context.blocks[0]?.type==='display_code'){
   const target=context.blocks[0].id;
   return {kind:'edit',summary:'原位替换代码',operations:[{type:'replaceCode',target,language:'python',text:'snake = [(10, 10)]\nprint(snake)'}]};
  }
  if(context.blocks[0]?.type==='line_range'){
   return {kind:'edit',summary:'范围已替换',operations:[{type:'replace',target:'b1',text:'验收范围已精简。'}]};
  }
  const t=context.prompt, blocks=context.blocks, target=blocks.find(b=>b.editable)?.id;
  if(t.includes('分页验收')){
   const target=blocks[0]?.id,action=t.includes('移除')?'removePageBreak':'pageBreakBefore';
   return {kind:'edit',summary:'调整指定分页',operations:[{type:'layoutBlock',target,action}]};
  }
  if(t.includes('本机单图验收'))return {kind:'edit',summary:'本机嵌入选中的图片',operations:[{type:'insertLocalImage',id:'chosen-local-image',target:blocks[0]?.id,side:'after'}]};
  if(t.includes('素材插入验收')){
   const target=blocks[0]?.id;
   if(t.includes('复制'))return {kind:'edit',summary:'复制原件',operations:[{type:'layoutBlock',target,action:'duplicate'}]};
   const id=t.includes('未知')?'not-a-permitted-file':t.includes('鱼骨图')?'editable-map-fishbone':'editable-board-flow-3';
   return {kind:'edit',summary:'插入内置原件',operations:[{type:'insertScene',target,id,side:t.includes('之后')?'after':'before'}]};
  }
  if(t.includes('块版式验收')){
   const chart=blocks.find(x=>x.layout?.media);
   let op;
   if(t.includes('移动'))op={type:'layoutBlock',action:'move',target:blocks.find(x=>x.text.includes('提前'))?.id,destination:blocks.find(x=>x.text.includes('先保留'))?.id??'b2',side:'before'};
   if(t.includes('调整'))op={type:'layoutBlock',action:'style',target:chart?.id,width:65,align:'right'};
   if(t.includes('复制'))op={type:'layoutBlock',action:'duplicate',target:chart?.id};
   return {kind:'edit',summary:'布局调整请求',operations:[op]};
  }
  if(t.includes('数据结构验收')){
   const b=blocks.find(x=>x.component?.structure),commands=[];
   if(t.includes('分组')){
    commands.push({type:'addCategory',label:'交付复核',values:{'seriesref-1':24,'seriesref-2':t.includes('借用标题年')?2026:t.includes('明确实际零值')?0:7}});
    if(t.includes('删掉'))commands.unshift({type:'removeCategory',id:'category-2'});
    if(t.includes('改标题'))commands.push({type:'set',id:'title-0',field:'text',value:t.includes('2026 交付记录')?'2026 交付记录':'分组图交付记录'});
    if(t.includes('单点混合'))commands.push({type:'set',id:'s1-p2',field:'value',value:24});
    if(t.includes('副标题为新说明'))commands.push({type:'set',id:'subtitle-0',field:'text',value:'新说明'});
   }
   if(t.includes('树图')){
    commands.push({type:'renameBranch',id:'branch-5',label:'右侧复核'},{type:'addBranch',parent:'branch-4',label:'补证据',value:null});
   }
   if(t.includes('饼图')){
    commands.push({type:'removeSlice',id:'slice-4'},{type:'addSlice',label:'外部素材',value:16});
   }
   if(t.includes('热力图')){
    commands.push({type:'removeHeatBand',id:'heatcol-1'},{type:'addHeatBand',axis:'x',label:'补录列',values:{'heatrow-1':6,'heatrow-2':7}});
   }
   return {kind:'edit',summary:'数据结构已按位调整',operations:[{type:'editComponent',target:b?.id,commands}]};
  }
  if(t.includes('进阶图验收')){
   const b=blocks.find(x=>x.component),lookup=part=>b?.component.objects.find(o=>o.label.includes(part))?.id;
   const set=(id,field,value)=>({type:'set',id,field,value});
   const add=(id,rowType,values,after='')=>({type:'addRow',id,rowType,values,after});
   let commands=[];
   if(t.includes('甘特图')){
    const task=lookup('（a2）');
    commands=[set(task,'id','audit'),set(task,'name','二期数据复核'),set(task,'finish','4d'),add('new1','task',{id:'win',name:'Windows 实测',start:'after audit',finish:'1d'},task)];
    if(t.includes('成环'))commands.push(set(lookup('（a1）'),'start','after audit'));
   }
   if(t.includes('ER'))commands=[set(lookup('实体 · ASSET'),'id','MEDIA'),add('new1','field',{owner:'MEDIA',type:'string',member:'storageKey',key:'UK'})];
   if(t.includes('类图'))commands=[set(lookup('类 · AssetManager'),'id','MediaStore')];
   if(t.includes('时间线'))commands=[set(lookup('2.0 beta'),'events','图表原位编辑 ｜ 离线同步')];
   return {kind:'edit',summary:'应用图表原件修改',operations:[{type:'editComponent',target:b?.id,commands}]};
  }
  if(t.includes('流程图验收')){
   const b=blocks.find(x=>x.component?.kind==='flow');
   const commands=[{type:'set',id:'n-B',field:'label',value:'人工审核'},{type:'set',id:'n-B',field:'shape',value:'decision'},
    {type:'set',id:'layout',field:'direction',value:'LR'},
    {type:'addNode',id:'D',label:'补充材料',shape:'round'},{type:'addEdge',from:'B',to:'D',label:'材料不足',style:'-.->'}];
   if(t.includes('越界'))commands.push({type:'set',id:'n-Z',field:'label',value:'不可写入'});
   return {kind:'edit',summary:'编辑原流程图',operations:[{type:'editComponent',target:b?.id,commands}]};
  }
  if(t.includes('编组验收')){
   const b=blocks.find(x=>x.component?.kind==='whiteboard');
   let commands=[
    {type:'group',id:'newgroup1',ids:['w1','w3']},{type:'group',id:'newgroup2',ids:['w4','w5']},
    {type:'connect',id:'new1',from:'w1',to:'w3'},{type:'connect',id:'new2',from:'w3',to:'w4'},
   ];
   if(t.includes('整体移动'))commands=[{type:'moveGroup',id:'group-1',dx:28,dy:85}];
   if(t.includes('取消编组'))commands=[{type:'ungroup',id:'group-1'}];
   return {kind:'edit',summary:'编辑白板原件编组',operations:[{type:'editComponent',target:b?.id,commands}]};
  }
  if(t.includes('白板验收')){
   const b=blocks.find(x=>x.component?.kind==='whiteboard');
   const commands=[
    {type:'set',id:'w2',field:'label',value:'开始复核'},
    {type:'set',id:'w3',field:'y',value:95},
    {type:'set',id:'canvas',field:'background',value:'#fff1ba'},
    {type:'addShape',id:'new1',shape:'rectangle',label:'复核结果',x:340,y:245},
    {type:'connect',id:'new2',from:'w1',to:'new1'},
   ];
   if(t.includes('越界'))commands.push({type:'set',id:'w90',field:'fill',value:'#ff0000'});
   return {kind:'edit',summary:'编辑原生白板',operations:[{type:'editComponent',target:b?.id,commands}]};
  }
  if(t.includes('导图验收')){
   const b=blocks.find(x=>x.component?.kind==='mindmap');
   let commands=[{type:'set',id:'n5',field:'label',value:'复查审批'},{type:'set',id:'layout',field:'value',value:'fishbone'},
    {type:'addChild',id:'new1',parent:'n2',label:'补证据'},{type:'moveNode',id:'new1',parent:'n4'}];
   if(t.includes('删除末级'))commands=[{type:'removeNode',id:'n6'}];
   return {kind:'edit',summary:'原生导图编辑计划',operations:[{type:'editComponent',target:b?.id??blocks[0]?.id,commands}]};
  }
  if(t.includes('组件验收')){
   const block=blocks.find(b=>b.component),commands=[],set=(id,field,value)=>({type:'set',id,field,value});
   if(t.includes('分支')){
    commands.push(set('p-A','label','用户端'),set('m2','label','返回明确原因'));
    if(t.includes('增设'))commands.push({type:'addParticipant',id:'C',label:'缓存',shape:'participant'},{type:'addMessage',after:'m2',from:'B',to:'C',style:'->>',label:'读取缓存'});
    if(t.includes('越界'))commands.push(set('m89','label','绝不写入'));
   }
   if(t.includes('柱图'))commands.push(set('s2-p1','value',27),set('s2-p1','color','#a34757'),set('style-stack','value','stacked'));
   if(t.includes('指标'))commands.push(set('metric-1','value',16.5),set('metric-1','detail','人工修订'),set('style-card-layout','value','list'));
   if(t.includes('指标越界'))commands.push(set('metric-0','progress',101));
   if(t.includes('计算器'))commands.push(set('calc-input-0','value',50));
   return {kind:'edit',summary:'原件编辑计划',operations:[{type:'editComponent',target:block?.id??blocks[0]?.id,commands}]};
  }
  if(t.includes('图形验收')){
   const diagramBlock=blocks.find(b=>b.diagram), get=label=>diagramBlock?.diagram.objects.find(o=>o.labels[0]===label)?.id;
   const first=get('Markdown 文档')||get('文档输入')||'n2',cache=get('缓存节点')||'n40';
   const edit={type:'editSvg',target:diagramBlock?.id??blocks[0]?.id,commands:[
    {type:'rename',id:first,index:0,label:'文档输入'},
    {type:'add',id:'new1',label:'缓存节点',x:760,y:82},
    {type:'move',id:'new1',dx:24,dy:18},
    {type:'connect',from:first,to:'new1'},
   ]};
   if(t.includes('越界'))edit.commands.push({type:'move',id:'new1',dx:960,dy:0});
   if(t.includes('断开连线'))edit.commands=[{type:'disconnect',from:first,to:cache}];
   if(t.includes('只看看缓存')||t.includes('删除缓存节点'))edit.commands=[{type:'remove',id:cache}];
   return {kind:'edit',summary:'模型返回图形修改计划',operations:[edit]};
  }
  if(t.includes('换成折线'))return {kind:'edit',summary:'保留原数据，已把柱状图改成折线。',operations:[{type:'changeChartType',target:blocks.find(b=>b.chartType)?.id,chart:'line'}]};
  if(t.includes('生成一段结论'))return {kind:'edit',summary:'已在选中段落后生成结论。',operations:[{type:'insertAfter',target,text:'本周结论：继续按计划交付。'}]};
  if(t.startsWith('长文范围核验：')){
   const chosen=blocks.find(b=>b.text.includes('SCOPE-70'));
   if(!chosen)return {kind:'clarify',message:'本轮没有读到选中的第 70 个内容块。'};
   return {kind:'edit',summary:'只改选中的较后段落。',operations:[{type:'replace',target:chosen.id,text:'后部段落已经单独更新。'}]};
  }
  if(t.startsWith('图表值授权核验：')){
   const item=blocks.find(b=>b.component?.kind==='data');
   const point=item.component.objects.find(o=>o.id==='s1-p2');
   const commands=[{type:'set',id:point.id,field:'color',value:'#7C3AED'}];
   if(!t.includes('正确计划'))commands.push({type:'set',id:point.id,field:'value',value:t.includes('取错位置')?2:t.includes('取错字号')?16:t.includes('实际值方案')?42:t.includes('错误计划')?98:23});
   return {kind:'edit',summary:'提交图表属性。',operations:[{type:'editComponent',target:item.id,commands}]};
  }
  if(t.startsWith('生命周期图校验：')){
   const item=blocks.find(b=>b.component?.kind==='state');
   const retry=item.component.objects.find(o=>o.label.includes('失败 → 待处理'));
   const cmd=t.includes('删除仍有引用')?[{type:'removeState',id:'s-Running'}]:[{type:'set',id:'s-Running',field:'text',value:'运行中并记录'},{type:'set',id:retry.id,field:'label',value:'退回等待复核'},{type:'addState',id:'Paused',label:'等待人工'},{type:'addTransition',from:'Running',to:'Paused',label:'等待确认'}];
   return {kind:'edit',summary:'更新状态图原件。',operations:[{type:'editComponent',target:item.id,commands:cmd}]};
  }
  if(t.startsWith('Mermaid 思维图校验：')){
   const item=blocks.find(b=>b.component?.kind==='mindmapDiagram');
   const leaf=item.component.objects.find(o=>o.label.includes('乙组 / 同名'));
   const branch=item.component.objects.find(o=>o.label.startsWith('根 / 乙组（'));
   const commands=t.includes('删除整分支')?[{type:'removeNode',id:branch.id}]:[{type:'set',id:leaf.id,field:'text',value:'乙方独立复核'},{type:'set',id:leaf.id,field:'shape',value:'rect'},{type:'addChild',id:'new1',parent:leaf.id,label:'子主题验证'}];
   return {kind:'edit',summary:'编辑 Mermaid 导图原件。',operations:[{type:'editComponent',target:item.id,commands}]};
  }
  if(t.startsWith('双标签验收：')){
   const tag=t.includes('甲文')?'A':'B';
   await new Promise(r=>{fixtureRelease[tag]=r;});
   progress.forEach(cb=>cb({requestId,phase:'receiving'}));
   return {kind:'edit',summary:'修改 '+tag,operations:[{type:'replace',target,text:tag==='A'?'迟到结果绝不能写入甲文':'乙文按要求改写结果'}]};
  }
  if(t.startsWith('选列验收：')){const target=blocks.find(b=>b.type==='table_open')?.id;return {kind:'edit',summary:'只用所选字段。',operations:t.includes('夹带')?[{type:'replace',target,text:'此内容绝不能覆盖表格'}]:[{type:'insertChart',target,id:context.data.id,chart:'bar'}]};}
  if(t.startsWith('正文选表造图：')){const chart=t.includes('环形')?'donut':t.includes('饼图')?'pie':t.includes('散点')?'scatter':t.includes('面积')?'area':'bar';return {kind:'edit',summary:'用所选表格画图。',operations:[{type:'insertChart',id:context.data.id,chart,target:blocks.find(b=>b.type==='table_open')?.id}]};}
  if(t.includes('出图'))return {kind:'edit',summary:'已使用表格原值生成柱状图。',operations:[{type:'insertChart',target,id:context.data.id,chart:'bar'}]};
  if(t.includes('无差异回执验收'))return {kind:'answer',message:'已经符合要求。'};
  if(t.includes('假操作'))return {kind:'edit',summary:'不可信操作',operations:[{type:'replace',target:'unauthorized-block',text:'绝不写入'}]};
  if(t.includes('插入示例'))return {kind:'edit',summary:'插入正式示例。',operations:[{type:'insertExample',target,id:'mermaid-26'}]};
  if(t.includes('删除这一段'))return {kind:'edit',summary:'删掉了选中的一段。',operations:[{type:'delete',target}]};
  if(t.includes('延迟'))await new Promise(r=>setTimeout(r,1300));
  return {kind:'edit',summary:'已直接更新当前正文。',operations:[{type:'replace',target,text:t.includes('继续改')?'已经改为精简纪要，保留人工补充。':t.includes('延迟')?'延迟的内容绝不应出现':'AI 完成了正文的第一次改写。'}]};
 },
 };
 window.qingyue=new Proxy(bridge,{get:(t,k)=>k in t?t[k]:String(k).startsWith('on')?()=>{}:async()=>null});
})()
""".replace("__MOCK_FILE_CONFLICT__",json.dumps(file_conflict_test)).replace("__MOCK_LOCAL_EXPORT__",json.dumps(native_export_test or chain_export_test or local_check_test or mermaid_preflight_test or long_table_export_test or imported_chart_ai_test or return_to_tab_export_test or filtered_export_test or export_suffix_test or save_as_tab_test)).replace("__MOCK_EXPORT_CONFIGURED__",json.dumps(native_export_configured)).replace("TAB_ISOLATION",json.dumps(tab_isolation_test or tab_scroll_test or file_compare_test or draft_isolation_test or asset_budget_test or return_to_tab_export_test or tab_authoring_modes_test or file_drop_switch_test or delayed_publisher_test or save_as_tab_test or undo_other_tab_test or authoring_restart_test or clipboard_image_test)).replace("MOCK_RESTORE_LAYOUT",json.dumps(authoring_restart_test)).replace("MOCK_ASSETS",json.dumps(mock_assets,ensure_ascii=False)).replace("FIXTURE",json.dumps(fixture,ensure_ascii=False))
bootstrap=bootstrap.replace('MOCK_MEETING',json.dumps(meeting_fixture.get('draft'),ensure_ascii=False))
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('QY_CHROMIUM'),args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-zygote'])
 p=browser.new_page(viewport={'width':w,'height':int(sys.argv[3]) if len(sys.argv)>3 and sys.argv[3].isdigit() else 860});p.set_default_timeout(9000);errs=[];p.on('pageerror',lambda e:errs.append(str(e)))
 if not dist.startswith('http'):
  def route(r):
   request=r.request.url.split('https://qingyue-ai.local/')[1].split('?')[0] or 'index.html';f=Path(dist)/request
   r.fulfill(path=str(f),content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream') if f.is_file() else r.fulfill(status=404,body='not found')
  p.route('https://qingyue-ai.local/**',route)
 held_diff=[]
 if deferred_compare_test:
  module=next(f for f in (Path(dist)/'assets').glob('*.js') if f.stat().st_size<100000 and ' as diffWordsWithSpace,' in f.read_text())
  p.route(f'**/{module.name}',lambda route:held_diff.append((route,module)))
  p.add_init_script(f'window.testDiffModule={json.dumps(module.name)};')
 held_publisher=[]
 if delayed_publisher_test:
  module=next((Path(dist)/'assets').glob('publisher-*.js'))
  p.route(f'**/{module.name}',lambda route:held_publisher.append((route,module)))
  p.add_init_script(f'window.testPublisherModule={json.dumps(module.name)};')
 p.add_init_script(bootstrap)
 p.goto(dist if dist.startswith('http') else 'https://qingyue-ai.local/')
 q=p.locator; expect(q('.app-shell')).to_have_attribute('data-ready','true')
 q('#studio-visual-button').click();expect(q('#preview')).to_have_attribute('data-studio-visual-ready','true')
 q('[data-studio-module="ai"]').click()
 gear=q('[data-ai-settings]')
 expect(gear).to_be_visible()
 if natural:
  preview=q('#preview')
  orig='你帮我改一下71～72行的这个代码块，把它改成一个贪吃蛇示例的代码，一部分就行，不需要完整的。'
  def ask(text):
   q('[data-ai-prompt]').fill(text);q('[data-ai-send]').click()
   turn=q('.studio-ai-turn').last
   expect(turn).not_to_have_attribute('data-status','running')
   return turn
  wrapper=preview.locator('pre[data-qy-line-label="74–78"]')
  expect(wrapper).to_be_visible()
  wrapper.scroll_into_view_if_needed()
  for width in (1320,680):
   p.set_viewport_size({'width':width,'height':860})
   expect(wrapper).to_be_visible()
   assert wrapper.evaluate("""e=>{const pre=getComputedStyle(e),p=getComputedStyle(e,'::before'),c=e.querySelector('code');
    return pre.overflowX==='visible' && p.content.includes('74–78') && p.whiteSpace==='nowrap' &&
        parseFloat(e.getBoundingClientRect().left)>42 && c.scrollWidth>c.clientWidth && getComputedStyle(c).overflowX==='auto'}""")
  wrong=ask(orig)
  expect(wrong.locator('.studio-ai-result')).to_contain_text('第 71–72 行没有正好覆盖')
  assert p.evaluate('calls.length===0 && fixtureWrites.length===0')
  right=ask(orig.replace('71～72','74～78'))
  expect(preview.locator('pre code')).to_contain_text('snake = [(10, 10)]')
  expect(preview).to_contain_text('列表项')
  assert p.evaluate("calls.length===1 && calls[0].context.blocks.length===1 && calls[0].context.blocks[0].type==='display_code' && !JSON.stringify(calls[0]).includes('列表项')")
  right.get_by_role('button',name='撤销本次').click()
  expect(wrapper).to_contain_text('value = 1')
  assert p.evaluate('fixtureWrites.length===0')
  print('PASS exact reported wording; mismatched list refused with zero calls; corrected code changed in place; line badge not clipped; code still scrolls; undo',flush=True)
  browser.close();sys.exit(0)
 if edge:
  preview=q('#preview')
  def submit(text):
   q('[data-ai-prompt]').fill(text);q('[data-ai-send]').click()
   return q('.studio-ai-turn').last
  def finished(turn):
   expect(turn).not_to_have_attribute('data-status','running')
   return turn.locator('.studio-ai-result').first.inner_text()
  def codes():
   return preview.locator('pre code').all_inner_texts()
  gutter=lambda:preview.locator('[data-qy-line-label]').evaluate_all('xs=>xs.map(x=>x.dataset.qyLineLabel)')
  assert gutter()==['1','3–5','7–9','11']
  p.set_viewport_size({'width':650,'height':860})
  assert gutter()==['1','3–5','7–9','11']
  assert '有多个相同的代码块' in finished(submit('value = 1\n把代码块改成贪吃蛇小游戏的示例代码'))
  assert '完整' in finished(submit('把第 8–9 行的代码块改为 value = 2'))
  assert '准确行号' in finished(submit('把第七至九行改成示例'))
  assert p.evaluate('calls.length===0 && fixtureWrites.length===0')
  ask='把第 7–9 行的代码块改为 value = 2，其余内容不要修改'
  result=submit(ask)
  assert '只改指定代码' in finished(result)
  assert codes()==['value = 1\n','value = 2\n'],codes()
  assert p.evaluate("calls[0].context.scope==='current' && calls[0].context.blocks.length===1 && calls[0].context.blocks[0].type==='display_code' && calls[0].context.catalog.length===0 && !calls[0].context.canAppend && !JSON.stringify(calls[0]).includes('范围外') && fixtureWrites.length===0")
  result.get_by_role('button',name='撤销本次').click()
  expect(preview.locator("pre code").nth(1)).to_contain_text("value = 1")
  assert codes()==['value = 1\n','value = 1\n']
  clarification=submit('把第 7–9 行的代码块改成示例，模拟需要补充')
  assert '说明目标' in finished(clarification)
  expect(clarification.locator('summary')).to_contain_text('需要你补充 · 未修改正文')
  delayed=submit(ask+'，模拟慢速')
  p.wait_for_function('()=>typeof releaseCode==="function"')
  q('#preview h1').click(position={'x':36,'y':14})
  q('#preview .studio-visual-field').fill('改动后的标题。')
  q('#studio-inline-actions').get_by_text('完成',exact=True).click()
  p.evaluate('releaseCode()')
  message=finished(delayed); assert '未写入' in message,message
  assert codes()==['value = 1\n','value = 1\n']
  expect(preview).to_contain_text('改动后的标题')
  assert '只改指定代码' in finished(submit(ask))
  q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
  saved=p.evaluate('markdown')
  assert saved=='# 改动后的标题。\r\n\r\n'+edge_code+'\r\n\r\n'+edge_code.replace('value = 1','value = 2')+'\r\n\r\n这是范围外的段落。\r\n',repr(saved)
  p.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
  q('#studio-visual-button').click()
  expect(q('#preview')).to_have_attribute('data-studio-visual-ready','true')
  assert codes()==['value = 1\n','value = 2\n'] and p.evaluate('markdown')==saved
  print('PASS duplicate fenced code ambiguity; exact scope/one undo; invalid range no model call; clarification truthful; stale edit refused; CRLF bytes and reopen; wide/narrow gutter',flush=True)
  browser.close();sys.exit(0)
 if code_work_test:
  preview=q('#preview')
  def send(text):
   q('[data-ai-prompt]').fill(text)
   q('[data-ai-send]').click()
   return q('.studio-ai-turn').last
  def restore(turn):
   turn.get_by_role('button',name='撤销本次').click()
  line=preview.locator('[data-qy-line-label="5–6"]').first
  expect(line).to_contain_text('第五行原文')
  assert line.evaluate('x=>getComputedStyle(x,"::before").content').strip('"')=='5–6'
  result=send('把第 5–6 行改成更短的描述')
  expect(result).to_contain_text('已修改原第 5–6 行')
  expect(preview).to_contain_text('验收范围已精简')
  expect(preview).to_contain_text('ONLY_BEFORE')
  expect(preview).to_contain_text('ONLY_AFTER')
  assert p.evaluate("calls[0].context.blocks.length===1 && !JSON.stringify(calls[0]).includes('ONLY_AFTER') && !JSON.stringify(calls[0]).includes('ONLY_BEFORE')")
  restore(result);expect(preview).to_contain_text('第六行原文')
  exact='把代码块改成贪吃蛇小游戏的示例代码'
  for text in [exact,'for action in meeting.actions:\n    record(action.task)\n'+exact]:
   result=send(text)
   expect(preview.locator('pre code')).to_contain_text('snake = [(10, 10)]')
   assert p.evaluate("calls.at(-1).context.blocks.length===1 && calls.at(-1).context.blocks[0].type==='display_code' && !JSON.stringify(calls.at(-1)).includes('ONLY_AFTER')")
   expect(result).to_contain_text('原位替换代码')
   restore(result);expect(preview.locator('pre code')).to_contain_text('meeting.actions')
  text='这是一段用于检查渐进显示的测试回复，不会改变当前正文。'
  chat=send('写一句测试回复')
  moving=chat.locator('[data-ai-revealing]')
  expect(moving).to_be_visible()
  assert len(moving.text_content() or '')<len(text)
  expect(chat.locator('.studio-ai-result')).to_have_text(text,timeout=5000)
  p.once('dialog',lambda d:d.dismiss())
  expect(send('把文档内容清空')).to_contain_text('已取消清空')
  expect(preview).to_contain_text('ONLY_AFTER')
  p.once('dialog',lambda d:d.accept())
  cleared=send('把文档内容清空')
  expect(cleared).to_contain_text('已清空当前文档')
  expect(preview).not_to_contain_text('ONLY_AFTER')
  assert p.evaluate("calls.length===4 && fixtureWrites.length===0")
  restore(cleared);expect(preview).to_contain_text('ONLY_AFTER')
  print('PASS authoring gutter, exact range privacy, ordinary/pasted code targets, progressive chat, confirmed local clear, undo and zero disk autosave',flush=True)
  browser.close();sys.exit(0)
 if meeting_test:
  import re
  preview=q('#preview')
  def ask():
   q('[data-ai-prompt]').fill(meeting_fixture['request'])
   expect(q('[data-ai-target]')).to_contain_text('不发送原正文')
   q('[data-ai-send]').click()
   return q('.studio-ai-turn').last
  p.evaluate('window.meetingPartial=true')
  failed=ask()
  expect(failed.locator('.studio-ai-result')).to_contain_text('回复未完')
  status=failed.locator('details')
  if status.get_attribute('open') is None:status.locator('summary').click()
  step=failed.locator('.studio-ai-step').filter(has_text='请求所选模型')
  expect(step.locator('.studio-ai-badge')).to_have_attribute('data-status','error')
  expect(preview.locator('.qy-rich-block,.mermaid-diagram')).to_have_count(0)
  assert p.evaluate('markdown')==fixture and p.evaluate('fixtureWrites.length')==0
  p.evaluate('window.meetingPartial=false')
  completed=ask()
  expect(completed.locator('summary')).to_contain_text('已更新正文',timeout=20000)
  expect(preview.locator('.qy-chart-canvas svg')).to_have_count(2)
  expect(preview.locator('.mermaid-diagram svg')).to_have_count(1)
  expect(preview.locator('h1').last).to_contain_text(meeting_fixture['draft']['title'])
  expect(preview).to_contain_text('原段保留 PRIVATE_SOURCE_473')
  expect(preview).to_contain_text('模拟会议纪要：人物、事项与数据仅用于演示')
  expect(preview.locator('.studio-edit-rich')).to_have_count(3)
  assert p.evaluate("calls.every(r=>r.meeting&&r.context===undefined&&!JSON.stringify(r).includes('PRIVATE_SOURCE_473'))")
  completed.get_by_role('button',name='撤销本次').click()
  expect(preview.locator('.qy-chart-canvas,.mermaid-diagram')).to_have_count(0)
  expect(preview.get_by_text('末尾仍然保留。')).to_be_visible()
  expect(ask().locator('summary')).to_contain_text('已更新正文',timeout=20000)
  q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
  saved=p.evaluate('markdown')
  if '--meeting-real-wording' in sys.argv:
   assert '~~~text\nfor action in meeting.actions:' in saved
   expect(preview.locator('pre code').filter(has_text='for action in meeting.actions:')).to_have_count(1)
  assert saved.startswith(fixture) and len(re.findall(r'(?m)^~~~(?:echarts|mermaid)$',saved))==3
  vals=[json.loads(v) for v in re.findall(r'(?m)^~~~echarts\n([^\n]+)\n~~~$',saved)]
  assert vals[0]['series'][0]['data']==[12,24,16]
  assert [x['value'] for x in vals[1]['series'][0]['links']]==[12,12,24,24,16,16]
  p.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
  expect(preview.locator('.qy-chart-canvas svg')).to_have_count(2)
  expect(preview.locator('.mermaid-diagram svg')).to_have_count(1)
  if w>=1000:
   p.set_viewport_size({'width':w,'height':1810})
   q('[data-mode=preview]').click()
   q('#toast-region').evaluate('e=>e.replaceChildren()')
   expect(preview.locator('.qy-chart-canvas svg')).to_have_count(2)
   expect(preview.locator('.mermaid-diagram svg')).to_have_count(1)
   preview.locator('h2').filter(has_text='模拟资源分配').evaluate("el=>el.scrollIntoView({block:'start',behavior:'instant'})")
   p.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
   p.screenshot(path=str(out/'会议纪要_原生柱状图桑基图和流程图.png'),animations='disabled')
  assert not errs,errs
  print('PASS exact meeting prompt, failure receipt marks reached provider as failed, no partial writes, no private context, native bar+sankey+editable flow, one undo and saved reopen',flush=True)
  browser.close();sys.exit(0)
 if plain_chat_test or legacy_chat_focus:
  dialogs=[]
  p.on('dialog',lambda d:(dialogs.append(d.message),d.accept()))
  gear.click();q('[data-ai-profile]').select_option('cloud-id');q('#settings-close').click()
  box=q('[data-ai-prompt]');send=q('[data-ai-send]');latest=q('.studio-ai-turn').last
  if legacy_chat_focus:q('[data-ai-scope]').select_option('document')
  else:expect(q('[data-ai-scope]')).to_have_count(0)
  box.click();p.keyboard.insert_text('你好啊')
  if plain_chat_test:
   box.dispatch_event('compositionstart')
   p.keyboard.press('Enter');assert p.evaluate('calls.length')==0
   box.dispatch_event('compositionend');box.fill('你好啊')
  send.click()
  expect(latest).to_contain_text('你好，今天想聊些什么？')
  if legacy_chat_focus:
   observed=p.evaluate("document.activeElement?.tagName")
   assert dialogs and not p.evaluate("document.activeElement?.matches('[data-ai-prompt]')")
   assert p.evaluate('calls[0].context.scope')=='document'
   print('BASELINE: native confirmation, document scope on a greeting and textarea not focused after the send button disappears:', observed,flush=True)
   browser.close();sys.exit(0)
  assert not dialogs,dialogs
  expect(box).to_be_focused()
  assert not latest.locator('.studio-ai-timeline').count()
  assert p.evaluate("calls[0].context===undefined && calls[0].chat.prompt==='你好啊' && calls[0].chat.history.length===0")
  p.keyboard.insert_text('你刚才说了什么？');expect(box).to_have_value('你刚才说了什么？')
  p.keyboard.press('Enter')
  expect(latest).to_contain_text('我刚才向你问好。')
  expect(box).to_be_focused()
  assert p.evaluate("calls[1].intent?.prompt==='你刚才说了什么？' && !calls[1].context && !calls[1].chat && calls[2].chat.history.map(x=>x.role).join(',')==='user,assistant' && calls[2].chat.history[0].content==='你好啊'")
  p.screenshot(path=str(out/'普通聊天_连续问答无弹窗.png'),animations='disabled')
  p.keyboard.insert_text('等一下');p.keyboard.press('Enter');p.wait_for_function("()=>typeof window.releaseChat==='function'")
  expect(box).to_be_focused()
  p.keyboard.insert_text('下一轮草稿');expect(box).to_have_value('下一轮草稿')
  q('[data-ai-stop]').click()
  expect(box).to_be_focused();expect(box).to_have_value('下一轮草稿')
  p.evaluate('releaseChat()')
  box.fill('模拟失败');send.click();expect(latest).to_contain_text('模型暂时无法回复')
  expect(box).to_be_focused();expect(box).to_have_value('模拟失败')
  gear.click();q('[data-ai-profile]').select_option('local-id');q('#settings-close').click()
  box.fill('普通问答');send.click();expect(latest).to_contain_text('这是普通聊天回复')
  assert p.evaluate("calls.at(-1).intent?.prompt==='普通问答' && !calls.at(-1).chat && !calls.at(-1).context")
  target=q('#preview p').filter(has_text='交付进展原稿')
  target.click(position={'x':22,'y':8});p.keyboard.press('Escape')
  gear.click();q('[data-ai-profile]').select_option('cloud-id');q('#settings-close').click()
  mode=q('[data-ai-intent]')
  # Neither a direct edit instruction nor a local command can bypass chat-only.
  mode.select_option('chat')
  box.fill('把文档内容清空');send.click();expect(latest).to_contain_text('这是普通聊天回复')
  assert p.evaluate("calls.at(-1).context===undefined && calls.at(-1).chat.prompt==='把文档内容清空'") and not dialogs
  mode.select_option('edit')
  box.fill('更紧凑一些')
  expect(q('[data-ai-target]')).to_contain_text('编辑正文')
  mode.select_option('auto')
  box.fill('新增段落：项目背景')
  expect(q('[data-ai-target]')).to_contain_text('先仅发送指令')
  # Even a deliberately wrong model classification cannot upgrade an ambiguous
  # question into permission to disclose or edit the user's selected paragraph.
  count_before=p.evaluate('calls.length')
  box.fill('当前选区会不会太长？');send.click()
  expect(latest).not_to_have_attribute('data-status','running')
  assert p.evaluate('calls.length')==count_before+1 and p.evaluate("!!calls.at(-1).intent && !calls.at(-1).context")
  expect(q('#preview')).to_contain_text('交付进展原稿')
  count_before=p.evaluate('calls.length')
  box.fill('“交付进展原稿”开头那几句太像通知了，想读起来像同事说话。');send.click()
  expect(latest.locator('summary')).to_contain_text('已更新正文')
  assert p.evaluate('calls.length')==count_before+2 and p.evaluate("!!calls.at(-2).intent && !calls.at(-2).context && calls.at(-1).context.blocks.length===1 && !JSON.stringify(calls.at(-1)).includes('保留这一段')")
  latest.get_by_role('button',name='撤销本次').click();expect(q('#preview')).to_contain_text('交付进展原稿')
  box.fill('把当前段落改写一遍')
  expect(q('[data-ai-target]')).to_contain_text('编辑正文')
  send.click();expect(latest.locator('summary')).to_contain_text('已更新正文')
  assert p.evaluate("calls.at(-1).chat===undefined && calls.at(-1).context.blocks.length===1 && !JSON.stringify(calls.at(-1)).includes('保留这一段')")
  expect(q('#preview')).to_contain_text('AI 完成了正文的第一次改写')
  latest.get_by_role('button',name='撤销本次').click();expect(q('#preview')).to_contain_text('交付进展原稿')
  box.fill('如何修改当前文档的图表？');send.click();expect(latest).to_contain_text('这是普通聊天回复')
  assert p.evaluate("calls.at(-1).context===undefined && calls.at(-1).chat.history.every(m=>!m.content.includes('AI 完成了正文'))")
  box.fill('把整篇文档的首尾两段分别改写');send.click()
  expect(latest.locator('summary')).to_contain_text('已更新正文')
  assert p.evaluate("calls.at(-1).context.scope==='document' && calls.at(-1).context.blocks.length>1")
  expect(q('#preview')).to_contain_text('首段内容已整理')
  expect(q('#preview')).to_contain_text('末段内容已整理')
  p.screenshot(path=str(out/'一次编辑更新文档首尾两段.png'),animations='disabled')
  latest.get_by_role('button',name='撤销本次').click()
  expect(q('#preview')).to_contain_text('交付进展原稿')
  assert p.evaluate('!fixtureWrites.length') and not dialogs and not errs,(dialogs,errs)
  p.screenshot(path=str(out/'轻阅Studio_问候与正文修改.png'),animations='disabled')
  print('PASS cloud plain chat without context or popup, continuous keyboard/IME entry, text-only bounded history, stop/error focus, model isolation, manual-authorized edit and undo',flush=True)
  browser.close();sys.exit(0)
 if toolbar_document_attach_test:
  q('[data-studio-module=ai]').click()
  p.evaluate(r"""()=>{
   window.attachTestRequests=[];
   window.qingyue.openDialog=async()=>'/fixture/项目 #1 (复核).pdf';
   window.qingyue.attachFile=async input=>{
    window.attachTestRequests.push(input);
    return {name:'项目 #1 (复核).pdf',relative:'工作区交付周报.assets/项目 #1 (复核).pdf'};
   };
  }""")
  preview=q('#preview')
  anchor=preview.locator('p').filter(has_text='定位段落。')
  anchor.scroll_into_view_if_needed()
  anchor.evaluate("""el=>{const r=el.getBoundingClientRect();el.closest('#preview').dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.left+12,clientY:r.top-3}));}""")
  expect(q('#studio-writing-target')).to_contain_text('前')
  q('#insert-button').click()
  attachment=preview.get_by_role('link',name='附件：项目 #1 (复核).pdf',exact=True)
  expect(attachment).to_be_visible()
  local=attachment.get_attribute('data-local-path')
  assert local and local.endswith('项目 #1 (复核).pdf'),local
  q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
  saved=p.evaluate('markdown')
  assert all(token in saved for token in ('%23','%28','%29'))
  assert saved.index('前文保持。')<saved.index('[附件：项目 #1 (复核).pdf]')<saved.index('定位段落。')
  assert '前文保持。' in saved and '末尾保持。' in saved and p.evaluate('attachTestRequests.length')==1
  assert p.evaluate('attachTestRequests[0]')=={'source':'/fixture/项目 #1 (复核).pdf','documentPath':'/fixture/工作区交付周报.md'}
  assert not errs,errs
  print('PASS toolbar attachment honors visual insertion caret and encodes a literal hash and parentheses without breaking the linked filename',flush=True)
  browser.close();sys.exit(0)
 if clipboard_image_test:
  q('[data-studio-module=ai]').click()
  preview=q('#preview')
  if w<1000:q('#studio-page-mode').click()
  anchor=preview.locator('p').filter(has_text='定位段落。')
  def place():
   anchor.scroll_into_view_if_needed()
   anchor.evaluate("""el=>{const r=el.getBoundingClientRect();el.closest('#preview').dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.left+12,clientY:r.top-3}));}""")
   expect(q('#studio-insertion-caret')).to_be_visible()
   assert p.evaluate("document.activeElement?.id")== 'preview'
  p.evaluate("""()=>{
   window.pasteFixture=(node,names=['截图一.png','截图二.svg'],plain='')=>{
    const files=new DataTransfer();
    if(plain)files.setData('text/plain',plain);
    for(const name of names){
     const svg=name.endsWith('.svg');
     const bytes=svg?'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 28"><rect width="90" height="25" rx="3" fill="royalblue"/></svg>':
       Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWZkAAAAASUVORK5CYII='),c=>c.charCodeAt(0));
     const file=new File([bytes],name,{type:svg?'image/svg+xml':'image/png'});
     if(window.holdFixturePaste)Object.defineProperty(file,'arrayBuffer',{value:async()=>{
       await new Promise(r=>window.releaseFixturePaste=r);return File.prototype.arrayBuffer.call(file);
     }});
     files.items.add(file);
    }
    node.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:files}));
   };
  }""")
  images=preview.locator('img')
  place()
  preview.evaluate('el=>pasteFixture(el)')
  expect(images).to_have_count(2)
  assert images.evaluate_all("icons=>Promise.all(icons.map(i=>i.decode())).then(()=>icons.every(i=>i.naturalWidth>0))")
  q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
  saved=p.evaluate('markdown')
  assert saved.index('前文保持。')<saved.index('![截图一.png]')<saved.index('![截图二.svg]')<saved.index('定位段落。')
  q('#studio-visual-undo').click()
  expect(images).to_have_count(0)
  q('#studio-visual-redo').click()
  expect(images).to_have_count(2)
  code=preview.get_by_text('测试代码保留',exact=True)
  code.evaluate("el=>pasteFixture(el,['不进代码.png'])")
  expect(q('#toast-region')).to_contain_text('不能把图片粘进代码块')
  expect(images).to_have_count(2)
  place()
  p.evaluate("window.holdFixturePaste=true")
  preview.evaluate("el=>pasteFixture(el,['滞后截图.png'])")
  p.wait_for_function("()=>typeof window.releaseFixturePaste==='function'")
  q('#open-button').click()
  a=p.get_by_role('tab',name='工作区交付周报.md',exact=True)
  b=p.get_by_role('tab',name='乙文验收.md',exact=True)
  expect(b).to_have_attribute('aria-selected','true')
  expect(images).to_have_count(0)
  a.click();expect(a).to_have_attribute('aria-selected','true')
  p.evaluate("window.holdFixturePaste=false;releaseFixturePaste()")
  expect(q('#toast-region')).to_contain_text('文档位置已变化')
  expect(images).to_have_count(2)
  place()
  p.evaluate("window.holdFixturePaste=true;window.releaseFixturePaste=null")
  preview.evaluate("el=>pasteFixture(el,['用户草稿保留.png'])")
  p.wait_for_function("()=>typeof window.releaseFixturePaste==='function'")
  preview.locator('p').filter(has_text='末尾保持。').click(position={'x':25,'y':8})
  field=q('.studio-visual-field')
  field.fill('图片尚未解码时输入的草稿。')
  p.evaluate("window.holdFixturePaste=false;releaseFixturePaste()")
  expect(q('#toast-region')).to_contain_text('文档位置已变化')
  expect(field).to_have_text('图片尚未解码时输入的草稿。')
  field.evaluate("el=>pasteFixture(el,['文本剪贴缩略图.png'],'文字仍可粘贴。')")
  expect(field).to_contain_text('文字仍可粘贴。')
  expect(images).to_have_count(2)
  if os.environ.get('QY_CLIPBOARD_HOTKEY'):
   q('#studio-inline-actions').get_by_role('button',name='取消',exact=True).click()
   p.context.grant_permissions(['clipboard-read','clipboard-write'])
   await_clipboard = """async ()=>{
    const c=document.createElement('canvas');c.width=700;c.height=240;
    const x=c.getContext('2d');x.fillStyle='#f1f6ff';x.fillRect(0,0,c.width,c.height);
    x.fillStyle='#17324f';x.font='bold 34px sans-serif';x.fillText('工作进展 · 剪贴板测试图片',36,61);
    x.fillStyle='#4779c3';x.fillRect(42,115,190,22);x.fillRect(42,157,350,22);
    x.fillStyle='#365a80';x.font='24px sans-serif';x.fillText('检查项：已插入正文',42,218);
    await navigator.clipboard.write([new ClipboardItem({'image/png':await new Promise(r=>c.toBlob(r,'image/png'))})]);
   }"""
   p.evaluate(await_clipboard)
   place()
   p.keyboard.press('Control+v')
   expect(images).to_have_count(3)
   assert images.evaluate_all("rows=>Promise.all(rows.map(i=>i.decode())).then(()=>rows.some(i=>i.naturalWidth===700))")
   q('#toast-region').evaluate('e=>e.replaceChildren()')
   p.screenshot(path=str(out/'正文按CtrlV粘贴截图.png'),animations='disabled')
   q('#studio-visual-undo').click()
   expect(images).to_have_count(2)
   print('PASS real Chromium keyboard Ctrl+V from browser clipboard, embedded raster decoded at 700px and undo restored document',flush=True)
  assert p.evaluate('fixtureWrites.length')==1 and not errs,errs
  print('PASS pasted PNG and SVG at the visible document caret, one undo/redo, protected block refusal, stale clipboard canceled on A→B→A, uncommitted typing preserved',flush=True)
  browser.close();sys.exit(0)
 if toolbar_image_anchor_test:
  q('[data-studio-module=ai]').click()
  p.evaluate(r"""()=>{
   window.testImageReads=0;window.testHoldImage=false;
   window.qingyue.openDialog=async()=>{if(window.testHoldImage)await new Promise(r=>window.releaseImagePicker=r);return '/fixture/插入样本.png';};
   window.qingyue.statFile=async path=>({isFile:true,name:path.split('/').at(-1),size:300,revision:'a'.repeat(64),modifiedAt:1});
   window.qingyue.readBinary=async()=>{window.testImageReads++;return Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWZkAAAAASUVORK5CYII='),c=>c.charCodeAt(0));};
  }""")
  preview=q('#preview')
  anchor=preview.locator('p').filter(has_text='定位段落。')
  anchor.scroll_into_view_if_needed()
  anchor.evaluate("""el=>{const r=el.getBoundingClientRect();el.closest('#preview').dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.left+12,clientY:r.top-3}));}""")
  expect(q('#studio-writing-target')).to_contain_text('前')
  expect(q('#studio-insertion-caret')).to_be_visible()
  q('#insert-button').click()
  expect(preview.locator('img[alt="插入样本.png"]')).to_have_count(1)
  q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
  before=p.evaluate('markdown')
  assert before.index('前文保持。')<before.index('![插入样本.png]')<before.index('定位段落。')
  assert p.evaluate('testImageReads')==1
  p.evaluate('window.testHoldImage=true')
  q('#insert-button').click()
  p.wait_for_function("()=>typeof window.releaseImagePicker==='function'")
  preview.locator('p').filter(has_text='末尾保持。').click(position={'x':22,'y':8})
  q('.studio-visual-field').fill('选择图片期间的新正文。')
  q('#studio-inline-actions').get_by_role('button',name='完成',exact=True).click()
  p.evaluate('window.testHoldImage=false;window.releaseImagePicker()')
  expect(q('#toast-region')).to_contain_text('文档位置已变化')
  assert p.evaluate('testImageReads')==1
  expect(preview.locator('img[alt="插入样本.png"]')).to_have_count(1)
  q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
  assert '选择图片期间的新正文。' in p.evaluate('markdown') and not errs,errs
  print('PASS toolbar image uses visible insertion caret and rejects late selection before reading after a personal edit',flush=True)
  browser.close();sys.exit(0)
 if authoring_restart_test:
  q('[data-studio-module=ai]').click()
  q('#studio-page-mode').click()
  expect(q('#preview .studio-document-sheet')).to_have_count(2)
  q('#open-button').click()
  b=p.get_by_role('tab',name='乙文验收.md',exact=True)
  a=p.get_by_role('tab',name='工作区交付周报.md',exact=True)
  expect(b).to_have_attribute('aria-selected','true')
  q('#studio-visual-button').click()
  expect(q('#studio-flow-mode')).to_have_attribute('aria-pressed','true')
  a.click();expect(a).to_have_attribute('aria-selected','true')
  expect(q('#studio-page-mode')).to_have_attribute('aria-pressed','true')
  p.wait_for_function("""()=>{const s=JSON.parse(localStorage.getItem('qy-tab-layout-session')||'{}');
   return s.tabs?.length===2&&s.tabs.find(t=>t.id===s.activeTabId)?.studioAuthoring==='page'&&s.tabs.some(t=>t.studioAuthoring==='flow');
  }""")
  p.reload()
  expect(q('.app-shell')).to_have_attribute('data-ready','true')
  expect(a).to_have_attribute('aria-selected','true')
  expect(q('#studio-page-mode')).to_have_attribute('aria-pressed','true')
  expect(q('#preview .studio-document-sheet')).to_have_count(2)
  b.click();expect(b).to_have_attribute('aria-selected','true')
  expect(q('#studio-flow-mode')).to_have_attribute('aria-pressed','true')
  expect(q('#preview .studio-document-sheet')).to_have_count(0)
  expect(q('#preview')).to_contain_text('B_ONLY_62')
  p.wait_for_function("()=>{const sec=JSON.parse(localStorage.getItem('qy-tab-layout-session')||'{}');return sec.tabs?.find(t=>t.id===sec.activeTabId)?.name==='乙文验收.md';}")
  p.evaluate("localStorage.setItem('qy-layout-explicit-startup','1')")
  p.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
  expect(a).to_have_attribute('aria-selected','true')
  expect(q('#studio-visual-button')).to_have_attribute('aria-pressed','false')
  assert 'active' in (q('[data-mode=preview]').get_attribute('class') or '').split()
  b.click();expect(q('#studio-flow-mode')).to_have_attribute('aria-pressed','true')
  assert p.evaluate('markdown')==fixture and p.evaluate('fixtureWrites.length')==0 and not errs,errs
  print('PASS reopening previous workspace restores each tag’s own page or flow mode without modifying Markdown',flush=True)
  browser.close();sys.exit(0)
 if undo_other_tab_test:
  ai=q('[data-studio-module=ai]')
  visual=q('#studio-visual-button')
  a=p.get_by_role('tab',name='工作区交付周报.md',exact=True)
  b=p.get_by_role('tab',name='乙文验收.md',exact=True)
  q('#preview p').filter(has_text='本轮只润色甲文。').click(position={'x':22,'y':8})
  p.keyboard.press('Escape')
  q('[data-ai-prompt]').fill('润色甲文当前这一段')
  q('[data-ai-send]').click()
  latest=q('.studio-ai-turn').last
  expect(latest.locator('summary')).to_contain_text('已更新正文')
  q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
  assert 'AI 完成了正文的第一次改写。' in p.evaluate('markdown')
  q('#open-button').click()
  expect(b).to_have_attribute('aria-selected','true')
  if ai.get_attribute('aria-expanded')!='true':ai.click()
  expect(q('.studio-ai-turn')).to_have_count(0)
  if visual.get_attribute('aria-pressed')!='true':visual.click()
  expect(q('#preview')).to_have_attribute('data-studio-visual-ready','true')
  q('#preview p').filter(has_text='B_ONLY_62').click(position={'x':24,'y':8})
  q('.studio-visual-field').fill('乙文用户随后编辑并保存的文字。')
  q('#studio-inline-actions').get_by_role('button',name='完成',exact=True).click()
  q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
  other=p.evaluate('secondary')
  assert '乙文用户随后编辑并保存的文字。' in other
  a.click();expect(a).to_have_attribute('aria-selected','true')
  if ai.get_attribute('aria-expanded')!='true':ai.click()
  expect(latest.locator('summary')).to_contain_text('已更新正文')
  latest.get_by_role('button',name='撤销本次',exact=True).click()
  expect(latest.locator('summary')).to_contain_text('已撤销正文')
  q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
  assert p.evaluate('markdown')==fixture and p.evaluate('secondary')==other
  request=p.evaluate('calls')
  assert len(request)==1 and len(request[0]['context']['blocks'])==1
  assert 'B_ONLY_62' not in json.dumps(request,ensure_ascii=False)
  b.click();expect(b).to_have_attribute('aria-selected','true')
  expect(q('#preview')).to_contain_text('乙文用户随后编辑并保存的文字。')
  expect(q('#preview')).not_to_contain_text('本轮只润色甲文。')
  assert p.evaluate('fixtureWrites')==['/fixture/工作区交付周报.md','/fixture/乙文验收.md','/fixture/工作区交付周报.md']
  assert not errs,errs
  print('PASS AI receipt undo restores only the originating tab after an independent manual edit and save in the other tab',flush=True)
  browser.close();sys.exit(0)
 if save_as_tab_test:
  p.evaluate("window.fixtureDelayedPicker=true;window.fixturePickOverride='/fixture/新的甲文副本.md'")
  if q('[data-studio-module=ai]').get_attribute('aria-expanded')=='true':q('[data-studio-module=ai]').click()
  first=p.get_by_role('tab',name='工作区交付周报.md',exact=True)
  q('#open-button').click()
  second=p.get_by_role('tab',name='乙文验收.md',exact=True)
  expect(second).to_have_attribute('aria-selected','true')
  first.click()
  expect(first).to_have_attribute('aria-selected','true')
  p.keyboard.press('Control+Shift+s')
  p.wait_for_function("()=>typeof window.releaseFixturePicker==='function'")
  second.click();expect(second).to_have_attribute('aria-selected','true')
  first.click();expect(first).to_have_attribute('aria-selected','true')
  p.evaluate("window.fixtureDelayedPicker=false;window.releaseFixturePicker()")
  expect(q('#toast-region')).to_contain_text('文档已切换，请重新选择保存位置')
  assert p.evaluate('exportTests.length===0&&fixtureWrites.length===0')
  expect(first).to_have_attribute('aria-selected','true')
  p.keyboard.press('Control+Shift+s')
  p.wait_for_function("()=>fixtureWrites.length===1")
  expect(p.get_by_role('tab',name='新的甲文副本.md',exact=True)).to_have_attribute('aria-selected','true')
  assert p.evaluate('fixtureWrites[0]')=='/fixture/新的甲文副本.md'
  assert p.evaluate("exportTests[0].content")==fixture
  assert 'B_ONLY_62' in p.evaluate('secondary') and not errs,errs
  print('PASS Save As chooser roundtrip does not write or relink old tab; explicit retry saves the correct document copy',flush=True)
  browser.close();sys.exit(0)
 if delayed_publisher_test:
  q('[data-studio-module=ai]').click()
  first=p.get_by_role('tab',name='工作区交付周报.md',exact=True)
  q('#open-button').click()
  second=p.get_by_role('tab',name='乙文验收.md',exact=True)
  expect(second).to_have_attribute('aria-selected','true')
  first.click()
  publish=p.get_by_role('button',name='专业出版',exact=True)
  publish.click()
  for _ in range(80):
   if held_publisher:break
   p.wait_for_timeout(100)
  assert len(held_publisher)==1, 'Publisher module did not load lazily under test'
  second.click();expect(second).to_have_attribute('aria-selected','true')
  first.click();expect(first).to_have_attribute('aria-selected','true')
  route,chunk=held_publisher.pop()
  p.unroute('**/'+chunk.name)
  route.fulfill(path=str(chunk),content_type='text/javascript')
  p.wait_for_function("() => performance.getEntriesByType('resource').some(r=>r.name.endsWith('/'+window.testPublisherModule))")
  p.evaluate("() => new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))")
  expect(q('#utility-modal')).to_be_hidden()
  assert p.evaluate('exportTests.length===0&&fixtureWrites.length===0')
  publish.click()
  expect(q('#utility-title')).to_have_text('专业出版')
  expect(q('#studio-pub-title')).to_have_value('工作区交付周报')
  assert not errs,errs
  print('PASS delayed publisher module cannot reopen on tab roundtrip; explicit retry opens the correct document only',flush=True)
  browser.close();sys.exit(0)
 if tab_authoring_modes_test:
  q('[data-studio-module=ai]').click()
  paged=q('#studio-page-mode')
  authoring=q('#studio-visual-button')
  first=p.get_by_role('tab',name='工作区交付周报.md',exact=True)
  paged.click()
  expect(paged).to_have_attribute('aria-pressed','true')
  expect(q('#preview .studio-document-sheet')).to_have_count(2)
  q('#open-button').click()
  second=p.get_by_role('tab',name='乙文验收.md',exact=True)
  expect(second).to_have_attribute('aria-selected','true')
  expect(authoring).to_have_attribute('aria-pressed','false')
  authoring.click()
  expect(q('#studio-flow-mode')).to_have_attribute('aria-pressed','true')
  expect(q('#preview')).to_contain_text('B_ONLY_62')
  first.click()
  expect(first).to_have_attribute('aria-selected','true')
  expect(authoring).to_have_attribute('aria-pressed','true')
  expect(paged).to_have_attribute('aria-pressed','true')
  expect(q('#preview .studio-document-sheet')).to_have_count(2)
  expect(q('#preview')).not_to_contain_text('B_ONLY_62')
  q('#toast-region').evaluate('e=>e.replaceChildren()')
  p.screenshot(path=str(out/'返回甲文_仍是页面排版.png'),animations='disabled')
  second.click()
  expect(authoring).to_have_attribute('aria-pressed','true')
  expect(q('#studio-flow-mode')).to_have_attribute('aria-pressed','true')
  expect(q('#preview .studio-document-sheet')).to_have_count(0)
  expect(q('#preview')).to_contain_text('B_ONLY_62')
  q('[data-mode=preview]').click()
  expect(authoring).to_have_attribute('aria-pressed','false')
  first.click()
  expect(authoring).to_have_attribute('aria-pressed','true')
  expect(paged).to_have_attribute('aria-pressed','true')
  second.click()
  expect(authoring).to_have_attribute('aria-pressed','false')
  assert p.evaluate('markdown')==fixture and p.evaluate('fixtureWrites.length')==0 and not errs,errs
  print('PASS tabs remember separate page, flow and reading modes without changing either document',flush=True)
  browser.close();sys.exit(0)
 if export_suffix_test:
  if q('[data-studio-module=ai]').get_attribute('aria-expanded')=='true':q('[data-studio-module=ai]').click()
  def export(format,path):
   p.evaluate("path=>window.fixturePickOverride=path",path)
   q('#export-button').click()
   q('.export-choice').filter(has_text=format).click()
  export('PDF','/fixture/同名但不是PDF.txt')
  expect(q('#toast-region')).to_contain_text('请使用 .pdf 扩展名')
  assert p.evaluate('exportTests.length===0&&fixtureWrites.length===0')
  export('PDF','/fixture/报告.PDF')
  p.wait_for_function('()=>exportTests.length===1')
  assert p.evaluate("exportTests[0].path==='/fixture/报告.PDF' && exportTests[0].kind==='pdf'")
  export('HTML 网页','/fixture/报告.htm')
  p.wait_for_function('()=>exportTests.length===2')
  assert p.evaluate("exportTests[1].path==='/fixture/报告.htm' && exportTests[1].kind==='html'")
  export('Markdown','/fixture/报告.markdown')
  p.wait_for_function('()=>exportTests.length===3')
  assert p.evaluate("exportTests[2].path==='/fixture/报告.markdown' && exportTests[2].kind==='md'")
  assert p.evaluate('markdown')==fixture and not errs,errs
  print('PASS ordinary export blocks wrong extension before write and keeps valid case and aliases for PDF, HTML and Markdown',flush=True)
  browser.close();sys.exit(0)
 if filtered_export_test:
  if q('[data-studio-module=ai]').get_attribute('aria-expanded')=='true':q('[data-studio-module=ai]').click()
  q('#export-button').click()
  q('.export-choice').filter(has_text='Markdown').click()
  p.wait_for_function("()=>exportTests.length===1")
  output=p.evaluate('exportTests[0]')
  assert output['kind']=='md'
  if os.environ.get('QY_ROUNDTRIP_OUTPUT'):Path(os.environ['QY_ROUNDTRIP_OUTPUT']).write_bytes(output['content'].encode('utf-8'))
  assert ids[0] in output['content'] and ids[1] in output['content']
  assert ids[2] not in output['content'], 'Unused image bytes were included in a Markdown sharing copy'
  assert p.evaluate('markdown')==fixture
  assert p.evaluate('fixtureWrites')==['/fixture/export-工作区交付周报.md']
  expect(q('#preview img[alt="正文图"]')).to_have_count(1)
  assert q('#preview img[alt="正文图"]').evaluate("async e=>{await e.decode();return e.naturalWidth>0}")
  q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
  assert ids[2] in p.evaluate('markdown'), 'Export-only pruning changed the working document or removed undo resources'
  assert not errs,errs
  print('PASS Markdown export withholds unreferenced embedded bytes, preserves visible and literal references, and leaves working document and normal save unchanged',flush=True)
  browser.close();sys.exit(0)
 if return_to_tab_export_test:
  p.evaluate("window.fixtureDelayedPicker=true")
  if q('[data-studio-module=ai]').get_attribute('aria-expanded')=='true':q('[data-studio-module=ai]').click()
  first_tab=p.get_by_role('tab',name='工作区交付周报.md',exact=True)
  q('#open-button').click()
  second_tab=p.get_by_role('tab',name='乙文验收.md',exact=True)
  expect(second_tab).to_have_attribute('aria-selected','true')
  first_tab.click()
  expect(first_tab).to_have_attribute('aria-selected','true')
  def begin():
   q('#export-button').click()
   q('.export-choice').filter(has_text='HTML 网页').click()
  begin()
  p.wait_for_function("()=>typeof window.releaseFixturePicker==='function'")
  second_tab.click()
  expect(second_tab).to_have_attribute('aria-selected','true')
  first_tab.click()
  expect(first_tab).to_have_attribute('aria-selected','true')
  p.evaluate("window.fixtureDelayedPicker=false;window.releaseFixturePicker()")
  expect(q('#toast-region')).to_contain_text('文档已变化，请重新导出')
  assert p.evaluate('exportTests.length===0&&fixtureWrites.length===0')
  begin()
  p.wait_for_function("()=>exportTests.length===1")
  payload=p.evaluate('exportTests[0]')
  assert payload['kind']=='html' and '回到甲文也不能自动续导' in payload['html'] and 'B_ONLY_62' not in payload['html']
  assert p.evaluate('fixtureWrites.length===0&&markdown')==fixture
  assert not errs,errs
  print('PASS delayed ordinary export is cancelled after switching away and back; retry uses only the current document and leaves both sources untouched',flush=True)
  browser.close();sys.exit(0)
 if imported_chart_ai_test:
  import re
  def shapes(document):
   return {x['title']['text']:x for x in [json.loads(raw) for raw in re.findall(r'(?ms)^(?:~{3,}|'+chr(96)+r'{3,})echarts\n(.*?)\n^(?:~{3,}|'+chr(96)+r'{3,})$',document)]}
  before=shapes(fixture)
  assert set(before)=={'CSV 批次','Excel 批次'}
  assert before['Excel 批次']['series'][0]['data']==[26,0]
  graph=q('#preview .qy-rich-block').filter(has_text='Excel 批次')
  expect(graph).to_have_count(1)
  graph.get_by_role('button',name=re.compile('用 AI 修改第 .* 行原图')).click()
  prompt=q('[data-ai-prompt]')
  prompt.fill('把选中柱状图换成折线，然后导出 PDF')
  expect(q('[data-ai-target]')).to_contain_text('修改后本机导出')
  q('[data-ai-send]').click()
  turn=q('.studio-ai-turn').last
  expect(turn.locator('summary')).to_contain_text('已编辑并导出',timeout=25000)
  received=p.evaluate('calls')
  assert len(received)==1 and len(received[0]['context']['blocks'])==1
  assert received[0]['context']['prompt']=='把选中柱状图换成折线'
  assert 'CSV 批次' not in json.dumps(received,ensure_ascii=False)
  assert p.evaluate('exportTests.length===1 && exportTests[0].kind==="pdf"')
  captured=p.evaluate('exportTests[0].html')
  assert all(value in captured for value in ('CSV 批次','Excel 批次','甲站','甲;东'))
  q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
  turned=shapes(p.evaluate('markdown'))
  assert turned['CSV 批次']==before['CSV 批次']
  change=json.loads(json.dumps(before['Excel 批次']))
  change['series'][0]['type']='line'
  assert turned['Excel 批次']==change
  turn.locator('summary').click()
  q('#toast-region').evaluate('e=>e.replaceChildren()')
  p.screenshot(path=str(out/'导入图表_AI定向改图并本地导出.png'),animations='disabled')
  turn.get_by_role('button',name='撤销正文',exact=True).click()
  expect(turn).to_contain_text('已导出的文件不受影响')
  q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
  assert shapes(p.evaluate('markdown'))==before
  assert p.evaluate('exportTests[0].html')==captured and p.evaluate('calls.length')==1
  p.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
  expect(q('#preview .qy-rich-block')).to_have_count(2)
  assert shapes(p.evaluate('markdown'))==before and not errs,errs
  print('PASS exact importer-saved charts -> one scoped test-model edit -> local PDF, undo only source, exported copy stays frozen and both original charts reopen unchanged',flush=True)
  browser.close();sys.exit(0)
 if deferred_compare_test:
  q('[data-studio-module=ai]').click()
  compare=q('.studio-primary-actions #diff-button')
  click_target=q('#preview p').filter(has_text='磁盘里原始保存的一段。')
  click_target.click(position={'x':20,'y':8})
  q('.studio-visual-field').fill('保留未保存的本地正文。')
  p.get_by_role('button',name='完成',exact=True).click()
  compare.click()
  expect(q('#diff-use-saved')).to_be_visible()
  q('#diff-use-saved').click()
  for _ in range(80):
   if held_diff:break
   p.wait_for_timeout(100)
  assert len(held_diff)==1, 'The first comparison did not request its deferred diff module.'
  q('#utility-close').click()
  expect(q('#utility-modal')).to_be_hidden()
  route,chunk=held_diff.pop()
  route.fulfill(path=str(chunk),content_type='text/javascript')
  p.wait_for_function("() => performance.getEntriesByType('resource').some(r=>r.name.endsWith('/'+window.testDiffModule))")
  p.evaluate("() => new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))")
  expect(q('#utility-modal')).to_be_hidden()
  expect(q('#preview')).to_contain_text('保留未保存的本地正文。')
  assert p.evaluate('fixtureWrites.length')==0
  compare.click()
  q('#diff-use-saved').click()
  expect(q('#diff-view')).to_contain_text('保留未保存的本地正文。')
  expect(q('#diff-view')).to_contain_text('磁盘里原始保存的一段。')
  assert p.evaluate('fixtureWrites.length')==0 and not errs,errs
  print('PASS closing file comparison during delayed module loading stays closed, and reopening compares the correct unchanged sources',flush=True)
  browser.close();sys.exit(0)
 if model_save_retry_test:
  gear.click()
  expect(q('#settings-ai-pane')).to_be_visible()
  q('[data-ai-new-profile]').click()
  q('[data-ai-preset]').select_option('openai')
  q('[data-ai-model]').fill('fixture-model')
  key=q('[data-ai-key]')
  mask=q('[data-ai-key-mask]')
  status=q('[data-ai-config-status]')
  save=q('[data-ai-profile-form]').get_by_role('button',name='保存连接',exact=True)
  p.evaluate("""()=>{window.failedSaveAttempts=[];window.saveFixtureAction='reject';
   const save=window.qingyue.studioAiSaveProfile;
   window.qingyue.studioAiSaveProfile=async params=>{
    window.failedSaveAttempts.push({size:new TextEncoder().encode(params.apiKey||'').length,model:params.model});
    if(window.saveFixtureAction==='reject')throw new Error('暂时未能写入配置: '+params.apiKey);
    if(window.saveFixtureAction==='hold')await new Promise((resolve,reject)=>window.failHeldSave=()=>reject(new Error('故意延迟的失败')));
    return save(params);
   };
  }""")
  key.fill('a测')
  expect(mask).to_have_text('****')
  secret='fixture-only-draft-key'
  key.fill(secret)
  expect(key).to_have_attribute('type','password')
  expect(mask).to_have_text('*'*len(secret))
  save.click()
  expect(status).to_contain_text('暂时未能写入配置')
  expect(status).to_contain_text('[密钥已隐藏]')
  expect(key).to_have_value(secret)
  expect(mask).to_have_text('*'*len(secret))
  expect(q('[data-ai-model]')).to_have_value('fixture-model')
  assert p.evaluate("(secret)=>!document.body.innerText.includes(secret)&&!JSON.stringify(localStorage).includes(secret)",secret)
  p.evaluate("window.saveFixtureAction='pass'")
  save.click()
  expect(status).to_contain_text('已保存并设为聊天模型')
  expect(key).to_have_value('')
  expect(mask).to_be_hidden()
  expect(q('[data-ai-saved-mask]')).to_have_text('*'*len(secret))
  assert p.evaluate('failedSaveAttempts')==[{'size':len(secret),'model':'fixture-model'}]*2
  key.fill('fixture-another-key')
  p.evaluate("window.saveFixtureAction='hold'")
  save.click()
  p.wait_for_function("()=>typeof window.failHeldSave==='function'")
  q('#settings-close').click()
  expect(q('#settings-modal')).to_be_hidden()
  gear.click()
  expect(q('#settings-ai-pane')).to_be_visible()
  expect(key).to_have_value('')
  p.evaluate("window.failHeldSave()")
  expect(save).to_be_enabled()
  expect(status).not_to_contain_text('故意延迟的失败')
  expect(key).to_have_value('')
  assert not errs,errs
  assert p.evaluate('calls.length')==0 and p.evaluate('discoveries.length')==0
  print('PASS failed settings save preserves the masked draft key only in the current dialog; retry saves and clears it; closing never resurrects it',flush=True)
  browser.close();sys.exit(0)
 if os_image_drop_test:
  q('[data-studio-module=ai]').click()
  p.evaluate(r"""()=>{
   const ids=new Map([['/fixture/一号图.png','image/png'],['/fixture/二号图.svg','image/svg+xml']]);
   window.testPathReads=[];window.testDropGrants=[];window.testHoldDropGrant=false;
   window.qingyue.getPathForFile=async file=>{
    if(window.testHoldDropGrant)await new Promise(resolve=>window.releaseDropGrant=resolve);
    const path='/fixture/'+file.name;window.testDropGrants.push(path);return path;
   };
   window.qingyue.statFile=async path=>({isFile:true,name:path.split('/').at(-1),size:300});
   window.qingyue.readBinary=async path=>{
    window.testPathReads.push(path);
    if(ids.get(path)==='image/png')return Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWZkAAAAASUVORK5CYII='),c=>c.charCodeAt(0));
    if(ids.get(path)==='image/svg+xml')return new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><rect width="90" height="40" fill="royalblue"/></svg>');
    throw new Error('bad fixture path');
   };
   window.testFileDrag=(node,type,names,ratio)=>{
    const files=new DataTransfer();
    for(const name of names)files.items.add(new File(['fixture'],name,{type:name.endsWith('.svg')?'image/svg+xml':'image/png'}));
    const rect=node.getBoundingClientRect();
    node.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:files,clientX:rect.left+25,clientY:rect.top+Math.max(2,rect.height*ratio)}));
   };
  }""")
  preview=q('#preview')
  para=preview.locator('p').filter(has_text='定位段落。')
  para.scroll_into_view_if_needed()
  names=['一号图.png','二号图.svg']
  def drag(node,event,names=names,ratio=.15):
   node.evaluate("(el,args) => window.testFileDrag(el,...args)",[event,names,ratio])
  drag(para,'dragenter')
  drag(para,'dragover')
  expect(q('#studio-chart-drop-marker')).to_be_visible()
  expect(q('#file-drop-overlay')).to_have_attribute('aria-hidden','true')
  expect(q('#studio-writing-target')).to_contain_text('定位段落。')
  p.screenshot(path=str(out/'系统图片_正文落点提示.png'),animations='disabled')
  drag(para,'drop')
  expect(preview.locator('img')).to_have_count(2)
  expect(q('#studio-chart-drop-marker')).to_have_count(0)
  assert preview.locator('img').evaluate_all('els=>Promise.all(els.map(e=>e.decode())).then(()=>els.every(e=>e.naturalWidth>0))')
  assert p.evaluate('testPathReads')==['/fixture/一号图.png','/fixture/二号图.svg']
  q('#save-button').click()
  expect(q('#saved-state')).to_contain_text('已保存')
  inserted=p.evaluate('markdown')
  assert inserted.index('前文保持。')<inserted.index('一号图.png')<inserted.index('二号图.svg')<inserted.index('定位段落。')
  assert '测试代码保留' in inserted
  code=preview.get_by_text('测试代码保留',exact=True)
  code.scroll_into_view_if_needed()
  drag(code,'dragover',names[:1])
  expect(q('#studio-chart-drop-marker')).to_have_count(0)
  drag(code,'drop',names[:1])
  expect(q('#toast-region')).to_contain_text('请把图片拖到普通段落前后')
  assert p.evaluate('testPathReads.length')==2
  p.evaluate('window.testHoldDropGrant=true')
  drag(para,'drop',names[:1])
  p.wait_for_function("() => typeof window.releaseDropGrant==='function'")
  block=preview.locator('p').filter(has_text='末尾保持。')
  block.click(position={'x':24,'y':8})
  edit=q('.studio-visual-editor [contenteditable=true]').first
  edit.fill('等图片授权时编辑的正文。')
  p.get_by_role('button',name='完成',exact=True).click()
  expect(preview.locator('p').filter(has_text='等图片授权时编辑的正文。')).to_be_visible()
  p.evaluate('window.releaseDropGrant()')
  expect(q('#toast-region')).to_contain_text('文档位置已变化')
  expect(preview.locator('img')).to_have_count(2)
  assert p.evaluate('testPathReads.length')==2
  q('#save-button').click()
  expect(q('#saved-state')).to_contain_text('已保存')
  assert '等图片授权时编辑的正文。' in p.evaluate('markdown')
  if os.environ.get('QY_CAPTURE_ROUNDTRIPS'):
   (out/'authoring-drop-images.md').write_bytes(p.evaluate('markdown').encode('utf-8'))
  assert not errs,errs
  if file_drop_switch_test:
   p.evaluate("window.testHoldDropGrant=true;window.releaseDropGrant=null")
   drag(para,'drop',names[:1])
   p.wait_for_function("() => typeof window.releaseDropGrant==='function'")
   first=p.get_by_role('tab',name='工作区交付周报.md',exact=True)
   q('#open-button').click()
   second=p.get_by_role('tab',name='乙文验收.md',exact=True)
   expect(second).to_have_attribute('aria-selected','true')
   first.click()
   expect(first).to_have_attribute('aria-selected','true')
   if q('#studio-visual-button').get_attribute('aria-pressed')!='true':q('#studio-visual-button').click()
   expect(q('#preview')).to_have_attribute('data-studio-visual-ready','true')
   q('#toast-region').evaluate('e=>e.replaceChildren()')
   p.evaluate('window.testHoldDropGrant=false;window.releaseDropGrant()')
   expect(q('#toast-region')).to_contain_text('文档位置已变化')
   assert p.evaluate('testPathReads.length')==2
   expect(preview.locator('img')).to_have_count(2)
   assert 'B_ONLY_62' in p.evaluate('secondary')
   print('PASS returning to the original tab never revives a pending native image grant',flush=True)
  print('PASS two OS image drop files keep order and exact paragraph anchor; code drops and stale grants cannot mutate document',flush=True)
  browser.close();sys.exit(0)
 if scene_save_bundle:
  is_board=scene_save_bundle=='whiteboard'
  scene=q(f'#preview [data-scene-kind="{scene_save_bundle}"]').first
  scene.click()
  host=q('#whiteboard-host' if is_board else '#mindmap-host')
  save_button=q('#whiteboard-save' if is_board else '#mindmap-save')
  if is_board:
   expect(host).to_have_attribute('data-scene-ready','true',timeout=25000)
   q(".studio-scene-toggle").click()
   expect(q("#studio-whiteboard-background")).to_be_visible()
   def change():
    q("#studio-whiteboard-background").fill("#e6f3e9")
  else:
   expect(host).to_contain_text('项目规划')
   def change():
    q('#studio-mindmap-layout').select_option('fishbone')
  p.evaluate(r"""()=>{window.testSceneSaves=[];window.testHoldSceneSaves=true;
   const bound=window.qingyue.writeFile;
   window.qingyue.writeFile=async params=>{
    if(!/\.(excalidraw|mindmap)$/.test(params.path))return bound(params);
    const data=JSON.parse(params.content);
    if(window.testHoldSceneSaves)await new Promise(resolve=>{window.finishSceneSave=resolve});
    window.testSceneSaves.push(data);
   };
  }""")
  save_button.click()
  p.wait_for_function("() => typeof window.finishSceneSave==='function'")
  change()
  p.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
  p.evaluate("window.finishSceneSave()")
  p.wait_for_function("() => window.testSceneSaves.length===1")
  prop="s=>s.appState.viewBackgroundColor" if is_board else "s=>s.data.layout"
  prev=p.evaluate(f"({prop})(window.testSceneSaves[0])")
  assert prev==('#ffffff' if is_board else 'mindMap'),prev
  expect(save_button).to_be_enabled()
  expect(q("#toast-region")).to_contain_text("之后的改动还未保存")
  confirm=[]
  p.once('dialog',lambda d:(confirm.append(d.message),d.dismiss()))
  q('#utility-close').click()
  assert confirm and '未应用或未保存' in confirm[0], 'A later edit was mislabeled as saved'
  expect(host).to_be_visible()
  assert p.evaluate("markdown")==fixture
  p.evaluate("window.testHoldSceneSaves=false")
  save_button.click()
  p.wait_for_function("() => window.testSceneSaves.length===2")
  curr=p.evaluate(f"({prop})(window.testSceneSaves[1])")
  assert curr==('#e6f3e9' if is_board else 'fishbone'),curr
  q('#utility-close').click()
  expect(host).to_be_hidden()
  assert p.evaluate("markdown")==fixture and not errs,errs
  print('PASS later '+scene_save_bundle+' edits remain unsaved while source file write completes; retry persists only the new revision',flush=True)
  browser.close();sys.exit(0)
 if tab_scroll_test or panel_scroll_test:
  preview=q('#preview')
  if not panel_authoring_test:q('[data-mode=preview]').click()
  else:expect(preview).to_have_attribute('data-studio-visual-ready','true')
  if panel_page_test:
   q('#studio-page-mode').click()
   expect(q('#studio-page-mode')).to_have_attribute('aria-pressed','true')
   preview.locator('.studio-document-sheet').first.wait_for()

  if panel_stacked_anchor_test:
   ai=q('[data-studio-module=ai]')
   if ai.get_attribute('aria-expanded')=='true':
    ai.click()
    expect(q('#studio-insert-panel')).to_be_hidden()
   p.wait_for_timeout(450)
  heading=preview.get_by_role('heading',name='这里是阅读位置标记')
  expect(preview.locator('.qy-chart-canvas svg')).to_have_count(12)
  scroll=q('#preview-scroll')
  def offset():
   return heading.evaluate('e=>Math.round(e.getBoundingClientRect().top-document.querySelector("#preview-scroll").getBoundingClientRect().top)')
  heading.evaluate('e=>e.scrollIntoView({block:"center",behavior:"instant"})')
  if panel_page_test:p.wait_for_timeout(280)
  before=offset();top=scroll.evaluate('e=>e.scrollTop')
  if panel_scroll_test:
   charts=q('[data-studio-module=charts]');panel=q('#studio-insert-panel')
   h0=scroll.bounding_box()['height']
   for mode in ('floating','fixed'):
    if mode=='fixed':q('#studio-panel-presentation').click()
    expect(q('.app-shell')).to_have_attribute('data-studio-panel-mode',mode)
    charts.click();expect(panel).to_be_visible()
    p.wait_for_timeout(500 if panel_page_test else 280)
    opened=offset();open_width=preview.bounding_box()['width'];h1=scroll.bounding_box()['height']
    charts.click();expect(panel).to_be_hidden()
    p.wait_for_timeout(500 if panel_page_test else 280)
    closed=offset();closed_width=preview.bounding_box()['width'];h2=scroll.bounding_box()['height']
    print('SIDE_CARD_ANCHOR',mode,before,opened,closed,open_width,closed_width,flush=True)
    if panel_stacked_anchor_test:
     relative=(before/h0,opened/h1,closed/h2)
     assert abs(open_width-closed_width)<=2 and 0<opened<h1 and h1<h0 and max(abs(relative[0]-n) for n in relative[1:])<=.10,relative
     print('PASS stacked card reduces viewport but retains relative reading position',mode,relative,flush=True)
    else:
     assert open_width<closed_width and max(abs(before-opened),abs(before-closed))<=16,(before,opened,closed)
   if panel_page_test:expect(q('#studio-page-mode')).to_have_attribute('aria-pressed','true')
   assert not errs and p.evaluate('fixtureWrites.length')==0,errs
   print('PASS side card toggles keep the same heading in floating and fixed modes',flush=True)
   browser.close();sys.exit(0)

  p.wait_for_timeout(120)
  q('#open-button').click()
  b=p.get_by_role('tab',name='乙文验收.md',exact=True)
  expect(b).to_have_attribute('aria-selected','true')
  a=p.get_by_role('tab',name='工作区交付周报.md',exact=True)
  a.click();expect(a).to_have_attribute('aria-selected','true')
  expect(preview.locator('.qy-chart-canvas svg')).to_have_count(12)
  p.wait_for_timeout(380)
  after=offset()
  print('SCROLL_ANCHOR',before,after,top,scroll.evaluate('e=>e.scrollTop'),flush=True)
  assert abs(before-after)<=16,(before,after)
  b.click();expect(b).to_have_attribute('aria-selected','true')
  p.set_viewport_size({'width':w+120,'height':p.viewport_size['height']})
  a.click();expect(a).to_have_attribute('aria-selected','true')
  expect(preview.locator('.qy-chart-canvas svg')).to_have_count(12)
  p.wait_for_function('''(offset)=>{
    const h=[...document.querySelectorAll('#preview h2')].find(e=>e.textContent.includes('这里是阅读位置标记'));
    return !!h&&Math.abs(h.getBoundingClientRect().top-document.querySelector('#preview-scroll').getBoundingClientRect().top-offset)<=16;
  }''',arg=before)
  print('SCROLL_ANCHOR_WIDER',before,offset(),flush=True)
  assert not errs and p.evaluate('fixtureWrites.length')==0,errs
  print('PASS chart-heavy first tab returns to original visible heading after switching documents',flush=True)
  browser.close();sys.exit(0)
 if panel_cancel_test:
  original=p.evaluate('markdown')
  q('#preview p').filter(has_text='交付进展原稿').click(position={'x':22,'y':7})
  p.keyboard.press('Escape')
  prompt=q('[data-ai-prompt]')
  ai=q('[data-studio-module=ai]')
  templates=q('[data-studio-module=templates]')
  def start(label,number):
   prompt.fill('操作正文：'+label);q('[data-ai-send]').click()
   p.wait_for_function(f"()=>calls.length==={number}&&typeof fixtureRelease.A==='function'")
   expect(q('[data-ai-stop]')).to_be_visible()
  def leave(number):
   templates.click()
   expect(templates).to_have_attribute('aria-expanded','true')
   p.wait_for_function(f"()=>cancellations.includes(calls[{number-1}].requestId)")
   p.evaluate('fixtureRelease.A();delete fixtureRelease.A')
   ai.click()
   expect(ai).to_have_attribute('aria-expanded','true')
   expect(q('.studio-ai-turn').last.locator('.studio-ai-result')).to_contain_text('侧卡已关闭')
   expect(q('#preview')).not_to_contain_text('迟到结果绝不能写入甲文')
  first='双标签验收：甲文侧卡关闭前的指令'
  start(first,1);leave(1)
  expect(prompt).to_have_value('操作正文：'+first)
  p.screenshot(path=str(out/'AI切换侧卡_恢复原指令.png'),animations='disabled')
  start('双标签验收：甲文下一轮指令',2)
  prompt.fill('我已经输入了下一条草稿')
  leave(2)
  expect(prompt).to_have_value('我已经输入了下一条草稿')
  assert p.evaluate('fixtureWrites.length')==0 and p.evaluate('markdown')==original and not errs,errs
  print('PASS leaving AI for templates identifies cancellation, retains unsent input, and drops the late response without a write',flush=True)
  browser.close();sys.exit(0)
 if asset_budget_test:
  used=q('#preview img[alt="正文图"]')
  p.wait_for_function("()=>document.querySelector('#preview img[alt=正文图]')?.naturalWidth>0")
  q('[data-studio-module="assets"]').click()
  q('#studio-insert-panel').get_by_role('button',name='图片',exact=True).click()
  q('#studio-insert-panel [data-asset-tab=document]').click()
  q('#studio-insert-panel').get_by_role('button',name='管理当前文档图片',exact=True).click()
  expect(q('#document-image-usage')).to_contain_text('3 张内嵌图片')
  expect(q('#document-image-usage')).to_contain_text('16.00 MiB')
  expect(q('#document-image-unused')).to_contain_text('未在正文找到标识：1 张')
  clean=q('#utility-modal').get_by_role('button',name='清理未引用图片')
  confirmations=[]
  def cancel(dialog):
   confirmations.append(dialog.message)
   dialog.dismiss()
  p.once('dialog',cancel)
  clean.click()
  assert '1 张' in confirmations[0] and '张正文中未找到标识' in confirmations[0]
  expect(q('#document-image-usage')).to_contain_text('3 张内嵌图片')
  assert p.evaluate('markdown')==fixture and p.evaluate('fixtureWrites.length')==0
  p.once('dialog',lambda d:d.accept())
  clean.click()
  expect(q('#document-image-usage')).to_contain_text('2 张内嵌图片')
  expect(q('#document-image-unused')).to_have_text('没有可清理的图片。')
  expect(clean).to_be_disabled()
  assert p.evaluate('fixtureWrites.length')==0
  q('#utility-close').click()
  expect(q('.studio-asset-document-count')).to_have_text('2')
  q('#save-button').click()
  expect(q('#saved-state')).to_contain_text('已保存')
  saved=p.evaluate('markdown')
  assert saved.split('<!-- qingyue:assets:v1 -->')[0].strip()==body.strip()
  assert ids[0] in saved and ids[1] in saved and ids[2] not in saved
  assert p.evaluate('fixtureWrites.length')==1 and used.count()==1 and not errs,errs
  def image_count(value):
   panel=q('[data-studio-module="assets"]')
   if panel.get_attribute('aria-expanded')!='true':panel.click()
   document=q('#studio-insert-panel [data-asset-tab=document]')
   if not document.is_visible():q('#studio-insert-panel').get_by_role('button',name='图片',exact=True).click()
   if document.get_attribute('aria-pressed')!='true':document.click()
   expect(q('.studio-asset-document-count')).to_have_text(str(value))
  q('#open-button').click()
  second=p.get_by_role('tab',name='乙文验收.md',exact=True)
  expect(second).to_have_attribute('aria-selected','true')
  image_count(0)
  first=p.get_by_role('tab',name='工作区交付周报.md',exact=True)
  first.click();expect(first).to_have_attribute('aria-selected','true')
  image_count(2)
  assert p.evaluate('fixtureWrites.length')==1 and not errs,errs
  if os.environ.get('QY_ROUNDTRIP_OUTPUT'):Path(os.environ['QY_ROUNDTRIP_OUTPUT']).write_text(saved,encoding='utf-8')
  print('PASS conservative cleanup budget, cancel zero writes, only unused removed on save, and sidebar count stays current across tabs',flush=True)
  browser.close();sys.exit(0)
 if chart_keyboard_test:
  graphic=q('#preview .qy-rich-block[data-qy-line="3"]')
  graphic.hover()
  source_button=graphic.get_by_role('button',name='编辑第 3 行富组件',exact=True)
  source_button.click()
  preview=q('.studio-example-preview')
  title=preview.get_by_role('button',name='编辑图形 · 图内原标签',exact=True)
  secondary=preview.get_by_role('button',name='编辑图形 · 测试',exact=True).first
  expect(title).to_be_visible();expect(secondary).to_be_visible()
  title.focus();title.press('Enter')
  inline=q('input[aria-label="在图上编辑文字"]:visible')
  expect(inline).to_have_value('图内原标签')
  inline.fill('第一版未应用')
  secondary.focus();secondary.press('Enter')
  expect(inline).to_have_value('第一版未应用')
  expect(q('.studio-visual-chart-error')).to_contain_text('请先应用或取消')
  inline.press('Escape')
  expect(inline).to_be_hidden()
  expect(title).to_be_focused()
  expect(q('#utility-modal')).to_be_visible()
  expect(preview.locator('svg text').filter(has_text='图内原标签')).to_be_visible()
  title.focus();title.press('Enter')
  inline.fill('第二版已应用到预览')
  inline.press('Enter')
  expect(preview.locator('svg text').filter(has_text='第二版已应用到预览')).to_be_visible()
  p.once('dialog',lambda d:d.dismiss())
  q('#utility-close').click()
  expect(q('#utility-modal')).to_be_visible()
  p.once('dialog',lambda d:d.accept())
  q('#utility-close').click()
  expect(q('#utility-modal')).to_be_hidden()
  if chart_close_focus_test:expect(source_button).to_be_focused()
  expect(graphic.locator('svg text').filter(has_text='图内原标签')).to_be_visible()
  assert p.evaluate('markdown')==fixture and p.evaluate('fixtureWrites.length')==0 and not errs,errs
  print('PASS keyboard target switch keeps unapplied edit, Escape affects only field and modal discard keeps source unchanged',flush=True)
  browser.close();sys.exit(0)
 if marked_chart_test:
  graphic=q('#preview .qy-rich-block[data-qy-line="3"]')
  graphic.locator('svg text').filter(has_text='图内原标签').click()
  p.keyboard.press('Control+Shift+b')
  expect(q('#bookmark-count')).to_have_text('1')
  q('#preview p').filter(has_text='图后保留批注。').click(position={'x':24,'y':8})
  p.keyboard.press('Escape')
  q('#annotation-button').click()
  q('.annotation-composer textarea').fill('不跟着图表源码漂移')
  q('.annotation-composer button').click()
  q('#utility-close').click()
  def marks(line):
   q('#bookmark-button').click()
   expect(q('#utility-modal .marker-row strong')).to_have_text('第 3 行')
   q('#utility-close').click()
   q('#annotation-button').click()
   entry=q('#utility-modal .marker-row')
   expect(entry.locator('strong')).to_contain_text('第 '+str(line)+' 行')
   expect(entry).to_contain_text('图后保留批注。')
   q('#utility-close').click()
  def save():
   q('#save-button').click()
   expect(q('#saved-state')).to_contain_text('已保存')
   return p.evaluate('markdown')
  prior=fixture.splitlines().index('图后保留批注。')+1
  marks(prior)
  graphic.hover()
  graphic.get_by_role('button',name='编辑第 3 行富组件',exact=True).click()
  preview=q('.studio-example-preview')
  preview.locator('svg text').filter(has_text='图内原标签').dblclick()
  inline=q('input[aria-label="在图上编辑文字"]:visible')
  expect(inline).to_have_value('图内原标签')
  inline.fill('图内修改后的标签')
  inline.press('Enter')
  preview.locator('svg text').filter(has_text='图内修改后的标签').wait_for()
  # Object editing formats the compact JSON, moving the following source line.
  button=q('[data-example-insert]')
  expect(button).to_be_enabled()
  button.click()
  expect(q('#utility-modal')).to_be_hidden()
  changed=save()
  after=changed.splitlines().index('图后保留批注。')+1
  assert after!=prior and '图内修改后的标签' in changed and '图内原标签' not in changed,changed
  marks(after)
  q('#studio-visual-undo').click()
  expect(graphic.locator('svg text').filter(has_text='图内原标签')).to_be_visible()
  marks(prior)
  q('#studio-visual-redo').click()
  expect(graphic.locator('svg text').filter(has_text='图内修改后的标签')).to_be_visible()
  marks(after)
  p.wait_for_function("(n)=>window.studioSession?.tabs?.some(t=>t.bookmarks?.[0]===3&&t.annotations?.[0]?.line===n)",arg=after)
  assert changed==save() and not errs,errs
  print('PASS in-place visual chart edit preserves block bookmark and following annotation across changed fence size, save, undo and redo',flush=True)
  browser.close();sys.exit(0)
 if manual_workflow_test:
  def para(text):return q('#preview p').filter(has_text=text)
  def open_panel(key):
   button=q('[data-studio-module="'+key+'"]')
   if button.get_attribute('aria-expanded')!='true':button.click()
  def close_panel(key):
   button=q('[data-studio-module="'+key+'"]')
   if button.get_attribute('aria-expanded')=='true':button.click()
  def drag(source,destination,x=14,y=3,watch=True,screenshot=None):
   source.scroll_into_view_if_needed()
   destination.scroll_into_view_if_needed()
   a=source.bounding_box();b=destination.bounding_box()
   assert a and b,(a,b)
   sx,sy=a['x']+min(16,a['width']/2),a['y']+min(9,a['height']/2)
   tx,ty=b['x']+min(x,b['width']/2),b['y']+min(y,b['height']/2)
   p.mouse.move(sx,sy)
   p.mouse.down()
   p.mouse.move(sx-12,sy,steps=5)
   p.mouse.move(tx,ty,steps=12)
   p.mouse.move(tx+1,ty,steps=2)
   if watch:
    expect(q('#studio-chart-drop-marker')).to_be_visible()
    expect(q('#studio-writing-target')).to_have_attribute('data-drag-target','true')
    expect(q('#studio-writing-target')).to_contain_text('定位段落。' if '定位段落。' in destination.inner_text() else '末尾保持。')
   if screenshot:p.screenshot(path=str(out/screenshot),animations='disabled')
   p.mouse.up()
  def save():
   q('#save-button').click()
   expect(q('#saved-state')).to_contain_text('已保存')
   return p.evaluate('markdown')
  def block_menu(target,name):
   target.click(button='right',position={'x':20,'y':7})
   q('.studio-block-menu').get_by_role('button',name=name,exact=True).click()
  if report_workflow_test:
   import re
   open_panel('templates')
   template=q('[data-sidebar-template=data-analysis]')
   expect(template).to_be_visible()
   drag(template.locator('strong'),para('定位段落。'))
   expect(q('#preview h1').filter(has_text='数据分析报告')).to_have_count(1)
   expect(q('#preview table')).to_have_count(2)
   close_panel('templates')
   table=q('#preview table').first
   edits={(0,0):'完成量',(0,1):'26',(1,0):'处理中',(1,1):'11'}
   for (r,c),content in edits.items():
    cell=table.locator('tbody tr').nth(r).locator('td').nth(c)
    cell.click(position={'x':12,'y':8})
    q('#preview .studio-visual-field').fill(content)
    q('#studio-inline-actions').get_by_role('button',name='完成',exact=True).click()
    expect(table.locator('tbody tr').nth(r).locator('td').nth(c)).to_contain_text(content)
   edited=save()
   assert re.search(r'(?m)^\| 完成量 \| 26 \|',edited) and re.search(r'(?m)^\| 处理中 \| 11 \|',edited)
   table.locator('tbody td').first.click(button='right',position={'x':14,'y':8})
   q('.studio-block-menu').get_by_role('button',name='用此表建图',exact=True).click()
   expect(q('#studio-import-status')).to_contain_text('图表与原表独立')
   data=json.loads(q('#studio-data').input_value())
   assert [(row[0],str(row[1])) for row in data[1:]]==[('完成量','26'),('处理中','11')],data
   q('#studio-chart-type').select_option('bar')
   q('#studio-category').select_option('0')
   q('#studio-value').select_option('1')
   q('#studio-title').fill('团队交付盘点')
   expect(q('#studio-insert-button')).to_be_enabled(timeout=16000)
   q('#studio-insert-button').click()
   expect(q('#preview .qy-rich-block')).to_have_count(1)
   expect(q('#preview')).to_contain_text('团队交付盘点')
   initial=save()
   match=re.search(r'(?ms)^(~{3,}|'+chr(96)+r'{3,})echarts\n(.*?)\n^\1$',initial)
   spec=json.loads(match.group(2))
   assert spec['xAxis']['data']==['完成量','处理中'] and spec['series'][0]['data']==[26,11]
   assert initial[:match.start()].rstrip()==edited.split('## 四、原因分析',1)[0].rstrip()
   assert initial[match.end():].lstrip()==('## 四、原因分析'+edited.split('## 四、原因分析',1)[1]).lstrip()
   q('#preview .studio-edit-rich').click()
   figure=q('.studio-example-preview')
   title=figure.get_by_text('团队交付盘点',exact=True)
   expect(title).to_be_visible()
   title.dblclick()
   chart_label=figure.get_by_role('textbox',name='在图上编辑文字')
   chart_label.fill('团队交付复核')
   chart_label.press('Enter')
   expect(figure.get_by_text('团队交付复核',exact=True)).to_be_visible()
   q('[data-example-insert]').click()
   expect(q('#preview')).to_contain_text('团队交付复核')
   finished=save()
   amended=re.search(r'(?ms)^(~{3,}|'+chr(96)+r'{3,})echarts\n(.*?)\n^\1$',finished)
   changed=json.loads(amended.group(2))
   assert finished[:amended.start()]==initial[:match.start()] and finished[amended.end():]==initial[match.end():]
   expected=json.loads(json.dumps(spec))
   expected['title']['text']='团队交付复核'
   assert changed==expected, {'unexpected':{k:v for k,v in changed.items() if expected.get(k)!=v},'missing':sorted(set(expected)-set(changed))}
   q('#studio-page-mode').click()
   expect(q('#preview .studio-document-sheet').first).to_be_visible()
   expect(q('#preview .qy-rich-block')).to_have_count(1)
   chart=q('#preview .qy-rich-block').first
   chart.scroll_into_view_if_needed()
   p.screenshot(path=str(out/'模板表格到可编辑图表.png'),animations='disabled')
   p.reload()
   expect(q('.app-shell')).to_have_attribute('data-ready','true')
   expect(q('#preview')).to_contain_text('团队交付复核')
   expect(q('#preview table').first).to_contain_text('完成量')
   assert p.evaluate('markdown')==finished and p.evaluate('calls.length')==0 and not errs,errs
   print('PASS draggable reporting template -> inline edit real data -> create native chart, independent graphic editing, pagination, save and reload',flush=True)
   browser.close();sys.exit(0)
  if native_manual_test:
   import re,base64,subprocess
   scene=q('#preview [data-scene-kind=whiteboard]')
   def state(doc):
    entries=[(key,json.loads(base64.urlsafe_b64decode(v+'='*(-len(v)%4)))) for key,v in re.findall(r'(?m)^\[(qy-studio-scene-[a-f0-9]{32})\]: #qy-studio-scene-v1-([A-Za-z0-9_-]+)$',doc)]
    return dict(entries)
   def document_scenes():
    return [s for s in q('#preview img[alt="白板快照"]').evaluate_all("els=>els.map(e=>e.getAttribute('src'))")]
   def saved():
    doc=save()
    assert all(doc.count(t)==1 for t in ['前文保持。','定位段落。','末尾保持。']),doc[:350]
    return doc,state(doc)
   def select_scene(i):return scene.nth(i).locator('..')
   open_panel('assets')
   drag(q('[data-studio-board-asset=flow-3]'),para('定位段落。'),screenshot='侧栏白板_拖至选中段落.png')
   expect(q('#whiteboard-host')).to_have_attribute('data-scene-ready','true',timeout=25000)
   q('#studio-whiteboard-insert').click()
   expect(scene).to_have_count(1,timeout=25000)
   close_panel('assets')
   initial,one=saved()
   assert len(one)==1 and initial.index('前文保持。')<initial.index('![白板快照]')<initial.index('定位段落。')
   basekey=next(iter(one))
   print('PASS sidebar whiteboard drag to a real document anchor and first save',flush=True)
   if whiteboard_race_test:
    before_images=document_scenes()
    writes=p.evaluate('fixtureWrites.length')
    scene.first.click()
    host=q('#whiteboard-host')
    expect(host).to_have_attribute('data-scene-ready','true',timeout=25000)
    color=q('#studio-whiteboard-background')
    insert=q('#studio-whiteboard-insert')
    p.evaluate("""()=>{
     const actual=HTMLCanvasElement.prototype.toBlob;
     HTMLCanvasElement.prototype.toBlob=function(cb,...args){
      HTMLCanvasElement.prototype.toBlob=actual;
      window.releaseWhiteboardExport=()=>actual.call(this,cb,...args);
     };
    }""")
    insert.click()
    p.wait_for_function("() => typeof window.releaseWhiteboardExport==='function'")
    color.evaluate("(e)=>{e.value='#e6f3e9';e.dispatchEvent(new Event('input',{bubbles:true}));}")
    p.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
    expect(color).to_have_value('#e6f3e9')
    p.evaluate('window.releaseWhiteboardExport()')
    expect(host).to_be_visible()
    expect(host).to_have_attribute('data-scene-error',re.compile('白板在生成快照时又有改动'))
    expect(insert).to_be_enabled()
    assert p.evaluate('markdown')==initial and p.evaluate('fixtureWrites.length')==writes
    assert document_scenes()==before_images
    expect(q('#saved-state')).to_contain_text('已保存')
    insert.click()
    expect(host).to_be_hidden(timeout=25000)
    _,updated=saved()
    assert len(updated)==1 and updated[basekey]['source']['appState']['viewBackgroundColor']=='#e6f3e9'
    assert updated[basekey]['snapshot']!=one[basekey]['snapshot']
    assert not p.evaluate('calls.length') and not errs,errs
    print('PASS newer whiteboard edits survive a delayed snapshot; retry updates source and snapshot together',flush=True)
    browser.close();sys.exit(0)
   block_menu(select_scene(0),'复制此块')
   expect(scene).to_have_count(2,timeout=25000)
   _,both=saved()
   assert len(both)==2 and both[basekey]==one[basekey] and next(v for k,v in both.items() if k!=basekey)==one[basekey]
   key=next(k for k in both if k!=basekey)
   scene.nth(1).click()
   expect(q('#whiteboard-host')).to_have_attribute('data-scene-ready','true',timeout=25000)
   q('#studio-whiteboard-background').evaluate("(e)=>{e.value='#e6f3e9';e.dispatchEvent(new Event('input',{bubbles:true}));}")
   q('#studio-whiteboard-insert').click()
   expect(q('#whiteboard-host')).to_be_hidden(timeout=25000)
   expect(scene).to_have_count(2,timeout=25000)
   edited,records=saved()
   assert records[basekey]==one[basekey] and records[key]['source']['appState']['viewBackgroundColor']=='#e6f3e9',(records[basekey]==one[basekey],records[key]['source']['appState']['viewBackgroundColor'])
   assert records[key]['snapshot']!=records[basekey]['snapshot']
   print('PASS duplicate has separate source identity; changing its canvas leaves the original untouched',flush=True)
   block_menu(select_scene(1),'删除块')
   expect(scene).to_have_count(1)
   removed,remaining=saved()
   assert list(remaining)==[basekey],list(remaining)
   q('#studio-visual-undo').click()
   expect(scene).to_have_count(2)
   assert saved()[0]==edited
   q('#studio-visual-redo').click()
   expect(scene).to_have_count(1)
   assert saved()[0]==removed
   q('#studio-visual-undo').click()
   expect(scene).to_have_count(2)
   assert saved()[0]==edited
   q('#studio-page-mode').click()
   expect(q('#preview .studio-document-sheet').first).to_be_visible()
   expect(scene).to_have_count(2)
   page_images=document_scenes()
   assert len(page_images)==2 and page_images[0]!=page_images[1]
   p.screenshot(path=str(out/'两张独立白板_页面排版.png'),animations='disabled')
   q('#studio-flow-mode').click()
   expect(q('#preview .studio-document-sheet')).to_have_count(0)
   expect(scene).to_have_count(2)
   assert document_scenes()==page_images
   assert saved()[0]==edited
   p.reload()
   expect(q('.app-shell')).to_have_attribute('data-ready','true')
   if q('#studio-visual-button').get_attribute('aria-pressed')!='true':q('#studio-visual-button').click()
   expect(scene).to_have_count(2,timeout=25000)
   assert document_scenes()==page_images
   scene.nth(1).click()
   expect(q('#whiteboard-host')).to_have_attribute('data-scene-ready','true',timeout=25000)
   expect(q('#studio-whiteboard-background')).to_have_value('#e6f3e9')
   q('#studio-whiteboard-insert').click()
   expect(q('#whiteboard-host')).to_be_hidden(timeout=16000)
   print('PASS delete/undo/redo, flowing/page views and reload restore both whiteboard originals',flush=True)
   count=p.evaluate('exportTests.length')
   q('#export-button').click()
   q('.export-choice').filter(has_text='PDF').click()
   p.wait_for_function("(n)=>exportTests.length===n+1",arg=count,timeout=20000)
   payload=p.evaluate('exportTests.at(-1)')
   assert payload['kind']=='pdf'
   assert all(payload['html'].count(t)==1 for t in ['前文保持。','定位段落。','末尾保持。'])
   assert '#qy-studio-scene-v1-' not in payload['html'] and '编辑源白板' not in payload['html']
   printed=browser.new_page()
   printed.route('**/*',lambda route:route.abort())
   printed.set_content(payload['html'],wait_until='load')
   imgs=printed.locator('img[alt="白板快照"]')
   expect(imgs).to_have_count(2)
   assert imgs.evaluate_all('els=>els.every(e=>e.complete&&e.naturalWidth>0)')
   f=out/'两份白板_实际导出.pdf'
   printed.pdf(path=str(f),prefer_css_page_size=True,print_background=True,format='A4')
   printed.close()
   document=subprocess.check_output(['pdftotext','-layout',str(f),'-'],text=True)
   assert all(document.count(t)==1 for t in ['前文保持。','定位段落。','末尾保持。']),document
   assert not p.evaluate('calls.length') and not errs,errs
   print('PASS real PDF generation retains both decoded scene snapshots and text, no editor controls or raw source',flush=True)
   browser.close();sys.exit(0)
  marks='--marked-workflow' in sys.argv
  def mark_context(expected):
   q('#bookmark-button').click()
   row=q('#utility-modal .marker-row')
   expect(row).to_have_count(1)
   expect(row).to_contain_text('定位段落。')
   expect(row.locator('strong')).to_have_text('第 '+str(expected[0])+' 行')
   q('#utility-close').click()
   q('#annotation-button').click()
   expect(row).to_have_count(1)
   expect(row).to_contain_text('末尾保持。')
   expect(row).to_contain_text('此批注始终跟着末尾原段')
   expect(row.locator('strong')).to_contain_text('第 '+str(expected[1])+' 行')
   q('#utility-close').click()
  def mark_lines(markdown):
   lines=markdown.splitlines()
   return (lines.index('定位段落。')+1,lines.index('末尾保持。')+1)
  if marks:
   para('定位段落。').click(position={'x':28,'y':8})
   p.keyboard.press('Escape')
   p.keyboard.press('Control+Shift+b')
   expect(q('#bookmark-count')).to_have_text('1')
   para('末尾保持。').click(position={'x':28,'y':8})
   p.keyboard.press('Escape')
   q('#annotation-button').click()
   q('.annotation-composer textarea').fill('此批注始终跟着末尾原段')
   q('.annotation-composer button').click()
   q('#utility-close').click()
   mark_context(mark_lines(fixture))
  open_panel('assets')
  p.get_by_role('button',name='文档块',exact=True).click()
  drag(q('[data-studio-snippet=summary]'),para('定位段落。'))
  expect(q('#preview h2').filter(has_text='执行摘要')).to_have_count(1)
  expect(q('#studio-chart-drop-marker')).to_have_count(0)
  expect(q('#studio-writing-target[data-drag-target]')).to_have_count(0)
  close_panel('assets')
  if marks:
   stage=save()
   mark_context(mark_lines(stage))
  open_panel('templates')
  template=q('[data-sidebar-template=weekly-report]')
  expect(template).to_have_count(1)
  drag(template.locator('strong'),para('定位段落。'),screenshot='模板拖放_正文定位.png')
  expect(q('#preview h1').filter(has_text='项目周报')).to_have_count(1)
  expect(q('#preview table')).to_have_count(3)
  close_panel('templates')
  first=save()
  assert first.index('前文保持。')<first.index('## 执行摘要')<first.index('# 项目周报')<first.index('定位段落。')<first.index('末尾保持。')
  if marks:
   mark_context(mark_lines(first))
   p.keyboard.press('Control+z')
   expect(q('#preview h1').filter(has_text='项目周报')).to_have_count(0)
   mark_context(mark_lines(stage))
   p.keyboard.press('Control+Shift+z')
   expect(q('#preview h1').filter(has_text='项目周报')).to_have_count(1)
   mark_context(mark_lines(first))
   open_panel('assets')
   p.get_by_role('button',name='图片',exact=True).click()
   asset=q('#studio-asset-grid [data-asset-choice]').first
   expect(asset).to_be_visible()
   drag(asset,para('定位段落。'))
   expect(q('#preview img')).to_have_count(1,timeout=16000)
   close_panel('assets')
   with_image=save()
   assert ']: data:image/' in with_image
   mark_context(mark_lines(with_image))
   open_panel('assets')
   drag(q('[data-studio-board-asset=flow-3]'),para('定位段落。'))
   q('#whiteboard-host canvas').first.wait_for(state='visible',timeout=25000)
   q('#studio-whiteboard-insert').click()
   expect(q('#preview .studio-scene-edit[data-scene-kind=whiteboard]')).to_have_count(1,timeout=25000)
   with_board=save()
   assert '#qy-studio-scene-v1-' in with_board
   mark_context(mark_lines(with_board))
   open_panel('charts')
   q('#studio-insert-panel').get_by_role('button',name='全部图表',exact=True).click()
   drag(q('[data-studio-example=echarts-2]'),para('定位段落。'))
   expect(q('[data-example-insert]')).to_be_enabled(timeout=15000)
   q('[data-example-insert]').click()
   expect(q('#preview .qy-rich-block')).to_have_count(1)
   close_panel('charts')
   # Real same-document persistence uses the desktop session state, separate from Markdown.
   final=save()
   mark_context(mark_lines(final))
   p.wait_for_function("(lines)=>window.studioSession?.tabs?.some(t=>t.bookmarks?.[0]===lines[0]&&t.annotations?.[0]?.line===lines[1])",arg=list(mark_lines(final)))
   print('PASS original bookmark and annotation across physical template, document block, image, editable whiteboard and chart inserts, undo, redo and session save',flush=True)
   browser.close();sys.exit(0)
  block_menu(q('#preview h2').filter(has_text='执行摘要'),'复制此块')
  expect(q('#preview h2').filter(has_text='执行摘要')).to_have_count(2)
  block_menu(q('#preview h2').filter(has_text='执行摘要').last,'删除块')
  expect(q('#preview h2').filter(has_text='执行摘要')).to_have_count(1)
  p.keyboard.press('Control+z')
  expect(q('#preview h2').filter(has_text='执行摘要')).to_have_count(2)
  heading=q('#preview h2').filter(has_text='执行摘要').last
  heading.hover()
  handle=q('.studio-block-tools').get_by_role('button',name='拖动移动或删除块')
  start=handle.bounding_box();assert start
  p.mouse.move(start['x']+start['width']/2,start['y']+start['height']/2)
  p.mouse.down()
  p.mouse.move(start['x']+start['width']/2+12,start['y']+start['height']/2,steps=5)
  bin=q('.studio-block-bin')
  expect(bin).to_be_visible()
  hole=bin.bounding_box()
  p.mouse.move(hole['x']+hole['width']/2,hole['y']+hole['height']/2,steps=16)
  p.mouse.move(hole['x']+hole['width']/2+1,hole['y']+hole['height']/2,steps=2)
  expect(q('.studio-block-bin.active')).to_be_visible()
  p.screenshot(path=str(out/'文档块拖放_回收站.png'),animations='disabled')
  p.mouse.up()
  expect(q('#preview h2').filter(has_text='执行摘要')).to_have_count(1)
  expect(bin).to_have_count(1)
  expect(bin).to_be_hidden()
  cell=q('#preview table').first.get_by_role('cell',name='[可验证结果]')
  cell.click()
  p.get_by_role('textbox',name='可视化单元格',exact=True).fill('插入后依然可编辑')
  p.get_by_role('button',name='完成',exact=True).click()
  expect(q('#preview table').first.get_by_role('cell',name='插入后依然可编辑')).to_be_visible()
  final=save()
  assert final.count('## 执行摘要')==1 and final.count('插入后依然可编辑')==1
  p.reload()
  expect(q('.app-shell')).to_have_attribute('data-ready','true')
  if q('#studio-visual-button').get_attribute('aria-pressed')!='true':q('#studio-visual-button').click()
  expect(q('#preview')).to_have_attribute('data-studio-visual-ready','true')
  expect(q('#preview table').first.get_by_role('cell',name='插入后依然可编辑')).to_have_count(1)
  expect(para('末尾保持。')).to_have_count(1)
  open_panel('assets')
  p.get_by_role('button',name='文档块',exact=True).click()
  drag(q('[data-studio-snippet=chart-bar]'),para('末尾保持。'))
  close_panel('assets')
  chart=q('#preview .qy-rich-block').filter(has_text='分类对比')
  expect(chart).to_have_count(1)
  chart.scroll_into_view_if_needed()
  chart.hover(position={'x':32,'y':12})
  resize=q('.studio-block-resize')
  expect(resize).to_be_visible()
  prior=chart.bounding_box()['width']
  at=resize.bounding_box()
  x,y=at['x']+at['width']/2,at['y']+at['height']/2
  p.mouse.move(x,y)
  p.mouse.down()
  p.mouse.move(x-75,y,steps=10)
  p.mouse.up()
  p.wait_for_function("old=>{const chart=document.querySelector('#preview .qy-rich-block');return !!chart&&chart.getBoundingClientRect().width<old-20;}",arg=prior)
  smaller=chart.bounding_box()['width']
  assert chart.evaluate("e=>e.scrollWidth<=e.clientWidth+2")
  saved=save()
  assert '分类对比' in saved and saved.count('插入后依然可编辑')==1
  p.set_viewport_size({'width':max(580,w-180),'height':860})
  p.wait_for_function("()=>{const e=document.querySelector('#preview .qy-rich-block');return e&&e.scrollWidth<=e.clientWidth+2&&e.clientWidth>=240;}")
  p.set_viewport_size({'width':w,'height':860})
  p.wait_for_function("old=>Math.abs(document.querySelector('#preview .qy-rich-block').getBoundingClientRect().width-old)<3",arg=smaller)
  p.reload()
  expect(q('.app-shell')).to_have_attribute('data-ready','true')
  if q('#studio-visual-button').get_attribute('aria-pressed')!='true':q('#studio-visual-button').click()
  p.wait_for_function("old=>Math.abs((document.querySelector('#preview .qy-rich-block')?.getBoundingClientRect().width||0)-old)<3",arg=smaller)
  assert p.evaluate('calls.length')==0 and not errs,errs
  print('PASS chart physical resize, no overflow in a narrower window, and saved size survives reopen',flush=True)
  print('PASS physical template and asset drops with visual insertion target, copy, context delete, undo, trash drop, direct editing and save/reopen',flush=True)
  browser.close();sys.exit(0)
 if export_pages_test:
  import re,subprocess,zipfile
  base=Path(__file__).resolve().parents[1]
  def ordinary(label):
   count=p.evaluate('exportTests.length')
   q('#export-button').click()
   q('.export-choice').filter(has_text=label).click()
   p.wait_for_function("(c)=>exportTests.length===c+1",arg=count,timeout=16000)
   return p.evaluate('exportTests.at(-1)')
  def pdf(payload,name,check_paper=False):
   f=(out/(name+'.pdf')).resolve()
   page=browser.new_page()
   page.set_content(payload['html'],wait_until='load')
   page.pdf(path=str(f),prefer_css_page_size=True,print_background=True,format='A4')
   page.close()
   texts=subprocess.check_output(['pdftotext','-layout',str(f),'-'],text=True).split('\f')
   assert sum(bool(t.strip()) for t in texts)==2,texts
   assert 'FIRST_PAGE_ALPHA' in texts[0] and 'SECOND_PAGE_BETA' not in texts[0]
   assert 'SECOND_PAGE_BETA' in texts[1] and 'FIRST_PAGE_ALPHA' not in texts[1]
   assert ''.join(texts).count('EXPORT_ROW_1')==1 and ''.join(texts).count('EXPORT_ROW_2')==1
   assert '分页符' not in ''.join(texts)
   if check_paper:
    from PIL import Image
    raster=out/(name+'-paper')
    subprocess.run(['pdftoppm','-f','2','-l','2','-r','36','-png','-singlefile',str(f),str(raster)],check=True)
    with Image.open(str(raster)+'.png') as im:
     rgb=im.convert('RGB')
     paper=[rgb.getpixel((int(rgb.width*x),int(rgb.height*.8))) for x in (.3,.5,.7)]
     assert paper==[(255,255,255)]*3,paper
  def word(payload,name):
   blocks=payload['blocks']; rows=[b for b in blocks if b['type']=='table']
   assert [b['type'] for b in blocks].count('page-break')==1 and len(rows)==1 and len(rows[0]['rows'])==3
   f=(out/(name+'.docx')).resolve()
   js="const {writeDocx}=require('./electron/office.cjs'); const args=JSON.parse(require('node:fs').readFileSync(0,'utf8'));writeDocx(process.argv[1],args.blocks,args.publication).catch(e=>{console.error(e);process.exitCode=1});"
   subprocess.run(['node','-e',js,str(f)],cwd=base,input=json.dumps(payload,ensure_ascii=False),text=True,check=True)
   with zipfile.ZipFile(f) as z:
    xml=z.read('word/document.xml').decode()
   assert re.search(r'FIRST_PAGE_ALPHA.*?<w:br w:type="page"\s*/>.*?SECOND_PAGE_BETA',xml,re.S)
   assert xml.count('EXPORT_ROW_1')==1 and xml.count('EXPORT_ROW_2')==1 and '<w:tblHeader' in xml and '分页符' not in xml
  def professional(kind):
   count=p.evaluate('exportTests.length')
   p.get_by_role('button',name='专业出版',exact=True).click()
   q('#studio-pub-cover').uncheck()
   q('#studio-pub-toc').uncheck()
   q('#studio-pub-preview').click()
   q('[data-pub-format="'+kind+'"]').click(timeout=18000)
   p.wait_for_function("(c)=>exportTests.length===c+1",arg=count,timeout=16000)
   payload=p.evaluate('exportTests.at(-1)')
   if q('#utility-modal').is_visible():p.keyboard.press('Escape')
   return payload
  flow=ordinary('PDF');assert flow['kind']=='pdf' and '<div class="qy-export-page-break"' in flow['html']
  pdf(flow,'流式视图_手动分页')
  word(ordinary('Word（DOCX）'),'流式视图_手动分页')
  q('#studio-page-mode').click()
  expect(q('#preview .studio-document-sheet')).to_have_count(2)
  page=ordinary('PDF');assert page['kind']=='pdf' and 'qy-print-pages' in page['html']
  pdf(page,'页面视图_手动分页',check_paper=True)
  word(ordinary('Word（DOCX）'),'页面视图_手动分页')
  q('#studio-flow-mode').click()
  pdf(professional('pdf'),'专业出版_手动分页')
  word(professional('docx'),'专业出版_手动分页')
  assert p.evaluate('markdown')==fixture and not errs,errs
  print('PASS real Chromium PDF/OOXML preserve explicit break, exact page order, and one editable table across flow, page and publication',flush=True)
  browser.close();sys.exit(0)
 if page_row_anchor_test:
  preview=q('#preview')
  q('#studio-page-mode').click()
  expect(q('#studio-page-mode')).to_have_attribute('aria-pressed','true')
  expect(preview.locator('.studio-table-repeated-header').first).to_be_visible()
  row=preview.locator('tbody tr').filter(has_text='ROW35-END')
  expect(row).to_have_count(1)
  def pos():
   return row.evaluate('e=>Math.round(e.getBoundingClientRect().top-document.querySelector("#preview-scroll").getBoundingClientRect().top)')
  def rows():
   return preview.locator('tbody tr').evaluate_all("rows=>rows.map(r=>r.textContent.match(/ROW[0-9]{2}-END/)?.[0]).filter(Boolean)")
  row.evaluate('e=>e.scrollIntoView({block:"center",behavior:"instant"})')
  before=pos()
  q('[data-studio-module=charts]').click()
  p.wait_for_timeout(450)
  narrowed=pos()
  q('[data-studio-module=charts]').click()
  p.wait_for_timeout(450)
  reopened=pos()
  q('#studio-page-settings summary').click()
  q('#studio-page-orientation').select_option('landscape')
  q('#studio-page-settings summary').click()
  p.wait_for_timeout(450)
  landscape=pos()
  print('ROW_POSITION',before,narrowed,reopened,landscape,flush=True)
  assert max(abs(before-narrowed),abs(before-reopened),abs(before-landscape))<=30,(before,narrowed,reopened,landscape)
  assert rows()==[f'ROW{i:02d}-END' for i in range(1,57)],rows()
  assert p.evaluate('markdown')==fixture and p.evaluate('fixtureWrites.length')==0 and not errs,errs
  print('PASS long-table row visible after side-card resizing and paper orientation change; 56 rows intact and source unchanged',flush=True)
  browser.close();sys.exit(0)
 if paged_search_test:
  finder=q('#document-search-button')
  input=q('#document-find-input')
  count=q('#document-find-count')
  def highlight_text():
   return p.evaluate("()=>Array.from(CSS.highlights.get('qy-search-current')||[]).map(r=>r.toString())")
  finder.click()
  expect(finder).to_have_attribute('aria-expanded','true')
  input.fill('字段3')
  expect(count).to_have_text('1 / 1')
  q('#studio-page-mode').click()
  expect(q('#preview .studio-table-repeated-header').first).to_be_visible()
  p.wait_for_function("()=>Array.from(CSS.highlights.get('qy-search-current')||[]).some(r=>r.toString()==='字段3')")
  input.fill('字段4')
  p.wait_for_function("value=>Array.from(CSS.highlights.get('qy-search-current')||[]).some(r=>r.toString()===value)",arg='字段4')
  expect(count).to_have_text('1 / 1')
  assert highlight_text()==['字段4'],highlight_text()
  input.fill('ROW56-END')
  p.wait_for_function("value=>Array.from(CSS.highlights.get('qy-search-current')||[]).some(r=>r.toString()===value)",arg='ROW56-END')
  expect(count).to_have_text('1 / 1')
  assert highlight_text()==['ROW56-END'],highlight_text()
  initial_sheets=q('#preview .studio-document-sheet').count()
  q('#studio-page-settings summary').click()
  q('#studio-page-orientation').select_option('landscape')
  expect(q('#preview .studio-document-sheet')).not_to_have_count(initial_sheets)
  p.wait_for_function("()=>Array.from(CSS.highlights.get('qy-search-current')||[]).some(r=>r.toString()==='ROW56-END')")
  assert highlight_text()==['ROW56-END']
  if '--stable-page-reflow' in sys.argv:
   p.wait_for_timeout(750)
   measure=p.evaluate('''async()=>{const root=document.querySelector('#preview'),first=root.firstElementChild;let replacements=0;const watch=new MutationObserver(records=>replacements+=records.filter(r=>[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&n.classList.contains('studio-document-sheet'))).length);watch.observe(root,{childList:true});await new Promise(r=>setTimeout(r,650));watch.disconnect();return {replacements,retained:first===root.firstElementChild,rows:root.querySelectorAll('tbody tr').length,visibleRows:[...root.querySelectorAll('td')].map(e=>e.textContent.match(/ROW[0-9]{2}-END/)?.[0]).filter(Boolean)};}''')
   assert measure['retained'] and measure['replacements']==0 and measure['rows']==58,measure
   assert measure['visibleRows']==[f'ROW{n:02d}-END' for n in range(1,57)],measure
  q('#studio-page-settings summary').click()
  if long_table_export_test:
   import re,subprocess,zipfile
   q('#studio-page-settings summary').click()
   q('#studio-page-margin').select_option('25')
   q('#studio-page-settings summary').click()
   q('#export-button').click()
   q('.export-choice').filter(has_text='PDF').click()
   p.wait_for_function("()=>exportTests.length===1")
   payload=p.evaluate('exportTests[0]')
   assert payload['kind']=='pdf' and 'qy-print-pages' in payload['html']
   pdf=out/'横向长表_实测.pdf'
   check=browser.new_page();check.set_content(payload['html'],wait_until='load')
   check.pdf(path=str(pdf),prefer_css_page_size=True,print_background=True);check.close()
   text=subprocess.check_output(['pdftotext','-layout',str(pdf),'-'],text=True)
   assert [int(x) for x in re.findall(r'ROW\s*([0-9]{2})\s*-\s*END',text)]==list(range(1,57)),text[-1800:]
   q('#export-button').click()
   q('.export-choice').filter(has_text='Word（DOCX）').click()
   p.wait_for_function("()=>exportTests.length===2")
   word_payload=p.evaluate('exportTests[1]')
   assert word_payload['pageLayout']=={'paper':'A4','orientation':'landscape','marginMm':25},word_payload.keys()
   word=out/'横向长表_实测.docx'
   js="const {writeDocx}=require('./electron/office.cjs'); const data=JSON.parse(require('node:fs').readFileSync(0,'utf8'));writeDocx(process.argv[1],data.blocks,undefined,undefined,data.pageLayout).catch(e=>{console.error(e);process.exitCode=1});"
   subprocess.run(['node','-e',js,str(word)],cwd=Path(__file__).resolve().parents[1],input=json.dumps(word_payload,ensure_ascii=False),text=True,check=True)
   with zipfile.ZipFile(word) as arc:xml=arc.read('word/document.xml').decode()
   assert [int(x) for x in re.findall(r'ROW([0-9]{2})-END',xml)]==list(range(1,57))
   assert 'w:w="16838" w:h="11906" w:orient="landscape"' in xml and 'w:top="1417" w:right="1417" w:bottom="1417" w:left="1417"' in xml and '页面排版' not in xml
   assert payload['publication']['marginMm']==25 and payload['publication']['orientation']=='landscape'
   assert re.search(r'Page size:\s+841[.0-9]* x 594[.0-9]* pts',subprocess.check_output(['pdfinfo',str(pdf)],text=True))
   p.evaluate('window.fixtureDelayedPicker=true')
   q('#export-button').click()
   q('.export-choice').filter(has_text='Word（DOCX）').click()
   p.wait_for_function("()=>typeof window.releaseFixturePicker==='function'")
   q('#studio-page-settings summary').click()
   q('#studio-page-margin').select_option('30')
   q('#studio-page-settings summary').click()
   p.evaluate('window.fixtureDelayedPicker=false;window.releaseFixturePicker()')
   expect(q('#toast-region')).to_contain_text('页面排版已变化')
   assert p.evaluate('exportTests.length')==2
   print('PASS real PDF and Word inherit A4 landscape and 25mm; 56 rows exact; settings change during picker refuses output',flush=True)
  search_bounds=q('#document-find').bounding_box()
  toolbar_bounds=q('#studio-authoring-layout').bounding_box()
  assert search_bounds['y']>=toolbar_bounds['y']+toolbar_bounds['height'],(search_bounds,toolbar_bounds)
  if w==760:
   assert search_bounds['height']<60,search_bounds
   q('#toast-region').evaluate('e=>e.replaceChildren()')
   p.screenshot(path=str(out/'分页搜索_不遮挡排版工具.png'),animations='disabled')
  q('#studio-flow-mode').click()
  expect(q('#preview .studio-table-repeated-header')).to_have_count(0)
  p.wait_for_function("()=>Array.from(CSS.highlights.get('qy-search-current')||[]).some(r=>r.toString()==='ROW56-END')")
  assert highlight_text()==['ROW56-END']
  input.focus()
  p.keyboard.press('Escape')
  expect(finder).to_have_attribute('aria-expanded','false')
  assert highlight_text()==[]
  finder.click();expect(finder).to_have_attribute('aria-expanded','true')
  finder.click();expect(finder).to_have_attribute('aria-expanded','false')
  assert p.evaluate('markdown')==fixture and p.evaluate('fixtureWrites.length')==0 and not errs,errs
  print('PASS logical table header counts once; actual highlight survives flow/paged switches, continuation row searchable, toggle and Escape clear',flush=True)
  if '--stable-page-reflow' in sys.argv:print('PASS no sheet replacement after settling; all 56 rows present exactly once and in order',flush=True)
  browser.close();sys.exit(0)
 if table_adapt_test:
  tables=q('#preview table')
  expect(tables).to_have_count(2)
  def bounds():
   c=q('#preview').evaluate("e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {right:r.right-parseFloat(s.paddingRight),width:r.width}}" )
   for i in range(2):
    size=tables.nth(i).bounding_box()
    assert size['x']+size['width']<=c['right']+2,(i,size,c)
   assert tables.first.evaluate('e=>e.scrollWidth<=e.clientWidth+2')
  bounds()
  scroll=q('#preview-scroll')
  assert scroll.evaluate('e=>e.scrollWidth<=e.clientWidth+2')
  if w<=900:
   assert tables.nth(1).evaluate("e=>getComputedStyle(e).overflowX==='auto'&&e.scrollWidth>e.clientWidth")
   tables.nth(1).evaluate('e=>e.scrollLeft=e.scrollWidth')
   assert tables.nth(1).evaluate('e=>e.scrollLeft>50')
   lastcell=tables.nth(1).locator('tbody tr').first.locator('td').last
   expect(lastcell).to_contain_text('ROW01-END')
   tables.nth(1).evaluate('e=>e.scrollLeft=0')
   tables.first.scroll_into_view_if_needed()
   p.screenshot(path=str(out/'窄窗正文_宽表不遮挡.png'),animations='disabled')
  q('[data-studio-module=ai]').click()
  bounds()
  q('[data-studio-module=ai]').click()
  bounds()
  q('#studio-page-mode').click()
  expect(q('#preview .studio-document-sheet')).not_to_have_count(1,timeout=12000)
  p.wait_for_function("()=>document.querySelectorAll('#preview .studio-document-sheet table tbody tr').length===58")
  texts=q('#preview .studio-document-sheet table tbody tr td:last-child').evaluate_all("nodes=>nodes.map(n=>{const c=n.cloneNode(true);c.querySelectorAll('button').forEach(x=>x.remove());return c.textContent.trim()})")
  assert texts==['LONGENGLISHSTATUSWITHOUTSPACES','最右列完整可读',*[f'ROW{r:02d}-END' for r in range(1,57)]],texts
  q('#studio-flow-mode').click()
  expect(tables).to_have_count(2)
  assert p.evaluate('markdown')==fixture and not errs,errs
  print('PASS side panel open/closed, bounded 5-column text wraps, dense table scrolls within document, 56 paginated rows retain order and exact source',flush=True)
  browser.close();sys.exit(0)
 if mermaid_preflight_test:
  q('[data-ai-prompt]').fill('检查文档')
  q('[data-ai-send]').click()
  turn=q('.studio-ai-turn').last
  expect(turn.locator('.studio-ai-result')).to_contain_text('1 项需要修正，0 项建议检查')
  timeline=turn.locator('.studio-ai-timeline')
  if timeline.get_attribute('open') is None:timeline.locator('summary').click()
  expect(timeline).to_contain_text('Mermaid 图表语法无效')
  expect(timeline.get_by_role('button',name='定位 · 8 行',exact=True)).to_be_visible()
  expect(timeline.get_by_role('button',name='定位 · 3 行',exact=True)).to_have_count(0)
  p.get_by_role('button',name='专业出版',exact=True).click()
  q('#studio-pub-preview').click()
  expect(q('#studio-pub-check')).to_contain_text('第 8 行：Mermaid 图表语法无效')
  expect(q('#studio-pub-check .studio-pub-check-row.error')).to_have_count(1)
  expect(q('#studio-pub-override-label')).to_be_visible()
  expect(q('#studio-pub-status')).to_contain_text('建议定位修复')
  expect(q('[data-pub-format=pdf]')).to_be_disabled()
  assert p.evaluate('markdown')==fixture and p.evaluate('calls.length')==p.evaluate('fixtureWrites.length')==p.evaluate('exportTests.length')==0 and not errs,errs
  if w==1320:p.screenshot(path=str(out/'专业出版_Mermaid坏图拦截.png'),animations='disabled')
  print('PASS valid Mermaid remains clean, invalid diagram caught at source line 8 by both chat and publish; PDF gated before any writes',flush=True)
  browser.close();sys.exit(0)
 if local_check_test:
  if native_export_configured:
   gear.click();q('[data-ai-profile]').select_option('cloud-id');q('#settings-close').click()
  q('[data-ai-prompt]').fill('检查文档')
  expect(q('[data-ai-target]')).to_contain_text('不发送给模型')
  q('[data-ai-send]').click()
  turn=q('.studio-ai-turn').last
  expect(turn.locator('summary')).to_contain_text('已检查 · 有待核对')
  expect(turn.locator('.studio-ai-result')).to_contain_text('1 项需要修正，2 项建议检查')
  timeline=turn.locator('.studio-ai-timeline')
  if timeline.get_attribute('open') is None:timeline.locator('summary').click()
  expect(timeline).to_contain_text('标题层级跳跃')
  expect(timeline).to_contain_text('未找到文档内标题链接')
  expect(timeline).to_contain_text('echarts 配置错误')
  expect(timeline.get_by_role('button',name='定位 · 5 行',exact=True)).to_be_visible()
  expect(timeline.get_by_role('button',name='定位 · 7 行',exact=True)).to_be_visible()
  expect(timeline.get_by_role('button',name='定位 · 11 行',exact=True)).to_be_visible()
  timeline.get_by_role('button',name='定位 · 5 行',exact=True).click()
  expect(q('#preview [data-qy-line="5"]').first).to_be_visible()
  assert p.evaluate('markdown')==fixture and p.evaluate('calls.length')==p.evaluate('fixtureWrites.length')==p.evaluate('exportTests.length')==0 and not errs,errs
  if w==1320:
   turn.scroll_into_view_if_needed()
   p.screenshot(path=str(out/'聊天_本机排版检查.png'),animations='disabled')
  print('PASS local preflight finds and locates 3 real issues; no model calls, file writes, save picker or source edit',flush=True)
  browser.close();sys.exit(0)
 if chain_export_test:
  initial='交付进展原稿只包含这段内容，需要整理。'
  updated='AI 完成了正文的第一次改写。'
  def chain(text):
   q('#preview p').filter(has_text=initial).click(position={'x':24,'y':8})
   p.keyboard.press('Escape')
   q('[data-ai-prompt]').fill(text)
   expect(q('[data-ai-target]')).to_contain_text('修改后本机导出')
   q('[data-ai-send]').click()
   return q('.studio-ai-turn').last
  turn=chain('修改这段假操作，然后导出 PDF')
  expect(turn.locator('summary')).to_contain_text('未能完成')
  assert p.evaluate('exportTests.length')==0 and not p.evaluate('window.fixtureSaveName')
  assert q('#preview p').filter(has_text=initial).count()==1
  turn=chain('润色这段无差异回执验收，然后导出 PDF')
  expect(turn.locator('summary')).to_contain_text('未修改正文')
  assert p.evaluate('exportTests.length')==0 and not p.evaluate('window.fixtureSaveName')
  turn=chain('润色当前段落，然后导出 PDF')
  expect(turn.locator('summary')).to_contain_text('已编辑并导出')
  assert p.evaluate('calls[2].context.prompt')=='润色当前段落'
  assert p.evaluate('exportTests[0].kind')=='pdf' and updated in p.evaluate('exportTests[0].html')
  if w==1320:
   import subprocess
   proof=out/'改完正文再导出_验收.pdf'
   pdfpage=browser.new_page()
   pdfpage.set_content(p.evaluate('exportTests[0].html'),wait_until='load')
   pdfpage.pdf(path=str(proof),prefer_css_page_size=True,print_background=True,format='A4')
   pdfpage.close()
   written=subprocess.check_output(['pdftotext','-layout',str(proof),'-'],text=True)
   flat=''.join(written.split())
   assert ''.join(updated.split()) in flat and ''.join(initial.split()) not in flat and '工作区交付周报' in flat,written

   log=turn.locator('.studio-ai-timeline')
   if log.get_attribute('open') is None:log.locator('summary').click()
   turn.scroll_into_view_if_needed()
   p.screenshot(path=str(out/'改完正文再导出_实际界面.png'),animations='disabled')
  turn.get_by_role('button',name='撤销正文').click()
  expect(turn.locator('.studio-ai-undo-notice')).to_contain_text('已导出的文件不受影响')
  expect(q('#preview p').filter(has_text=initial)).to_be_visible()
  p.evaluate('window.fixtureCancelPicker=true')
  turn=chain('把当前段落改清楚，然后导出 Word')
  expect(turn.locator('summary')).to_contain_text('已编辑 · 导出取消')
  expect(q('#preview p').filter(has_text=updated)).to_be_visible()
  assert p.evaluate('exportTests.length')==1 and p.evaluate('fixtureWrites.length')==0
  turn.get_by_role('button',name='撤销本次').click()
  expect(q('#preview p').filter(has_text=initial)).to_be_visible()
  p.evaluate("window.fixtureCancelPicker=false;window.fixturePickOverride='/fixture/工作区交付周报.md'")
  turn=chain('改写当前段落，然后导出 Markdown')
  expect(turn.locator('summary')).to_contain_text('已编辑 · 导出失败')
  expect(turn.locator('.studio-ai-result')).to_contain_text('不能覆盖')
  expect(q('#preview p').filter(has_text=updated)).to_be_visible()
  assert p.evaluate('exportTests.length')==1 and p.evaluate('fixtureWrites.length')==0 and not errs,errs
  print('PASS edit success -> exact PDF includes revised paragraph; rejected edit -> no picker; cancel/failed export preserves edit; undo only affects source',flush=True)
  browser.close();sys.exit(0)
 if native_export_test:
  if native_export_configured:
   gear.click()
   q('[data-ai-profile]').select_option('cloud-id')
   q('#settings-close').click()
  else:
   expect(q('[data-ai-target]')).to_contain_text('请先在设置中选择模型')
   q('[data-ai-prompt]').fill('改完这段后再导出 PDF')
   expect(q('[data-ai-send]')).to_be_disabled()
  dialogs=[]
  page_dialog=lambda d:(dialogs.append(d.message),d.dismiss())
  p.on('dialog',page_dialog)
  def command(text):
   q('[data-ai-prompt]').fill(text)
   expect(q('[data-ai-target]')).to_contain_text('不发送给模型')
   q('[data-ai-send]').click()
   return q('.studio-ai-turn').last
  p.evaluate('window.fixtureCancelPicker=true')
  turn=command('导出 PDF')
  expect(turn.locator('summary')).to_contain_text('已取消导出')
  expect(turn.locator('.studio-ai-result')).to_contain_text('没有写入文件')
  assert p.evaluate('exportTests.length')==p.evaluate('calls.length')==0
  p.evaluate('window.fixtureCancelPicker=false')
  turn=command('请把当前文档导出成 PDF 文件。')
  expect(turn.locator('summary')).to_contain_text('已导出')
  expect(turn).to_contain_text('不调用模型')
  expect(turn.locator('.studio-ai-result')).to_contain_text('pdf')
  pdf=p.evaluate('exportTests[0]')
  assert pdf['kind']=='pdf' and 'qy-export-page-break' in pdf['html'] and '本机导出前页' in pdf['html'] and '本机导出后页' in pdf['html']
  turn=command('导出 Word')
  expect(turn.locator('summary')).to_contain_text('已导出')
  assert p.evaluate("exportTests[1].kind==='docx'&&exportTests[1].blocks.some(x=>x.type==='page-break')")
  p.evaluate("window.fixturePickOverride='/fixture/工作区交付周报.md'")
  turn=command('导出 Markdown')
  expect(turn.locator('summary')).to_contain_text('未能完成')
  expect(turn.locator('.studio-ai-result')).to_contain_text('不能覆盖')
  assert p.evaluate('fixtureWrites.length')==0 and p.evaluate('exportTests.length')==2
  p.evaluate("window.fixturePickOverride=null")
  turn=command('导出 Markdown')
  expect(turn.locator('summary')).to_contain_text('已导出')
  assert p.evaluate('exportTests[2].content')==fixture
  p.evaluate('window.fixtureDelayedPicker=true')
  turn=command('导出 HTML')
  p.wait_for_function("()=>typeof window.releaseFixturePicker==='function'")
  q('#preview p').filter(has_text='本机导出后页。').click(position={'x':26,'y':8})
  q('#preview .studio-visual-field').fill('选择文件名期间改动的内容。')
  q('#studio-inline-actions').get_by_text('完成',exact=True).click()
  p.evaluate('window.fixtureDelayedPicker=false;window.releaseFixturePicker()')
  expect(turn.locator('summary')).to_contain_text('未能完成')
  expect(turn.locator('.studio-ai-result')).to_contain_text('文档已变化')
  assert p.evaluate('exportTests.length')==3
  q('#studio-visual-undo').click()
  expect(q('#preview p').filter(has_text='本机导出后页。')).to_have_count(1)
  turn=command('导出 HTML')
  expect(turn.locator('summary')).to_contain_text('已导出')
  assert p.evaluate("exportTests[3].kind==='html'&&exportTests[3].html.includes('本机导出后页')")
  assert p.evaluate('calls.length')==0 and p.evaluate('markdown')==fixture and not dialogs and not errs,(dialogs,errs)
  if w==760:
   log=turn.locator('.studio-ai-timeline')
   if log.get_attribute('open') is None:log.locator('summary').click()
   p.screenshot(path=str(out/'聊天_本机导出不调用模型.png'),animations='disabled')
  print('PASS chat exports without model or cloud, explicit dialog cancellation no write, PDF/Word/Markdown from same snapshot, original file protected',flush=True)
  browser.close();sys.exit(0)
 if large_ai_range_test:
  q('#preview p').filter(has_text='SCOPE-70').click(position={'x':28,'y':7})
  p.keyboard.press('Escape')
  q('[data-ai-prompt]').fill('操作正文：长文范围核验：整理整篇文档，优先修改选中的第 70 个内容块')
  expect(q('[data-ai-target]')).to_contain_text('编辑正文')
  q('[data-ai-send]').click()
  result=q('.studio-ai-turn').last
  expect(result.locator('summary')).to_contain_text('已更新正文')
  request=p.evaluate('calls.at(-1).context')
  assert request['coverage']=={'total':85,'sent':48,'withText':48}
  assert len(request['blocks'])==48 and request['blocks'][0]['id']=='b1' and request['blocks'][-2]['id']=='b70' and request['blocks'][-1]['id']=='b85'
  assert not any('SCOPE-69' in item['text'] for item in request['blocks'])
  log=result.locator('.studio-ai-timeline')
  if log.get_attribute('open') is None:log.locator('summary').click()
  expect(log).to_contain_text('本轮发送 48 / 85 个内容块')
  expect(log).to_contain_text('未发送 37 块')
  expect(q('#preview p').filter(has_text='后部段落已经单独更新。')).to_have_count(1)
  q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
  assert p.evaluate('markdown')==fixture.replace(parts[69],'后部段落已经单独更新。') and not errs,errs
  if w>=1000:
   log.get_by_text('收集本轮范围',exact=True).scroll_into_view_if_needed()
   p.screenshot(path=str(out/'AI长文_范围说明.png'),animations='disabled')
  print('PASS whole-document scope never claims full transmission, exact 48/85 coverage, chosen late block can edit and other content stays exact',flush=True)
  browser.close();sys.exit(0)
 if manual_table_chart_test:
  import re
  if manual_from_continuation:
   q('#studio-page-mode').click()
   expect(q('#preview .studio-table-continuation').first).to_be_visible()
  def open_chart():
   q('#preview .studio-table-continuation tbody td' if manual_from_continuation else '#preview table tbody td').first.click(button='right',position={'x':17,'y':8})
   q('.studio-block-menu').get_by_role('button',name='用此表建图',exact=True).click()
   expect(q('#utility-modal')).to_be_visible()
   expect(q('#utility-title')).to_have_text('用正文表格建图')
   expect(q('#studio-import-status')).to_contain_text('来自正文第 5 行表格')
   expect(q('#studio-import-status')).to_contain_text('图表与原表独立')
   inserted=json.loads(q('#studio-data').input_value())
   assert inserted==doc_table,inserted
  open_chart()
  q('#utility-close').click()
  expect(q('#utility-modal')).to_be_hidden()
  expect(q('#preview .qy-rich-block')).to_have_count(0)
  assert p.evaluate('markdown')==fixture
  open_chart()
  q('#studio-chart-type').select_option('line')
  q('#studio-category').select_option('0')
  q('#studio-value').select_option('2')
  q('#studio-title').fill('按原表使用计划量')
  expect(q('#studio-insert-button')).to_be_enabled(timeout=16000)
  if w==760:
   q('#toast-region').evaluate('e=>e.replaceChildren()')
   p.screenshot(path=str(out/'正文表格_直接用数据建图.png'),animations='disabled')
  q('#studio-insert-button').click()
  expect(q('#utility-modal')).to_be_hidden()
  expect(q('#preview .qy-rich-block')).to_have_count(1)
  q('#save-button').click()
  expect(q('#saved-state')).to_contain_text('已保存')
  raw=p.evaluate('markdown')
  assert raw.index(doc_rows)<raw.index('echarts')<raw.index('后文保持。') and '前文保持。' in raw
  match=re.search(r'(?ms)^```echarts\n(.*?)\n^```$',raw)
  spec=json.loads(match.group(1))
  assert spec['xAxis']['data']==[row[0] for row in doc_table[1:]] and spec['series'][0]['data']==[int(row[2]) for row in doc_table[1:]] and spec['series'][0]['type']=='line'
  assert p.evaluate('calls.length')==0 and not errs,errs
  print('PASS document context table -> manual chart, exact original column, no AI calls, cancel no effect and inserted after source table',flush=True)
  browser.close();sys.exit(0)
 if file_conflict_test:
  q('#preview p').filter(has_text='磁盘原内容 A。').click(position={'x':26,'y':8})
  q('#preview .studio-visual-field').fill('本机的未保存草稿 C。')
  q('#studio-inline-actions').get_by_text('完成',exact=True).click()
  expect(q('#preview')).to_contain_text('本机的未保存草稿 C。')
  p.evaluate("()=>{window.markdown=window.markdown.replace('磁盘原内容 A。','外部编辑后 B。');window.fakeRevision++;}")
  q('#save-button').click()
  expect(q('#file-conflict-banner')).to_be_visible()
  import re
  expect(q('#file-conflict-message')).to_contain_text(re.compile('已阻止覆盖|外部文件已修改'))
  expect(q('#preview')).to_contain_text('本机的未保存草稿 C。')
  assert '外部编辑后 B。' in p.evaluate('markdown') and p.evaluate('fixtureWrites.length')==0
  q('#file-conflict-compare').click()
  expect(q('#diff-view')).to_be_visible()
  expect(q('.diff-columns strong').first).to_contain_text('磁盘外部版本')
  expect(q('.diff-columns strong').last).to_contain_text('当前草稿')
  rows=q('#diff-view .diff-row.diff-modified').locator('pre')
  expect(rows.first).to_have_text('外部编辑后 B。')
  expect(rows.last).to_have_text('本机的未保存草稿 C。')
  assert p.evaluate('fixtureWrites.length')==0
  if w==760:
   q('#toast-region').evaluate('e=>e.replaceChildren()')
   p.screenshot(path=str(out/'保存冲突_先查看差异.png'),animations='disabled')
  q('#utility-close').click()
  expect(q('#file-conflict-banner')).to_be_visible()
  q('#file-conflict-copy').click()
  expect(p.get_by_role('tab',name='另存草稿.md',exact=True)).to_have_attribute('aria-selected','true')
  expect(q('#file-conflict-banner')).to_be_hidden()
  assert p.evaluate('fixtureWrites')==['/fixture/另存草稿.md']
  assert '本机的未保存草稿 C。' in p.evaluate('copiedMarkdown') and '外部编辑后 B。' in p.evaluate('markdown')
  assert not errs,errs
  print('PASS guarded external revision conflict protects both local draft and external file, save copy clears banner',flush=True)
  browser.close();sys.exit(0)
 if file_compare_test:
  panel=q('#utility-modal');doc=q('#preview')
  compare=q('.studio-primary-actions #diff-button')
  expect(compare).to_be_visible()
  expect(q('#studio-command-menu #diff-button')).to_have_count(0)
  a=compare.bounding_box();bar=q('.tab-strip').bounding_box()
  assert a['x']+a['width']<bar['x']+bar['width']
  compare.click()
  expect(q('#diff-use-saved')).to_be_hidden()
  q('#utility-close').click()
  doc.locator('p').filter(has_text='磁盘里原始保存的一段。').click(position={'x':33,'y':9})
  doc.locator('.studio-visual-field').fill('尚未保存的后来修改。')
  q('#studio-inline-actions').get_by_text('完成',exact=True).click()
  expect(doc).to_contain_text('尚未保存的后来修改。')
  compare.click()
  expect(q('#diff-use-saved')).to_be_visible()
  q('#diff-use-saved').click()
  expect(q('#diff-view')).to_be_visible()
  expect(q('.diff-columns strong').first).to_contain_text('已保存版本')
  expect(q('.diff-columns strong').first).to_contain_text('基准 · 磁盘文件')
  expect(q('.diff-columns strong').last).to_contain_text('当前 · 未保存草稿')
  expect(q('#utility-title')).to_have_text('文件对比')
  assert panel.inner_text().count('工作区交付周报.md')==1
  expect(q('#diff-modified-count')).to_have_text('修改 1')
  both=q('#diff-view .diff-row.diff-modified').locator('pre')
  expect(both.first).to_have_text('磁盘里原始保存的一段。')
  expect(both.last).to_have_text('尚未保存的后来修改。')
  assert p.evaluate('fixtureWrites.length')==0 and p.evaluate('markdown')==fixture
  expect(q('#diff-next')).to_be_disabled()
  expect(q('#diff-previous')).to_be_disabled()
  q('[data-diff-kind=modified]').click()
  expect(q('[data-diff-kind=modified]')).to_have_attribute('aria-pressed','false')
  expect(q('#diff-view')).to_contain_text('当前筛选条件下没有可显示的差异')
  q('[data-diff-kind=modified]').click()
  q('[data-diff-mode=all]').click()
  expect(q('[data-diff-mode=all]')).to_have_attribute('aria-pressed','true')
  expect(q('#diff-view')).to_contain_text('其他段落保持。')
  q('[data-diff-mode=changes]').click()
  if w==760:
   q('#toast-region').evaluate('e=>e.replaceChildren()')
   p.screenshot(path=str(out/'与已保存版本直接对比.png'),animations='disabled')
  q('#utility-close').click()
  expect(doc).to_contain_text('尚未保存的后来修改。')
  q('#open-button').click()
  bt=p.get_by_role('tab',name='乙文验收.md',exact=True);expect(bt).to_have_attribute('aria-selected','true')
  at=p.get_by_role('tab',name='工作区交付周报.md',exact=True)
  at.click();expect(at).to_have_attribute('aria-selected','true')
  compare.click()
  panel.get_by_role('combobox',name='选作对比基准的文档').select_option(label='乙文验收.md')
  q('#diff-use-tab').click()
  expect(q('.diff-columns strong').first).to_contain_text('乙文验收.md')
  expect(q('.diff-columns strong').first).to_contain_text('已打开 · 已保存内容')
  expect(q('#diff-view')).to_contain_text('B_ONLY_62')
  q('#utility-close').click()
  compare.click()
  q('#diff-pick-disk').click()
  expect(q('.diff-columns strong').first).to_contain_text('从磁盘读取')
  expect(q('#diff-view')).to_contain_text('尚未保存的后来修改。')
  assert p.evaluate('fixtureWrites.length')==0 and p.evaluate('markdown')==fixture and not errs,errs
  q('#utility-close').click()
  p.evaluate("window.markdown=window.markdown.replace('磁盘里原始保存的一段。','第三方刚在磁盘更新的内容。');window.fakeRevision++;")
  compare.click()
  expect(q('#diff-use-saved')).to_have_text('对比磁盘版本')
  q('#diff-use-saved').click()
  expect(q('.diff-columns strong').first).to_contain_text('磁盘外部版本')
  expect(q('.diff-columns strong').first).not_to_contain_text('已保存版本')
  expect(q('#diff-view')).to_contain_text('第三方刚在磁盘更新的内容。')
  expect(q('#diff-view')).to_contain_text('尚未保存的后来修改。')
  assert p.evaluate('fixtureWrites.length')==0 and not errs,errs
  if w==760:p.screenshot(path=str(out/'对比磁盘版本_外部改动.png'),animations='disabled')
  print('PASS same-source compare distinguishes its saved baseline from a newly changed disk file, while preserving the user draft',flush=True)
  browser.close();sys.exit(0)
 if draft_isolation_test:
  field=q('[data-ai-prompt]')
  ai=q('[data-studio-module="ai"]')
  assert field.input_value()==''
  field.fill('这是甲文没发送的要求。\n保留换行。')
  ai.click()
  expect(field).to_be_hidden()
  ai.click()
  expect(field).to_have_value('这是甲文没发送的要求。\n保留换行。')
  expect(q('[data-ai-scope]')).to_have_count(0)
  q('#open-button').click()
  b=p.get_by_role('tab',name='乙文验收.md',exact=True)
  expect(b).to_have_attribute('aria-selected','true')
  if ai.get_attribute('aria-expanded')!='true':ai.click()
  expect(field).to_have_value('')
  field.fill('乙文是一份独立的草稿。')
  a=p.get_by_role('tab',name='工作区交付周报.md',exact=True)
  a.click()
  if ai.get_attribute('aria-expanded')!='true':ai.click()
  expect(field).to_have_value('这是甲文没发送的要求。\n保留换行。')
  b.click()
  if ai.get_attribute('aria-expanded')!='true':ai.click()
  expect(field).to_have_value('乙文是一份独立的草稿。')
  field.fill('')
  ai.click();expect(field).to_be_hidden();ai.click()
  expect(field).to_have_value('')
  assert p.evaluate('calls.length')==p.evaluate('fixtureWrites.length')==0 and not errs,errs
  print('PASS unsent AI drafts survive sidebar and tab changes, isolated by document, scope resets, clear stays cleared, no writes or calls',flush=True)
  browser.close();sys.exit(0)
 if '--copy-ai-receipt' in sys.argv:
  original='交付进展原稿只包含这段内容，需要整理。'
  draft='AI 完成了正文的第一次改写。'
  p.context.grant_permissions(['clipboard-read','clipboard-write'],origin='https://qingyue-ai.local')
  q('#preview p').filter(has_text=original).click(position={'x':26,'y':8})
  p.keyboard.press('Escape')
  q('[data-ai-prompt]').fill('把当前段落改成便于阅读的句子')
  q('[data-ai-send]').click()
  first=q('.studio-ai-turn').last
  expect(first.locator('summary')).to_contain_text('已更新正文')
  timeline=first.locator('.studio-ai-timeline')
  if timeline.get_attribute('open') is None:timeline.locator('summary').click()
  copy=timeline.get_by_role('button',name='复制本轮记录',exact=True)
  copy.click()
  expect(q('[data-ai-live]')).to_contain_text('已复制本轮记录')
  clipboard=p.evaluate('navigator.clipboard.readText()')
  for value in ['把当前段落改成便于阅读的句子','测试本地模型','范围：正文第','改写正文',original,draft,'提交到正文']:
   assert value in clipboard,(value,clipboard)
  assert '不交给当前选区的模型处理' not in clipboard
  first.get_by_role('button',name='撤销本次').click()
  expect(first.locator('summary')).to_contain_text('已撤销正文')
  copy.click()
  expect(q('[data-ai-live]')).to_contain_text('已复制本轮记录')
  clipboard=p.evaluate('navigator.clipboard.readText()')
  assert '撤销结果：已撤销本轮改动' in clipboard and '状态：已撤销正文' in clipboard,clipboard
  p.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('fixture denied');}}})")
  copy.click()
  expect(q('[data-ai-live]')).to_contain_text('无法写入剪贴板')
  assert p.evaluate('calls.length')==1 and p.evaluate('fixtureWrites.length')==0 and p.evaluate('markdown')==fixture and not errs,errs
  print('PASS real Chromium clipboard copies only the current workflow; undo result included; refused clipboard surfaces hint and neither writes files nor calls model',flush=True)
  browser.close();sys.exit(0)
 if '--undo-receipt' in sys.argv:
  initial='交付进展原稿只包含这段内容，需要整理。'
  first='AI 完成了正文的第一次改写。'
  later='这是后来手工写入的文字，绝不能被旧撤销覆盖。'
  para=lambda text:q('#preview p').filter(has_text=text)
  para(initial).click(position={'x':27,'y':8})
  p.keyboard.press('Escape')
  q('[data-ai-prompt]').fill('把选中段落改成更清楚的句子')
  q('[data-ai-send]').click()
  turn=q('.studio-ai-turn').last
  expect(turn.locator('summary')).to_contain_text('已更新正文')
  para(first).click(position={'x':28,'y':8})
  q('#preview .studio-visual-field').fill(later)
  q('#studio-inline-actions').get_by_text('完成',exact=True).click()
  expect(para(later)).to_be_visible()
  turn.get_by_role('button',name='撤销本次').click()
  expect(turn.locator('.studio-ai-undo-notice')).to_contain_text('还有其他编辑，未撤销')
  expect(para(later)).to_be_visible()
  q('#studio-visual-undo').click()
  expect(para(first)).to_be_visible()
  turn.get_by_role('button',name='撤销本次').click()
  expect(turn.locator('summary')).to_contain_text('已撤销')
  expect(turn.locator('.studio-ai-undo-notice')).to_contain_text('正文已恢复')
  expect(turn.get_by_role('button',name='撤销本次')).to_have_count(0)
  expect(para(initial)).to_be_visible()
  details=turn.locator('.studio-ai-timeline')
  if details.get_attribute('open') is None:details.locator('summary').click()
  expect(details.get_by_text('撤销本轮',exact=True)).to_be_visible()
  q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
  assert p.evaluate('markdown')==fixture and not errs,errs
  print('PASS older AI undo refuses newer human edit, then confirms original contents after lawful undo, logs receipt without a second undo button',flush=True)
  browser.close();sys.exit(0)
 if '--trace-preview' in sys.argv:
  original='交付进展原稿只包含这段内容，需要整理。'
  rewritten='AI 完成了正文的第一次改写。'
  prose=lambda text:q('#preview p').filter(has_text=text)
  def send(text,target):
   target.click(position={'x':28,'y':8})
   p.keyboard.press('Escape')
   q('[data-ai-prompt]').fill(text)
   q('[data-ai-send]').click()
   turn=q('.studio-ai-turn').last
   expect(turn.locator('summary')).to_contain_text('已更新正文')
   timeline=turn.locator('.studio-ai-timeline')
   if timeline.get_attribute('open') is None:timeline.locator('summary').click()
   return turn
  revision=send('把这段改成更简洁的内容',prose(original))
  old=revision.locator('.studio-ai-change-pane[data-side=before]');new=revision.locator('.studio-ai-change-pane[data-side=after]')
  expect(old.locator('dt')).to_have_text('修改前')
  expect(old.locator('dd')).to_have_text(original)
  expect(new.locator('dt')).to_have_text('修改后')
  expect(new.locator('dd')).to_have_text(rewritten)
  expect(prose(rewritten)).to_be_visible()
  if w>=1000:
   revision.locator('.studio-ai-change-preview').scroll_into_view_if_needed()
   q('#toast-region').evaluate('e=>e.replaceChildren()')
   p.screenshot(path=str(out/'AI对话_正文改动前后.png'),animations='disabled')
  removal=send('删除这一段',prose(rewritten))
  expect(removal.locator('.studio-ai-change-pane[data-side=before] dt')).to_have_text('已移除')
  expect(removal.locator('.studio-ai-change-pane[data-side=before] dd')).to_have_text(rewritten)
  expect(removal.locator('.studio-ai-change-pane[data-side=after]')).to_have_count(0)
  removal.get_by_role('button',name='撤销本次').click();expect(prose(rewritten)).to_have_count(1)
  insertion=send('在这段后生成一段结论',prose(rewritten))
  expect(insertion.locator('.studio-ai-change-pane[data-side=after] dt')).to_have_text('已新增')
  expect(insertion.locator('.studio-ai-change-pane[data-side=after] dd')).to_have_text('本周结论：继续按计划交付。')
  expect(insertion.locator('.studio-ai-change-pane[data-side=before]')).to_have_count(0)
  plotted=send('用当前表格出图',q('#preview table tbody td').first)
  expect(plotted).to_contain_text('已在正文插入原生可编辑图表')
  expect(plotted).not_to_contain_text('"series"')
  expect(plotted).not_to_contain_text('echarts')
  expect(plotted.locator('.studio-ai-change-preview')).to_have_count(0)
  expect(q('#preview .qy-rich-block')).to_have_count(1)
  assert not errs,errs
  print('PASS verified true before/after in local action log, append and delete labels, graph output is readable rather than raw configuration',flush=True)
  browser.close();sys.exit(0)
 if value_intent_test:
  import re
  chart=q('#preview .qy-rich-block').first
  def send(text):
   chart.locator('.studio-ai-edit-rich').click()
   q('[data-ai-prompt]').fill('操作正文：图表值授权核验：'+text)
   q('[data-ai-send]').click()
   return q('.studio-ai-turn').last
  def save():
   q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
   raw=p.evaluate('markdown')
   assert '原正文保留。' in raw
   return json.loads(re.search(r'(?ms)^~~~echarts\n(.*?)\n^~~~$',raw).group(1))
  def values(data):return [item['value'] if isinstance(item,dict) else item for item in data['series'][0]['data']]
  expect(send('只改颜色为紫色，原始数据不变').locator('summary')).to_contain_text('未能完成')
  failed=q('.studio-ai-turn').last
  expect(failed).to_have_attribute('data-status','error')
  expect(failed.locator('.studio-ai-result')).to_be_visible()
  expect(failed.locator('.studio-ai-result')).to_contain_text('没有明确要求修改原始数值')
  assert failed.locator('details').get_attribute('open') is None
  expect(q('[data-ai-prompt]')).to_have_value('操作正文：图表值授权核验：只改颜色为紫色，原始数据不变')
  if w<=800:
   failed.locator('.studio-ai-result').scroll_into_view_if_needed()
   q('#toast-region').evaluate("e=>e.replaceChildren()")
   p.screenshot(path=str(out/'AI核验失败_原因直接可见.png'),animations='disabled')
  assert save()==exact_bar
  expect(send('把 11 月完成量改成 23，错误计划').locator('summary')).to_contain_text('未能完成')
  expect(q('.studio-ai-turn').last).to_contain_text('未在本轮指令中明确给出')
  assert save()==exact_bar
  for instruction in ['取错位置：把第 2 个柱子的完成量从 11 改为 42','取错字号：把完成量从 11 改为 42，同时把标题字号设为 16']:
   expect(send(instruction).locator('summary')).to_contain_text('未能完成')
   expect(q('.studio-ai-turn').last).to_contain_text('未在本轮指令中明确给出')
   assert save()==exact_bar
  result=send('正确计划：只把该柱子的颜色改为紫色')
  expect(result.locator('summary')).to_contain_text('已更新正文')
  styled=save()
  assert values(styled)==[6,11,14] and styled['series'][0]['data'][1]['itemStyle']['color'].lower()=='#7c3aed'
  result=send('把 11 月完成量改成 23，颜色保持紫色')
  expect(result.locator('summary')).to_contain_text('已更新正文')
  assert values(save())==[6,23,14]
  result.get_by_role('button',name='撤销本次').click()
  assert save()==styled and not errs,errs
  result=send('实际值方案：把第 2 个柱子的完成量从 11 改为 42')
  expect(result.locator('summary')).to_contain_text('已更新正文')
  assert values(save())==[6,42,14]
  result.get_by_role('button',name='撤销本次').click()
  assert save()==styled and not errs,errs
  print('PASS chart rejects invented values, positional numbers and font sizes as data; exact value updates and undo preserve surrounding content',flush=True)
  browser.close();sys.exit(0)
 if state_diagram_test:
  import re
  graphs=q('#preview .mermaid-diagram')
  expect(graphs).to_have_count(2)
  def send(text):
   graphs.nth(1).locator('.studio-ai-edit-rich').click()
   q('[data-ai-prompt]').fill('操作正文：生命周期图校验：'+text)
   q('[data-ai-send]').click()
   return q('.studio-ai-turn').last
  def save():
   q('#save-button').click()
   expect(q('#saved-state')).to_contain_text('已保存')
   raw=p.evaluate('markdown')
   assert '禁止修改这里的末段。' in raw
   return re.findall(r'(?ms)^~~~mermaid\n(.*?)\n^~~~$',raw)
  expect(send('删除仍有引用的状态').locator('summary')).to_contain_text('未能完成')
  expect(q('.studio-ai-turn').last).to_contain_text('仍被迁移引用')
  assert save()==[original_state,original_state]
  result=send('修改运行状态名字和重试的迁移说明，新增等待人工及连线')
  expect(result.locator('summary')).to_contain_text('已更新正文',timeout=18000)
  expect(graphs.nth(1)).to_contain_text('等待人工',timeout=18000)
  expect(graphs.first).not_to_contain_text('等待人工')
  seen=p.evaluate('calls.at(-1).context')
  assert len(seen['blocks'])==1 and seen['blocks'][0]['component']['kind']=='state'
  assert '禁止修改这里的末段。' not in json.dumps(seen,ensure_ascii=False)
  saved=save()
  assert saved[0]==original_state and all(x in saved[1] for x in ['Failed --> Queued : 退回等待复核','Running --> Paused : 等待确认','[*] --> Queued','Cancelled --> [*]','state "运行中并记录" as Running'])
  if w>=1000:
   graphs.nth(1).scroll_into_view_if_needed()
   result.locator('summary').click()
   result.get_by_text('编辑原件属性',exact=True).scroll_into_view_if_needed()
   q('#toast-region').evaluate('e=>e.replaceChildren()')
   p.screenshot(path=str(out/'AI原位编辑_任务状态图.png'),animations='disabled')
  result.get_by_role('button',name='撤销本次').click()
  expect(graphs.nth(1)).not_to_contain_text('等待人工')
  assert save()==[original_state,original_state]
  expect(send('重新修改名称和迁移并新增状态').locator('summary')).to_contain_text('已更新正文',timeout=18000)
  assert save()==saved
  p.reload()
  expect(q('.app-shell')).to_have_attribute('data-ready','true')
  expect(graphs.nth(1)).to_contain_text('等待人工',timeout=18000)
  expect(graphs.first).not_to_contain_text('等待人工')
  assert not errs,errs
  if os.environ.get('QY_ROUNDTRIP_OUTPUT'):Path(os.environ['QY_ROUNDTRIP_OUTPUT']).write_text(p.evaluate('markdown'),encoding='utf-8')
  print('PASS isolated original flat state diagram edit, rename and add, retry loops and terminals preserved, referenced deletion blocked, undo and reopen',flush=True)
  browser.close();sys.exit(0)
 if mermaid_mind_test:
  chart=q('#preview .mermaid-diagram').first
  def send(text):
   chart.locator('.studio-ai-edit-rich').click()
   q('[data-ai-prompt]').fill('操作正文：Mermaid 思维图校验：'+text)
   q('[data-ai-send]').click()
   return q('.studio-ai-turn').last
  expect(send('删除整分支')).to_contain_text('不能删除中心或整个分支')
  expect(chart).not_to_contain_text('乙方独立复核')
  expect(send('改乙组同名节点形状和文字，并增加子主题').locator('summary')).to_contain_text('已更新正文',timeout=18000)
  expect(chart).to_contain_text('子主题验证',timeout=18000)
  expect(chart).to_contain_text('乙方独立复核')
  assert p.evaluate("calls.at(-1).context.blocks[0].component.kind==='mindmapDiagram' && !JSON.stringify(calls.at(-1)).includes('文末保持。')")
  q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
  raw=p.evaluate('markdown')
  assert '甲组\n     同名' in raw and '[乙方独立复核]\n       子主题验证' in raw and '文末保持。' in raw
  q('.studio-ai-turn').last.get_by_role('button',name='撤销本次').click()
  expect(chart).not_to_contain_text('乙方独立复核')
  expect(send('改乙组同名节点并增加子主题').locator('summary')).to_contain_text('已更新正文',timeout=18000)
  q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
  p.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
  expect(chart).to_contain_text('子主题验证',timeout=18000)
  assert not errs,errs
  print('PASS Mermaid mind map source editing targeted same-name branch, shape change and child insert, unsafe deletion refused, undo and reopen',flush=True)
  browser.close();sys.exit(0)
 if tab_isolation_test:
  def ready_prompt():
   panel=q('[data-studio-module=ai]')
   if panel.get_attribute('aria-expanded')!='true':panel.click()
   if q('#studio-visual-button').get_attribute('aria-pressed')!='true':q('#studio-visual-button').click()
   expect(q('#preview')).to_have_attribute('data-studio-visual-ready','true')
  def send(token,label):
   q('#preview p').filter(has_text=token).click(position={'x':26,'y':7})
   p.keyboard.press('Escape')
   q('[data-ai-prompt]').fill('操作正文：'+label)
   q('[data-ai-send]').click()
  ready_prompt()
  send('A_ONLY_81','双标签验收：甲文延迟响应，只改这一段')
  p.wait_for_function("()=>calls.length===1&&typeof fixtureRelease.A==='function'")
  original=p.evaluate('markdown')
  q('#open-button').click()
  btab=p.get_by_role('tab',name='乙文验收.md',exact=True)
  expect(btab).to_have_attribute('aria-selected','true')
  ready_prompt()
  expect(q('.studio-ai-turn')).to_have_count(0)
  expect(q('#preview')).to_contain_text('B_ONLY_62')
  p.wait_for_function("()=>cancellations.includes(calls[0].requestId)")
  send('B_ONLY_62','双标签验收：乙文生成，只改这一段')
  p.wait_for_function("()=>calls.length===2&&typeof fixtureRelease.B==='function'")
  a_request,b_request=p.evaluate('calls')
  assert a_request['context']['blocks'][0]['text']=='第一文档原段 A_ONLY_81'
  assert b_request['context']['blocks'][0]['text']=='第二文档原段 B_ONLY_62'
  assert 'A_ONLY_81' not in json.dumps(b_request,ensure_ascii=False)
  assert 'B_ONLY_62' not in json.dumps(a_request,ensure_ascii=False)
  p.evaluate('fixtureRelease.A()')
  expect(q('#preview')).not_to_contain_text('迟到结果绝不能写入甲文')
  expect(q('.studio-ai-turn')).to_have_count(1)
  p.evaluate('fixtureRelease.B()')
  expect(q('#preview')).to_contain_text('乙文按要求改写结果')
  q('#save-button').click()
  expect(q('#saved-state')).to_contain_text('已保存')
  assert p.evaluate('fixtureWrites')==['/fixture/乙文验收.md']
  assert '乙文按要求改写结果' in p.evaluate('secondary')
  atab=p.get_by_role('tab',name='工作区交付周报.md',exact=True)
  atab.click();expect(atab).to_have_attribute('aria-selected','true')
  ready_prompt()
  expect(q('#preview')).to_contain_text('A_ONLY_81')
  expect(q('#preview')).not_to_contain_text('迟到结果绝不能写入甲文')
  expect(q('.studio-ai-turn')).to_have_count(1)
  expect(q('.studio-ai-turn').last.locator('.studio-ai-result')).to_be_visible()
  expect(q('.studio-ai-turn').last.locator('.studio-ai-result')).to_contain_text('未提交的改动没有写入正文')
  assert p.evaluate('markdown')==original and not errs,errs
  print('PASS physical second file open cancels old request, exact provider scope isolated, asynchronous reply discarded, only intended document written',flush=True)
  browser.close();sys.exit(0)
 if chart_columns_test:
  import re
  chooser=q('[data-ai-chart-columns]')
  cat=q('[data-ai-chart-category]');val=q('[data-ai-chart-value]')
  def choose():
   q('#preview table tbody td').first.click(position={'x':12,'y':8})
   p.keyboard.press('Escape')
   expect(chooser).to_be_visible()
   if chooser.get_attribute('open') is None:chooser.locator('summary').click()
   return q('[data-ai-prompt]')
  prompt=choose()
  prompt.fill('选列验收：按两列画图')
  expect(q('[data-ai-send]')).to_be_disabled()
  cat.select_option('0');val.select_option('0')
  expect(q('[data-ai-send]')).to_be_disabled()
  cat.select_option('1');val.select_option('2')
  expect(q('[data-ai-send]')).to_be_enabled()
  expect(q('[data-ai-chart-fields-status]')).to_contain_text('仅「月份」和「完成量」')
  assert val.locator('option').all_text_contents()==['数值 / Y','序号','完成量']
  gear.click()
  q('[data-ai-profile]').select_option('cloud-id')
  q('#settings-close').click()
  confirmations=[]
  p.on('dialog',lambda d:(confirmations.append(d.message),d.dismiss()))
  expect(q('[data-ai-chart-fields-status]')).to_contain_text('仅「月份」和「完成量」')
  assert p.evaluate('calls.length')==0
  if w<=800:p.screenshot(path=str(out/'AI表格_只选择所需列.png'),animations='disabled')
  q('[data-ai-send]').click()
  assert not confirmations,confirmations
  last=q('.studio-ai-turn').last
  expect(last.locator('summary')).to_contain_text('已更新正文')
  expect(q('#preview .qy-rich-block')).to_have_count(1)
  request=p.evaluate('calls.at(-1)')
  assert request['profileId']=='cloud-id'
  assert request['context']['data']['columns']==['月份','完成量'] and request['context']['data']['rows']==[['五月',17],['六月',28]]
  assert not request['context']['catalog'] and not request['context']['canAppend']
  assert all(token not in json.dumps(request,ensure_ascii=False) for token in ['PRIVATE_','FIRST_MEMO','SECOND_MEMO','内部值','序号','不要动的末段。'])
  q('#save-button').click()
  expect(q('#saved-state')).to_contain_text('已保存')
  before=p.evaluate('markdown')
  assert 'PRIVATE_幕布' in before and 'SECOND_MEMO' in before
  spec=json.loads(re.search(r'(?:~~~|```)echarts\n([\s\S]*?)\n(?:~~~|```)',before).group(1))
  assert spec['series'][0]['data']==[17,28] and spec['xAxis']['data']==['五月','六月']
  choose()
  cat.select_option('1');val.select_option('2')
  prompt.fill('再帮我把那个流程图改成横向')
  expect(q('[data-ai-send]')).to_be_disabled()
  expect(q('[data-ai-target]')).to_contain_text('退出选列')
  # A literal edit stays local, even with a cloud profile and the column picker open.
  prompt.fill('你再帮我把33行的“后续行动”改成“后续计划”。')
  expect(q('[data-ai-send]')).to_be_enabled()
  expect(q('[data-ai-target]')).to_contain_text('正文第 33 行')
  expect(q('[data-ai-target]')).to_contain_text('不发送给模型')
  prompt.fill('写一段项目背景')
  expect(q('[data-ai-send]')).to_be_disabled()
  expect(q('[data-ai-target]')).to_contain_text('退出选列')
  q('[data-ai-chart-close]').click();expect(q('[data-ai-send]')).to_be_enabled()
  chooser.locator('summary').click()
  prompt.fill('操作正文：选列验收：按已选两列画图并夹带改写')
  q('[data-ai-send]').click()
  expect(last).to_contain_text('仅授权生成图表')
  assert p.evaluate('markdown')==before and not errs,errs
  q('#preview p').filter(has_text='不要动的末段。').click(position={'x':14,'y':7})
  p.keyboard.press('Escape')
  expect(chooser).to_be_hidden()
  print('PASS multi-column selector, duplicate prevent, no pre-send request or modal, only chosen columns disclosed, alternate writes refused, native chart exact',flush=True)
  browser.close();sys.exit(0)
 if chart_types_test:
  import re
  def send(table,label):
   cell=q('#preview table').nth(table).locator('tbody td').first
   cell.click(position={'x':18,'y':8})
   p.keyboard.press('Escape')
   q('[data-ai-prompt]').fill('操作正文：正文选表造图：根据这张表画'+label)
   q('[data-ai-send]').click()
   return q('.studio-ai-turn').last
  def save():
   q('#save-button').click()
   expect(q('#saved-state')).to_contain_text('已保存')
   raw=p.evaluate('markdown')
   specs=[json.loads(x) for x in re.findall(r'(?:~~~|```)echarts\n([\s\S]*?)\n(?:~~~|```)',raw)]
   assert all(x in raw for x in ['| 10月 | 6 |','| 11月 | 11 |','| 12月 | 14 |','| -2 | 7.5 |','| 北 | -3 |','末段保留不动。'])
   return raw,specs
  raw,zero=save()
  assert raw==fixture and not zero
  expect(send(0,'散点图')).to_contain_text('数值 X')
  assert save()[0]==raw
  expect(send(2,'饼图')).to_contain_text('非负')
  assert save()[0]==raw
  for i,label in enumerate(['面积图','饼图','环形图','散点图']):
   result=send(1 if i==3 else 0,label)
   expect(result.locator('summary')).to_contain_text('已更新正文')
   expect(q('#preview .qy-rich-block')).to_have_count(i+1)
   expect(result).to_contain_text(label)
   _,specs=save()
   if i==0:
    assert specs[0]['xAxis']['data']==['10月','11月','12月'] and specs[0]['series'][0]['data']==[6,11,14] and specs[0]['series'][0]['areaStyle']
   if i in (1,2):
    pies=[spec['series'][0] for spec in specs if spec['series'][0]['type']=='pie']
    assert len(pies)==i
    assert any(isinstance(series['radius'],list)==(i==2) for series in pies)
    assert all([item['value'] for item in series['data']]==[6,11,14] for series in pies)
   if i==3:
    scatter=next(spec for spec in specs if spec['series'][0]['type']=='scatter')
    assert scatter['series'][0]['data']==[[1.5,12],[-2,7.5]]
   expected_rows=[['1.5',12],['-2',7.5]] if i==3 else [['10月',6],['11月',11],['12月',14]]
   assert p.evaluate('calls.at(-1).context.data.rows')==expected_rows
  result.get_by_role('button',name='撤销本次').click()
  expect(q('#preview .qy-rich-block')).to_have_count(3)
  _,specs=save()
  assert not any(x['series'][0]['type']=='scatter' for x in specs)
  expect(send(1,'散点图').locator('summary')).to_contain_text('已更新正文')
  final,saved=save()
  assert len(saved)==4
  q('#studio-page-mode').click()
  expect(q('#preview .qy-rich-block')).to_have_count(4)
  q('#studio-flow-mode').click()
  expect(q('#preview .qy-rich-block')).to_have_count(4)
  p.reload()
  expect(q('.app-shell')).to_have_attribute('data-ready','true')
  expect(q('#preview .qy-rich-block')).to_have_count(4)
  assert p.evaluate('markdown')==final and not errs,errs
  print('PASS genuine table values and source order for area, pie, donut and XY scatter; unsafe inputs rejected, undo, page/flow and reopen',flush=True)
  browser.close();sys.exit(0)
 if break_test:
  def pick():
   q('#preview p').filter(has_text='下一节在新一页').click(position={'x':25,'y':8})
   p.keyboard.press('Escape')
  def send(t):
   q('[data-ai-prompt]').fill('操作正文：'+t);q('[data-ai-send]').click()
  def result():return q('.studio-ai-turn').last
  def success():expect(result().locator('summary')).to_contain_text('已更新正文')
  def save():
   q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
   doc=p.evaluate('markdown');assert '第一页正文不变。' in doc and '最后一段不变。' in doc
   return doc
  q('#studio-page-mode').click()
  sheets=q('#preview .studio-document-sheet')
  expect(sheets).to_have_count(1)
  pick();send('分页验收：在这一节之前插入分页符')
  success();expect(sheets).to_have_count(2)
  expect(sheets.nth(0)).to_contain_text('第一页正文不变')
  expect(sheets.nth(1)).to_contain_text('下一节在新一页')
  saved=save()
  assert saved.count('<!-- qy-page-break -->')==1 and saved.index('<!-- qy-page-break -->')<saved.index('下一节')
  if w>=1000:
   result().locator('summary').click()
   result().get_by_text('调整正文块版式',exact=True).scroll_into_view_if_needed()
   q('#toast-region').evaluate("e=>e.replaceChildren()")
   p.screenshot(path=str(out/'AI原位编辑_手动分页.png'),animations='disabled')
  result().get_by_role('button',name='撤销本次').click()
  expect(sheets).to_have_count(1);assert save()==fixture
  pick();send('分页验收：在这一节之前插入分页符');success();expect(sheets).to_have_count(2)
  pick();send('分页验收：在这一节之前插入分页符')
  expect(result()).to_contain_text('已有分页符')
  assert save().count('<!-- qy-page-break -->')==1
  q('#studio-flow-mode').click()
  expect(sheets).to_have_count(0)
  marker=q('#preview .studio-page-break')
  expect(marker).to_be_visible()
  marker.locator('span').click()
  send('分页验收：移除手动分页符')
  success();expect(marker).to_have_count(0)
  assert p.evaluate("calls.at(-1).context.blocks[0].layout.pageBreak && !JSON.stringify(calls.at(-1).context).includes('<!--')")
  result().get_by_role('button',name='撤销本次').click()
  expect(marker).to_be_visible()
  save();p.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
  if q('#studio-visual-button').get_attribute('aria-pressed')!='true':q('#studio-visual-button').click()
  if q('#studio-page-mode').get_attribute('aria-pressed')!='true':q('#studio-page-mode').click()
  expect(sheets).to_have_count(2)
  # Use the original manual remove control to prove that the generated mark
  # is no different from a hand-inserted page break.
  q('#studio-flow-mode').click()
  marker.get_by_role('button',name='删除分页符').click()
  expect(marker).to_have_count(0)
  assert '<!-- qy-page-break -->' not in save()
  assert not errs,errs
  print('PASS page boundary, no duplicate, identical flow/page content, remove and undo, save/reopen and original manual control',flush=True)
  browser.close();sys.exit(0)
 if personal_asset_test:
  def pick():
   q('#preview p').filter(has_text='选中图片放在本段之后').click(position={'x':32,'y':8})
   p.keyboard.press('Escape')
  def send(t):
   q('[data-ai-prompt]').fill('操作正文：'+t);q('[data-ai-send]').click()
  def choose(i):
   q('[data-studio-module="assets"]').click()
   q('#studio-insert-panel').get_by_role('button',name='图片',exact=True).click()
   q('[data-asset-tab="mine"]').click()
   q('[data-asset-choice="user:'+mock_assets[i]['id']+'"]').click()
   q('[data-asset-hand-to-ai]').click()
   expect(q('[data-ai-local-asset-label]')).to_contain_text(mock_assets[i]['name'])
  def save():
   q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
   return p.evaluate('markdown')
  pick();send('本机单图验收：插入选中的图片')
  expect(q('.studio-ai-turn').last).to_contain_text('明确选择一张图片')
  assert p.evaluate("fixtureAssetReads.length===0 && !calls[0].context.catalog.some(x=>x.kind==='localImage')")
  choose(1)
  q('[data-ai-local-asset-clear]').click()
  expect(q('[data-ai-local-asset]')).to_be_hidden()
  pick();send('本机单图验收：插入选中的图片')
  expect(q('.studio-ai-turn').last).to_contain_text('明确选择一张图片')
  assert p.evaluate("!calls.at(-1).context.catalog.some(x=>x.kind==='localImage')")
  choose(0)
  if w>=1000:p.screenshot(path=str(out/'本机单图_明确选择.png'),animations='disabled')
  q('[data-ai-settings]').click();q('[data-ai-profile]').select_option('cloud-id');q('#settings-close').click()
  pick()
  send('本机单图验收：在此段之后插入选中的图片')
  expect(q('.studio-ai-timeline').last.locator('summary')).to_contain_text('已更新正文',timeout=15000)
  expect(q('[data-ai-local-asset]')).to_be_hidden()
  sent=p.evaluate('calls[calls.length-1]')
  exported=json.dumps(sent,ensure_ascii=False)
  assert sent['profileId']=='cloud-id' and sent['context']['blocks'][0]['text']=='选中图片放在本段之后。'
  assert [x for x in sent['context']['catalog'] if x['kind']=='localImage']==[{'id':'chosen-local-image','label':'当前选中的本机图片','kind':'localImage'}]
  assert all(a['id'] not in exported and a['name'] not in exported and a['data'] not in exported for a in mock_assets)
  assert 'data:image' not in exported and '文末不要改。' not in exported
  doc=save()
  assert doc.index('选中图片放在本段之后。')<doc.index('![仅本地研讨')<doc.index('文末不要改。')
  assert '未授权的本机图片.png' not in doc and ']: data:image/' in doc
  image=q('#preview img')
  expect(image).to_have_count(1)
  if w>=1000:
   q('.studio-ai-timeline').last.locator('summary').click()
   q('.studio-ai-timeline').last.get_by_text('嵌入本机选中图片',exact=True).scroll_into_view_if_needed()
   q('#toast-region').evaluate("e=>e.replaceChildren()")
   p.screenshot(path=str(out/'本机单图_嵌入正文.png'),animations='disabled')
  q('.studio-ai-turn').last.get_by_role('button',name='撤销本次').click()
  expect(image).to_have_count(0)
  pick();send('本机单图验收：再插入选中的图片')
  expect(q('.studio-ai-turn').last).to_contain_text('明确选择一张图片')
  choose(0);pick();send('本机单图验收：插入选中的图片')
  expect(q('.studio-ai-timeline').last.locator('summary')).to_contain_text('已更新正文',timeout=15000)
  save();p.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
  expect(image).to_have_count(1)
  assert not errs,errs
  print('PASS UI selection and revoke, no selection reuse, only opaque handle reaches mock cloud, saved embed, undo, reload',flush=True)
  browser.close();sys.exit(0)
 if scene_insert_test:
  import re,base64
  def pick():
   q('#preview p').filter(has_text='放置素材锚点').click(position={'x':30,'y':8})
   p.keyboard.press('Escape')
  def send(t):
   q('[data-ai-prompt]').fill('操作正文：'+t);q('[data-ai-send]').click()
  def success():expect(q('.studio-ai-timeline').last.locator('summary')).to_contain_text('已更新正文',timeout=20000)
  def save():
   q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
   doc=p.evaluate('markdown')
   bound=[(ident,json.loads(base64.urlsafe_b64decode(v+'='*(-len(v)%4)))) for ident,v in re.findall(r'(?m)^\[(qy-studio-scene-[a-f0-9]{32})\]: #qy-studio-scene-v1-([A-Za-z0-9_-]+)$',doc)]
   assert '页尾不改。' in doc
   return doc,bound
  def menu(i):return q('#preview [data-scene-kind=whiteboard]').nth(i)
  pick();send('素材插入验收：未知素材')
  expect(q('.studio-ai-turn').last).to_contain_text('不是已登记')
  pick();send('素材插入验收：先别插入三步标准流程')
  expect(q('.studio-ai-turn').last).to_contain_text('这是普通聊天回复')
  assert p.evaluate('calls.at(-1).context===undefined')
  pick();send('素材插入验收：在这一段之前插入三步标准流程')
  success()
  assert p.evaluate("calls.at(-1).context.blocks.length===1 && calls.at(-1).context.catalog.find(a=>a.id==='editable-board-flow-3').kind==='whiteboard' && !JSON.stringify(calls.at(-1)).includes('页尾不改') && !JSON.stringify(calls.at(-1)).includes('data:image')")
  doc,recs=save();assert len(recs)==1
  assert doc.index('![白板快照]')<doc.index('放置素材锚点')
  assert recs[0][1]['kind']=='whiteboard' and len(recs[0][1]['source']['elements'])>4
  expect(menu(0)).to_be_visible()
  q('.studio-ai-turn').last.get_by_role('button',name='撤销本次').click()
  expect(menu(0)).to_have_count(0)
  assert len(save()[1])==0
  pick();send('素材插入验收：在这一段之前插入三步标准流程');success()
  pick();send('素材插入验收：在这一段之后插入鱼骨图');success()
  doc,recs=save();assert [x[1]['kind'] for x in recs]==['whiteboard','mindmap']
  assert doc.index(recs[0][1]['snapshot'])<doc.index('放置素材锚点')<doc.index(recs[1][1]['snapshot'])
  assert recs[1][1]['source']['layout']=='fishbone'
  if w>=1000:
   q('.studio-ai-timeline').last.locator('summary').click()
   q('.studio-ai-timeline').last.get_by_text('插入可编辑素材原件',exact=True).scroll_into_view_if_needed()
   q('#toast-region').evaluate("e=>e.replaceChildren()")
   p.screenshot(path=str(out/'AI原位插入_可编辑内置素材.png'),animations='disabled')
  q('#studio-page-mode').click();expect(q('#preview .studio-document-sheet').first).to_be_visible()
  expect(q('#preview [data-scene-kind]')).to_have_count(2)
  q('#studio-flow-mode').click();expect(q('#preview [data-scene-kind]')).to_have_count(2)
  menu(0).locator('..').locator('.studio-ai-edit-rich').click()
  send('素材插入验收：复制这张白板');success()
  _,copied=save();assert len(copied)==3 and copied[0][0]!=copied[1][0] and copied[0][1]==copied[1][1]
  p.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
  def scene_marks(white, mind, tail):
   q('#bookmark-button').click()
   assert q('#utility-modal .marker-row strong').all_text_contents()==[f'第 {white} 行',f'第 {mind} 行']
   q('#utility-close').click()
   q('#annotation-button').click()
   row=q('#utility-modal .marker-row')
   expect(row.locator('strong')).to_contain_text(f'第 {tail} 行')
   expect(row).to_contain_text('页尾不改。')
   expect(row).to_contain_text('只跟页尾正文')
   q('#utility-close').click()
  if marked_scene_test:
   if q('#studio-visual-button').get_attribute('aria-pressed')!='true':q('#studio-visual-button').click()
   scene_host=lambda kind,idx:q('#preview [data-scene-kind="'+kind+'"]').nth(idx).locator('..')
   wb=scene_host('whiteboard',1)
   mm=scene_host('mindmap',0)
   white_line=int(wb.get_attribute('data-qy-line'))
   mind_line=int(mm.get_attribute('data-qy-line'))
   for scene in [wb,mm]:
    # Move the document review anchor without activating image enlargement.
    scene.dispatch_event('click',{'button':0,'bubbles':True})
    p.keyboard.press('Control+Shift+b')
   expect(q('#bookmark-count')).to_have_text('2')
   q('#preview p').filter(has_text='页尾不改。').click(position={'x':26,'y':8})
   p.keyboard.press('Escape')
   q('#annotation-button').click()
   q('.annotation-composer textarea').fill('只跟页尾正文')
   q('.annotation-composer button').click()
   q('#utility-close').click()
   tail_before=p.evaluate('markdown').splitlines().index('页尾不改。')+1
   scene_marks(white_line,mind_line,tail_before)
  menu(1).click();expect(q('#whiteboard-host')).to_have_attribute('data-scene-ready','true',timeout=22000)
  bg=q('#studio-whiteboard-background');bg.evaluate("(e)=>{e.value='#e6f3e9';e.dispatchEvent(new Event('input',{bubbles:true}));}")
  q('#studio-whiteboard-insert').click();expect(q('#whiteboard-host')).to_be_hidden(timeout=15000)
  _,final=save()
  assert final[0]==copied[0] and final[1][1]['source']['appState']['viewBackgroundColor']=='#e6f3e9'
  if marked_scene_test:
   scene_marks(white_line,mind_line,tail_before)
   q('#preview [data-scene-kind=mindmap]').click()
   expect(q('#studio-mindmap-layout')).to_have_value('fishbone')
   p.once('dialog',lambda d:d.accept())
   q('#studio-mindmap-sample').click()
   expect(q('#mindmap-host')).to_contain_text('交付延期')
   q('#studio-mindmap-insert').click()
   expect(q('#mindmap-host')).to_be_hidden(timeout=15000)
   result,mapped=save()
   tail_after=result.splitlines().index('页尾不改。')+1
   assert tail_after!=tail_before and mapped[2][0]==final[2][0] and mapped[2][1]['source']['data']['text']=='交付延期'
   scene_marks(white_line,mind_line,tail_after)
   q('#studio-visual-undo').click()
   scene_marks(white_line,mind_line,tail_before)
   q('#studio-visual-redo').click()
   scene_marks(white_line,mind_line,tail_after)
   assert result==save()[0]
   print('PASS native whiteboard and resized mind-map source retain both scene bookmarks and later annotation across replacement, save, undo and redo',flush=True)
  assert not errs,errs
  if os.environ.get('QY_ROUNDTRIP_OUTPUT'):
   q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
   Path(os.environ['QY_ROUNDTRIP_OUTPUT']).write_text(p.evaluate('markdown'),encoding='utf-8')
  print('PASS exact authorized asset and anchor, blank negation guard, native export, undo, shared page/flow, independent duplicate and manual update',flush=True)
  browser.close();sys.exit(0)
 if layout_test:
  import re
  def graph(i):return q('#preview .qy-rich-block').nth(i)
  def send(text):
   q('[data-ai-prompt]').fill('操作正文：'+text);q('[data-ai-send]').click()
  def result():return q('.studio-ai-turn').last
  def success():expect(result().locator('summary')).to_contain_text('已更新正文')
  def save():
   q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
   d=p.evaluate('markdown');assert '页尾保持不动。' in d
   return d
  def pick():
   q('#preview p').filter(has_text='将此段提前').click(position={'x':23,'y':8})
   p.keyboard.press('Escape')
  pick()
  send('块版式验收：移动当前段落到保留段之前')
  success()
  d=save();assert d.index('将此段提前')<d.index('先保留这段')
  result().get_by_role('button',name='撤销本次').click()
  assert save()==fixture
  send('块版式验收：移动当前段落到保留段之前')
  success()
  graph(0).locator('.studio-ai-edit-rich').click()
  send('块版式验收：调整图表宽度到65%，靠右对齐')
  success()
  d=save();assert '#qy-studio-width-v1-65-right' in d
  if w>=1000:
   result().locator('summary').click()
   result().get_by_text('调整正文块版式',exact=True).scroll_into_view_if_needed()
   graph(0).evaluate("e=>e.scrollIntoView({block:'center'})")
   q('#toast-region').evaluate("e=>e.replaceChildren()")
   p.screenshot(path=str(out/'AI原位编辑_正文块版式.png'),animations='disabled')
  graph(0).locator('.studio-ai-edit-rich').click()
  send('块版式验收：复制这张图表')
  success()
  d=save()
  ids=re.findall(r'\[(qy-studio-width-[a-f0-9]{32})\]: #qy-studio-width-v1-65-right',d)
  assert len(ids)==2 and len(set(ids))==2 and len(re.findall(r'(?m)^~~~echarts$',d))==2
  q('#studio-page-mode').click()
  expect(q('#preview .studio-document-sheet').first).to_be_visible()
  expect(q('#preview .qy-rich-block')).to_have_count(2)
  q('#studio-flow-mode').click()
  p.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
  graph(1).locator('.studio-edit-rich').click()
  preview=q('.studio-example-preview')
  expect(preview).to_contain_text('周报完成量',timeout=16000)
  preview.get_by_text('周报完成量',exact=True).dblclick()
  field=q('input[aria-label="在图上编辑文字"]')
  expect(field).to_be_visible();field.fill('副本复核');field.press('Enter')
  expect(preview).to_contain_text('副本复核')
  q('[data-example-insert]').click()
  d=save()
  charts=[json.loads(x) for x in re.findall(r'(?ms)^~~~echarts\n(.*?)\n^~~~$',d)]
  assert charts[0]==base_chart and charts[1]['title']['text']=='副本复核'
  assert not errs,errs
  print('PASS authorized block moves, precise alignment, independent duplicate, shared page/flow, undo/save/reopen/manual edit',flush=True)
  browser.close();sys.exit(0)
 if structure_test:
  import re
  def graph(i):return q('#preview .qy-rich-block').nth(i)
  def send(i,text):
   graph(i).locator('.studio-ai-edit-rich').click()
   q('[data-ai-prompt]').fill('操作正文：'+text);q('[data-ai-send]').click()
  def result():return q('.studio-ai-turn').last
  def success():expect(result().locator('summary')).to_contain_text('已更新正文')
  def save():
   q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
   doc=p.evaluate('markdown');assert '文末继续保留。' in doc
   return [json.loads(x) for x in re.findall(r'(?ms)^~~~echarts\n(.*?)\n^~~~$',doc)]
  def image(name,i):
   result().locator('summary').click()
   result().get_by_text('编辑原件属性',exact=True).scroll_into_view_if_needed()
   graph(i).evaluate("e=>e.scrollIntoView({block:'center'})")
   q('#toast-region').evaluate("e=>e.replaceChildren()")
   p.screenshot(path=str(out/name),animations='disabled')
  if structure_data_segment_test:
   send(1,'数据结构验收：分组图改标题为 2026 交付记录，新增交付复核：通过24，借用标题年')
   expect(result().locator('summary')).to_contain_text('未能完成')
   expect(result()).to_contain_text('不会补造')
   assert save()==structures
   send(1,'数据结构验收：分组图改标题为 2026 交付记录，新增交付复核：通过24，待确认0，明确实际零值')
   success()
   updated=save()
   assert updated[1]['title']['text']=='2026 交付记录'
   assert [s['data'][-1] for s in updated[1]['series']]==[24,0]
   assert updated[0]==bar and updated[2:]==structures[2:]
   result().get_by_role('button',name='撤销本次').click()
   assert save()==structures and not errs,errs
   print('PASS title number cannot supply missing chart data; legitimate new zero works, atomic rollback and undo',flush=True)
   browser.close();sys.exit(0)
  if structure_title_test:
   subtitle_instruction='，副标题为新说明' if structure_subtitle_test else ''
   send(1,'数据结构验收：分组图改标题为分组图交付记录，新增交付复核，通过24，待确认7'+subtitle_instruction)
   success()
   edited=save()
   assert edited[1]['title']['text']=='分组图交付记录'
   if structure_subtitle_test:assert edited[1]['title']['subtext']=='新说明'
   assert edited[1]['xAxis']['data'][-1]=='交付复核'
   assert [x['data'] for x in edited[1]['series']]==[x['data']+[v] for x,v in zip(bar['series'],[24,7])]
   assert edited[0]==bar and edited[2:]==structures[2:]
   if structure_chart_header_test:
    plot=graph(1).locator('.qy-chart-canvas svg')
    heading=plot.get_by_text('分组图交付记录',exact=True)
    legend=plot.get_by_text('通过',exact=True)
    expect(heading).to_be_visible()
    expect(legend).to_be_visible()
    above,below=heading.bounding_box(),legend.bounding_box()
    image('AI改图后_标题和图例对齐.png',1)
    assert above['y']+above['height']+3<=below['y'],(above,below,w)
    print('PASS actual SVG title and legend have distinct vertical bands after chart edits',w,flush=True)
    browser.close();sys.exit(0)
   if w>=1000:image('AI一轮改标题和新增分类.png',1)
   result().get_by_role('button',name='撤销本次').click()
   assert save()==structures
   send(1,'数据结构验收：分组图改标题为分组图交付记录，新增交付复核，通过24')
   expect(result().locator('summary')).to_contain_text('未能完成')
   expect(result()).to_contain_text('不会补造')
   assert save()==structures
   send(1,'数据结构验收：分组图改标题，新增交付复核，通过24，待确认7，单点混合')
   expect(result().locator('summary')).to_contain_text('未能完成')
   expect(result()).to_contain_text('请单独发送')
   assert save()==structures and not errs,errs
   print('PASS title and category addition are atomic; invalid data and mixed positional edits change nothing, one undo restores both',flush=True)
   browser.close();sys.exit(0)
  send(1,'数据结构验收：分组图新增交付复核，通过24')
  expect(result()).to_contain_text('不会补造')
  assert save()==structures
  send(1,'数据结构验收：分组图删掉第二个分类，新增交付复核：通过24，待确认7')
  success()
  assert p.evaluate("calls.at(-1).context.blocks.length===1 && calls.at(-1).context.blocks[0].component.structure==='categories' && !JSON.stringify(calls.at(-1).context).includes('文末继续保留')")
  d=save();assert d[0]==bar
  assert d[1]['xAxis']['data']==['规则检查','链路检查','配置核验','交付复核']
  assert [x['data'] for x in d[1]['series']]==[[72,91,79,24],[18,6,14,7]]
  if w>=1000:image('AI原位编辑_分组图分类增删.png',1)
  result().get_by_role('button',name='撤销本次').click()
  assert save()==structures
  send(1,'数据结构验收：分组图删掉第二个分类，新增交付复核：通过24，待确认7')
  success()
  send(2,'数据结构验收：树图右分支改名，再新增补证据')
  success()
  tree_saved=save()[2]
  assert [[i['name'] for i in x['children']] for x in tree_saved['series'][0]['data'][0]['children']]==[['同名'],['右侧复核','补证据']]
  if w>=1000:image('AI原位编辑_树图分支新增.png',2)
  send(3,'数据结构验收：饼图删除其他切片，新增外部素材切片，16')
  success()
  assert save()[3]['series'][0]['data'][-1]=={'name':'外部素材','value':16}
  send(4,'数据结构验收：热力图删除第1列，再新增一列补录，甲6，乙7')
  success()
  d=save()
  assert d[4]['xAxis']['data']==['二列','补录列'] and d[4]['series'][0]['data']==[[0,0,5],[1,0,6],[0,1,8],[1,1,7]]
  if w>=1000:image('AI原位编辑_热力图整列更新.png',4)
  p.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
  expect(graph(1).locator('.qy-chart-canvas svg').first).to_be_visible(timeout=14000)
  graph(1).locator('.studio-edit-rich').click()
  expect(q('.studio-example-preview svg').first).to_be_visible(timeout=14000)
  internal=q('.studio-example-config textarea[aria-label="内部图表数据"]')
  current=json.loads(internal.input_value())
  assert current['xAxis']['data'][-1]=='交付复核' and current['series'][1]['data'][-1]==7
  q('.studio-example-preview').get_by_text('交付复核',exact=True).dblclick()
  field=q('input[aria-label="在图上编辑文字"]')
  expect(field).to_be_visible()
  field.fill('手动终检');field.press('Enter')
  expect(q('.studio-example-preview')).to_contain_text('手动终检')
  q('[data-example-insert]').click()
  committed=save()
  assert committed[1]['xAxis']['data'][-1]=='手动终检' and committed[1]['series'][1]['data'][-1]==7
  assert committed[0]==bar and not errs,errs
  print('PASS chart structural edits with supplied data only, duplicate categories, aligned series and cells, same-name hierarchy leaves, undo/save/reopen/manual editor',flush=True)
  browser.close();sys.exit(0)
 if extra_test:
  import re
  def diagram(i):return q('#preview .mermaid-diagram').nth(i)
  def edit(i,text):
   diagram(i).locator('.studio-ai-edit-rich').click()
   q('[data-ai-prompt]').fill('操作正文：'+text);q('[data-ai-send]').click()
  def success():expect(q('.studio-ai-timeline').last.locator('summary')).to_contain_text('已更新正文',timeout=16000)
  def save():
   q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
   doc=p.evaluate('markdown');assert '文末保持不动。' in doc
   return re.findall(r'(?ms)^~~~mermaid\n(.*?)\n^~~~$',doc)
  def image(name):
   q('.studio-ai-timeline').last.locator('summary').click()
   q('.studio-ai-timeline').last.get_by_text('编辑原件属性',exact=True).scroll_into_view_if_needed()
   q('#toast-region').evaluate("e=>e.replaceChildren()")
   p.screenshot(path=str(out/name),animations='disabled')
  edit(1,'进阶图验收：甘特图成环')
  expect(q('.studio-ai-turn').last).to_contain_text('不能成环')
  expect(diagram(1)).not_to_contain_text('二期数据复核')
  edit(1,'进阶图验收：第二张甘特图的二期复核延长到四天，追加实测')
  success()
  expect(diagram(1)).to_contain_text('二期数据复核',timeout=14000)
  expect(diagram(1)).to_contain_text('Windows 实测')
  expect(diagram(0)).not_to_contain_text('二期数据复核')
  assert p.evaluate("calls.at(-1).context.blocks.length===1 && calls.at(-1).context.blocks[0].component.kind==='gantt' && !JSON.stringify(calls.at(-1).context).includes('文末保持不动')")
  if w>=1000:image('AI原位编辑_甘特图.png')
  q('.studio-ai-turn').last.get_by_role('button',name='撤销本次').click()
  expect(diagram(1)).not_to_contain_text('Windows 实测')
  edit(1,'进阶图验收：甘特图二期调整')
  success()
  g=save()
  assert g[0]==originals[0] and g[2:]==originals[2:]
  assert 'audit, after a1, 4d' in g[1] and 'win, after audit, 1d' in g[1] and 'a3, after audit, 1d' in g[1]
  edit(3,'进阶图验收：第二张 ER 图的 ASSET 改成 MEDIA，加唯一字段')
  success()
  expect(diagram(3)).to_contain_text('storageKey')
  expect(diagram(2)).not_to_contain_text('storageKey')
  if w>=1000:image('AI原位编辑_ER图.png')
  e=save()
  assert e[2]==originals[2]
  assert 'DOCUMENT ||--o{ MEDIA : contains' in e[3] and 'string storageKey UK' in e[3] and 'DOCUMENT ||--o{ SNAPSHOT : versions' in e[3]
  edit(4,'进阶图验收：类图重命名')
  success()
  expect(diagram(4)).to_contain_text('MediaStore')
  edit(5,'进阶图验收：时间线更新事件')
  success()
  expect(diagram(5)).to_contain_text('离线同步')
  f=save();assert 'MarkdownDocument *-- MediaStore' in f[4] and '离线同步' in f[5]
  p.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
  expect(diagram(1)).to_contain_text('Windows 实测',timeout=18000)
  expect(diagram(3)).to_contain_text('storageKey')
  diagram(1).locator('.studio-edit-rich').click()
  preview=q('.studio-example-preview')
  expect(preview).to_contain_text('二期数据复核',timeout=16000)
  preview.get_by_text('二期数据复核',exact=True).dblclick()
  field=q('input[aria-label="在图上编辑文字"]')
  expect(field).to_be_visible()
  field.fill('人工终检');field.press('Enter')
  expect(preview).to_contain_text('人工终检')
  assert not errs,errs
  print('PASS scoped Gantt, rejection of dependency cycles, ER references, class and timeline, undo, reopening and manual continuation',flush=True)
  browser.close();sys.exit(0)
 if flow_test:
  def flow_at(i):return q('#preview .mermaid-diagram').nth(i)
  def send(text):
   flow_at(1).locator('.studio-ai-edit-rich').click()
   q('[data-ai-prompt]').fill('操作正文：'+text);q('[data-ai-send]').click()
  send('流程图验收：越界修改')
  expect(q('.studio-ai-turn').last).to_contain_text('指定对象')
  expect(flow_at(1)).not_to_contain_text('人工审核')
  send('流程图验收：改第二张中的第二个同名节点，补材料不足分支')
  expect(q('.studio-ai-timeline').last.locator('summary')).to_contain_text('已更新正文')
  expect(flow_at(1)).to_contain_text('人工审核')
  expect(flow_at(1)).to_contain_text('补充材料')
  expect(flow_at(0)).not_to_contain_text('人工审核')
  q('.studio-ai-timeline').last.locator('summary').click()
  q('.studio-ai-timeline').last.get_by_text('编辑原件属性',exact=True).scroll_into_view_if_needed()
  q('#toast-region').evaluate("e=>e.replaceChildren()")
  if w>=1000:p.screenshot(path=str(out/'AI原位编辑_流程图.png'),animations='disabled')
  q('.studio-ai-turn').last.get_by_role('button',name='撤销本次').click()
  expect(flow_at(1)).not_to_contain_text('人工审核')
  send('流程图验收：改第二张中的第二个同名节点，补材料不足分支')
  expect(q('.studio-ai-timeline').last.locator('summary')).to_contain_text('已更新正文')
  q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
  assert p.evaluate("(flow)=>markdown.includes(flow) && markdown.includes('flowchart LR') && markdown.includes('B -.->|材料不足| D') && markdown.includes('保留字句')",flow)
  p.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
  expect(flow_at(1)).to_contain_text('人工审核')
  flow_at(1).locator('.studio-edit-rich').click()
  preview=q('.studio-example-preview')
  expect(preview).to_contain_text('人工审核')
  preview.get_by_text('人工审核',exact=True).dblclick()
  field=q('input[aria-label="在图上编辑文字"]');expect(field).to_be_visible();field.fill('手动修改');field.press('Enter')
  expect(preview).to_contain_text('手动修改')
  assert not errs,errs
  print('PASS two flow diagrams, exact source, undo, save/reopen and inline manual change',flush=True)
  browser.close();sys.exit(0)
 if whiteboard_test:
  import re
  def edit_ai(text):
   q('#preview .studio-ai-edit-rich').nth(1).click()
   expect(q('[data-ai-prompt]')).to_be_visible()
   q('[data-ai-prompt]').fill('操作正文：'+text);q('[data-ai-send]').click()
  def save():
   q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
   doc=p.evaluate('markdown')
   records=[(ident,json.loads(base64.urlsafe_b64decode(v+'='*(-len(v)%4)))) for ident,v in re.findall(r'(?m)^\[(qy-studio-scene-[a-f0-9]{32})\]: #qy-studio-scene-v1-([A-Za-z0-9_-]+)$',doc)]
   assert len(records)==2 and '邻段不变。' in doc
   return doc,records
  imgs=q('#preview img[alt="白板快照"]')
  expect(imgs).to_have_count(2)
  if group_test:
   def success():expect(q('.studio-ai-timeline').last.locator('summary')).to_contain_text('已更新正文',timeout=22000)
   def records():
    before,items=save()
    return items
   initial=records()
   edit_ai('编组验收：新增两个编组，建立组内和跨组箭头')
   success()
   initial_groups=records()
   assert initial_groups[0]==initial[0]
   e=initial_groups[1][1]['source']['elements']
   g1=e[0]['groupIds'][0];g2=e[3]['groupIds'][0]
   assert g1!=g2 and e[1]['groupIds']==[g1] and e[4]['groupIds']==[g2]
   assert e[5]['groupIds']==[g1] and not e[6]['groupIds']
   assert e[6]['startBinding']['elementId']=='shapeB' and e[6]['endBinding']['elementId']=='reviewA'
   edit_ai('编组验收：整体移动第一组，保持跨组箭头')
   success()
   moved=records()
   el=moved[1][1]['source']['elements']
   assert (el[0]['x'],el[0]['y'])==(48,110) and (el[1]['x'],el[1]['y'])==(68,127)
   assert el[3]==e[3] and el[4]==e[4] and el[5]['points']==e[5]['points']
   assert el[6]['points']!=e[6]['points'] and el[6]['endBinding']==e[6]['endBinding']
   if w>=1000:
    q('.studio-ai-timeline').last.locator('summary').click()
    q('.studio-ai-timeline').last.get_by_text('编辑原件属性',exact=True).scroll_into_view_if_needed()
    imgs.nth(1).evaluate("e=>e.scrollIntoView({block:'center'})")
    q('#toast-region').evaluate("e=>e.replaceChildren()")
    p.screenshot(path=str(out/'AI原位编辑_白板编组与跨组连线.png'),animations='disabled')
   q('.studio-ai-turn').last.get_by_role('button',name='撤销本次').click()
   assert records()==initial_groups
   edit_ai('编组验收：整体移动第一组，保持跨组箭头');success()
   edit_ai('编组验收：取消编组第一组');success()
   final=records();e2=final[1][1]['source']['elements']
   assert all(not e2[i]['groupIds'] for i in [0,1,2,5]) and e2[3]['groupIds']==[g2]
   assert e2[6]['startBinding']==el[6]['startBinding'] and e2[6]['points']==el[6]['points']
   p.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
   q('#preview [data-scene-kind=whiteboard]').nth(1).click()
   expect(q('#whiteboard-host')).to_have_attribute('data-scene-ready','true',timeout=22000)
   bg=q('#studio-whiteboard-background');bg.evaluate("(e)=>{e.value='#e6f3e9';e.dispatchEvent(new Event('input',{bubbles:true}));}")
   q('#studio-whiteboard-insert').click()
   expect(q('#whiteboard-host')).to_be_hidden(timeout=16000)
   upgraded=records()
   assert upgraded[0]==initial[0] and upgraded[1][1]['source']['appState']['viewBackgroundColor']=='#e6f3e9'
   assert not errs,errs
   print('PASS native whiteboard group identity, labels, internal/cross-group connectors, undo, ungroup and continuation after reopen',flush=True)
   browser.close();sys.exit(0)
  old_src=imgs.nth(1).get_attribute('src')
  edit_ai('白板验收：故意越界')
  expect(q('.studio-ai-turn').last).to_contain_text('白板对象')
  assert imgs.nth(1).get_attribute('src')==old_src
  edit_ai('白板验收：改第二张标题、调整背景、移动椭圆、新增结果和连线')
  expect(q('.studio-ai-timeline').last.locator('summary')).to_contain_text('已更新正文',timeout=20000)
  expect(imgs.nth(1)).not_to_have_attribute('src',old_src)
  assert imgs.nth(0).get_attribute('src')==old_src
  first_src=imgs.nth(1).get_attribute('src')
  q('.studio-ai-turn').last.get_by_role('button',name='撤销本次').click()
  expect(imgs.nth(1)).to_have_attribute('src',old_src)
  edit_ai('白板验收：改第二张标题、调整背景、移动椭圆、新增结果和连线')
  expect(q('.studio-ai-timeline').last.locator('summary')).to_contain_text('已更新正文',timeout=16000)
  if w>=1000:
   q('.studio-ai-timeline').last.locator('summary').click()
   q('.studio-ai-timeline').last.get_by_text('编辑原件属性',exact=True).scroll_into_view_if_needed()
   q('#toast-region').evaluate("e=>e.replaceChildren()")
   p.screenshot(path=str(out/'AI原位编辑_原生白板.png'),animations='disabled')
  doc,records=save()
  assert records[0][1]['source']['appState']['viewBackgroundColor']=='#ffffff'
  state=records[1][1]['source']
  assert state['appState']['viewBackgroundColor']=='#fff1ba'
  assert state['elements'][1]['originalText']=='开始复核' and state['elements'][2]['y']==95
  arrow=state['elements'][-1];assert arrow['startBinding']['elementId']=='shapeA' and arrow['endBinding']['elementId']==state['elements'][3]['id']
  assert records[1][1]['snapshot']!=records[0][1]['snapshot']
  assert records[1][1]['snapshot'].split('][')[1][:-1]+']: data:image/' in doc
  assert p.evaluate("calls[0].context.blocks.length===1 && !JSON.stringify(calls[0].context).includes('qy-image') && !JSON.stringify(calls[0].context).includes('data:image')")
  p.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
  q('#preview [data-scene-kind=whiteboard]').nth(1).click()
  expect(q('#whiteboard-host')).to_have_attribute('data-scene-ready','true',timeout=22000)
  bg=q('#studio-whiteboard-background');expect(bg).to_have_value('#fff1ba')
  bg.evaluate("(e)=>{e.value='#e6f3e9';e.dispatchEvent(new Event('input',{bubbles:true}));}")
  q('#studio-whiteboard-insert').click()
  expect(q('#whiteboard-host')).to_be_hidden(timeout=16000)
  _,updated=save()
  assert updated[0]==records[0] and updated[1][1]['source']['appState']['viewBackgroundColor']=='#e6f3e9'
  assert not errs,errs
  print('PASS native board independent scene, connected arrow, new embedded snapshot, undo, save/reopen and manual update',flush=True)
  browser.close();sys.exit(0)
 if mindmap_test:
  import re,base64
  def click_target():q('#preview .qy-rich-block').nth(1).locator('.studio-ai-edit-rich').click()
  def send(text):
   q('[data-ai-prompt]').fill('操作正文：'+text);q('[data-ai-send]').click()
  def success():expect(q('.studio-ai-timeline').last.locator('summary')).to_contain_text('已更新正文')
  def saved():
   q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
   doc=p.evaluate('markdown');assert '保留这里的正文。' in doc
   result=[(id,value,json.loads(base64.urlsafe_b64decode(value+'='*(-len(value)%4)))) for id,value in re.findall(r'(?m)^\[(qy-studio-scene-[a-f0-9]{32})\]: #qy-studio-scene-v1-([A-Za-z0-9_-]+)$',doc)]
   assert len(result)==2,doc
   return result
  before=saved()
  click_target();send('导图验收：只改第二张，换鱼骨图，改验收分支里的名称，加一个节点并移到验收分支')
  success()
  assert p.evaluate("calls[0].context.blocks.length===1 && calls[0].context.blocks[0].component.kind==='mindmap' && !JSON.stringify(calls[0].context).includes('qy-studio-scene-v1')")
  finish=saved()
  assert finish[0]==before[0] and finish[1][0]==before[1][0]
  obj=finish[1][2]['source'];assert obj['layout']=='fishbone'
  assert obj['children'][0]['children'][0]['data']['text']=='共同主题'
  assert [n['data']['text'] for n in obj['children'][1]['children']]==['复查审批','补证据']
  if w>=1000:
   q('.studio-ai-timeline').last.locator('summary').click()
   q('.studio-ai-timeline').last.get_by_text('编辑原件属性',exact=True).scroll_into_view_if_needed()
   q('#toast-region').evaluate("e=>e.replaceChildren()")
   p.screenshot(path=str(out/'AI原位编辑_原生鱼骨图.png'),animations='disabled')
  click_target();send('导图验收：删除末级节点补证据')
  success()
  q('.studio-ai-turn').last.get_by_role('button',name='撤销本次').click()
  assert saved()==finish
  p.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
  q('#preview [data-scene-kind=mindmap]').nth(1).click()
  expect(q('#mindmap-host')).to_contain_text('复查审批')
  expect(q('#mindmap-host')).to_contain_text('补证据')
  expect(q('#studio-mindmap-layout')).to_have_value('fishbone')
  q('#studio-mindmap-layout').select_option('timeline')
  q('#studio-mindmap-insert').click()
  expect(q('#mindmap-host')).to_be_hidden(timeout=13000)
  after=saved();assert after[1][2]['source']['layout']=='timeline' and after[0]==before[0]
  assert not errs,errs
  print('PASS original mindmap with duplicate objects, hierarchy, layout, delete/undo, persisted binding and manual layout continuation',flush=True)
  browser.close();sys.exit(0)
 if components_test:
  import re
  def send(text):
   q('[data-ai-prompt]').fill('操作正文：'+text);q('[data-ai-send]').click()
  def turn():return q('.studio-ai-turn').last
  def mermaid(i):return q('#preview .mermaid-diagram').nth(i)
  def pick(selector):
   q(selector).locator('.studio-ai-edit-rich').click()
   expect(q('[data-ai-prompt]')).to_be_visible()
  def success():expect(turn().locator('summary')).to_contain_text('已更新正文')
  def undo():turn().get_by_role('button',name='撤销本次').click()
  def save():
   q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
   current=p.evaluate('markdown')
   assert '保留这里的正文。' in current
   return [(kind,src) for kind,src in re.findall(r'(?ms)^~~~([\w-]+)\n(.*?)\n^~~~$',current)]
  expect(mermaid(1).locator('svg')).to_be_visible(timeout=14000)
  pick('#preview .mermaid-diagram >> nth=1')
  send('组件验收：改第二个分支，并增设一个缓存参与者和消息')
  success()
  expect(mermaid(0)).not_to_contain_text('返回明确原因')
  expect(mermaid(1)).to_contain_text('返回明确原因')
  assert p.evaluate("calls[0].context.blocks.length===1 && calls[0].context.blocks[0].component.objects.find(o=>o.id==='m2').label.includes('回退') && !JSON.stringify(calls[0].context).includes('sequenceDiagram')")
  if w>=1000:
   q('.studio-ai-timeline').last.locator('summary').click()
   q('.studio-ai-timeline').last.get_by_text('编辑原件属性',exact=True).scroll_into_view_if_needed()
   q('#toast-region').evaluate("e=>e.replaceChildren()")
   p.screenshot(path=str(out/'AI原位编辑_同名时序消息.png'),animations='disabled')
  undo()
  expect(mermaid(1)).not_to_contain_text('返回明确原因')
  pick('#preview .mermaid-diagram >> nth=1')
  send('组件验收：分支越界')
  expect(turn()).to_contain_text('指定对象')
  expect(mermaid(1)).not_to_contain_text('返回明确原因')
  pick('#preview .mermaid-diagram >> nth=1')
  send('组件验收：改第二个分支，并增设一个缓存参与者和消息')
  success()
  sequence=save()
  assert sequence[0]==('mermaid',pristine[0])
  assert 'A->>B: 处理返回' in sequence[1][1] and 'A-->>B: 返回明确原因\n   B->>C: 读取缓存' in sequence[1][1]
  assert 'participant A as 用户端' in sequence[1][1] and 'participant C as 缓存' in sequence[1][1]
  assert [src for _,src in sequence[2:]]==pristine[2:]
  pick('#preview .qy-rich-block >> nth=0')
  send('组件验收：修改柱图待确认的第一项数值为 27 与颜色，并堆叠')
  success()
  chart=json.loads(save()[2][1])
  prev=json.loads(pristine[2])
  assert chart['series'][0]['data']==prev['series'][0]['data']
  assert chart['series'][1]['data']==[{'value':27,'itemStyle':{'color':'#a34757'}},10,6,14]
  assert chart['series'][0]['stack']==chart['series'][1]['stack'] and chart['xAxis']==prev['xAxis']
  if w>=1000:
   q('.studio-ai-timeline').last.locator('summary').click()
   q('.studio-ai-timeline').last.get_by_text('编辑原件属性',exact=True).scroll_into_view_if_needed()
   q('#toast-region').evaluate("e=>e.replaceChildren()")
   p.screenshot(path=str(out/'AI原位编辑_数据与图形.png'),animations='disabled')
  pick('#preview .qy-rich-block >> nth=1')
  send('组件验收：指标越界，把显示值改为 16.5，进度设成 101')
  expect(turn()).to_contain_text('进度应为 0–100')
  assert save()[3][1]==pristine[3]
  pick('#preview .qy-rich-block >> nth=1')
  send('组件验收：更新指标值到 16.5 并调整布局')
  success()
  dash=json.loads(save()[3][1]);assert dash['metrics'][1]['value']==16.5 and dash['metrics'][1]['detail']=='人工修订' and dash['presentation']=='list'
  assert dash['metrics'][0]==json.loads(pristine[3])['metrics'][0]
  pick('#preview .qy-rich-block >> nth=2')
  send('组件验收：改计算器默认输入到 50')
  success()
  calc=json.loads(save()[4][1]);assert calc['inputs'][0]['value']==50 and calc['outputs']==json.loads(pristine[4])['outputs']
  p.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
  expect(mermaid(1)).to_contain_text('返回明确原因',timeout=14000)
  expect(mermaid(0)).not_to_contain_text('返回明确原因')
  mermaid(1).locator('.studio-edit-rich').click()
  preview=q('.studio-example-preview')
  expect(preview).to_contain_text('返回明确原因',timeout=14000)
  preview.get_by_text('返回明确原因',exact=True).dblclick()
  field=q('input[aria-label="在图上编辑文字"]')
  expect(field).to_be_visible()
  field.fill('人工复核通过');field.press('Enter')
  expect(preview).to_contain_text('人工复核通过')
  expect(preview.get_by_text('处理返回',exact=True)).to_be_visible()
  assert not errs,errs
  print('PASS same-named branches, isolation and atomic undo; exact point, palette/layout, dashboard, calculator, save/reopen and manual continuation',flush=True)
  browser.close();sys.exit(0)
 if svg_test:
  send_button=q('[data-ai-send]')
  def submit(text):
   q('[data-ai-prompt]').fill('操作正文：'+text);send_button.click()
  def result():return q('.studio-ai-turn').last
  image='#preview img[alt="SVG 矢量图"]'
  decode="el=>new DOMParser().parseFromString(decodeURIComponent(el.getAttribute('src').split(',')[1]),'image/svg+xml').documentElement"
  def query(js):
   return q(image).evaluate("(el)=>{const e=("+decode+")(el);return ("+js+")(e)}")
  def wait_svg(js):
   p.wait_for_function("()=>{const el=document.querySelector("+json.dumps(image)+");return el&&("+js+")(("+decode+")(el));}")
  def has_cache(yes=True):wait_svg("e=>e.textContent.includes('缓存节点')==="+str(yes).lower())
  def pick():
   q('#preview .studio-ai-edit-rich').click()
   expect(q('[data-ai-prompt]')).to_be_visible()
  def save():
   q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
  def state():
   return query("e=>[...e.querySelectorAll('[data-studio-node]')].map(n=>[n.getAttribute('data-studio-node'),n.getAttribute('transform'),n.textContent.trim()])")
  def path_count():return query("e=>e.querySelectorAll('path[data-studio-from]').length")
  def wait_paths(n):wait_svg("e=>e.querySelectorAll('path[data-studio-from]').length==="+str(n))
  def geometry():
   return query("e=>Object.fromEntries([...e.querySelectorAll('path[data-studio-from]')].map(p=>[p.getAttribute('data-studio-from')+'>'+p.getAttribute('data-studio-to'),p.getAttribute('d')]))")
  q('[data-studio-module="ai"]').click()
  expect(q('#studio-insert-panel')).to_be_hidden()
  pick();expect(q('#studio-insert-panel')).to_be_visible();original=state()
  edges=path_count()
  paths=geometry()
  if w>=1000:p.screenshot(path=str(out/'架构图_修改前.png'),animations='disabled')
  submit('图形验收：将 Markdown 文档改名为文档输入，新增缓存并移到右上角，然后连起来')
  expect(result()).to_contain_text('模型返回图形修改计划')
  has_cache()
  assert p.evaluate("calls[0].context.blocks.length===1 && calls[0].context.blocks[0].diagram.objects.some(n=>n.labels[0]==='Markdown 文档') && !JSON.stringify(calls[0]).includes('<svg') && !JSON.stringify(calls[0]).includes('下一段')")
  now=state()
  assert len(now)==len(original)+1 and now[-1][1]=='translate(24 18)' and '文档输入' in now[0][2],now
  new_node=now[-1][0]
  after_paths=geometry()
  assert 'arch-0>'+new_node in after_paths
  assert len(after_paths)==len(paths)+1 and all(after_paths[k]==v for k,v in paths.items() if not k.startswith("arch-0>"))
  q('.studio-ai-timeline').last.locator('summary').click()
  expect(q('.studio-ai-timeline').last).to_contain_text('添加节点')
  expect(q('.studio-ai-timeline').last).to_contain_text('移动')
  expect(q('.studio-ai-timeline').last).to_contain_text('连接')
  q('#toast-region').evaluate("e=>e.replaceChildren()")
  q('.studio-ai-timeline').last.get_by_text('编辑原图对象',exact=True).scroll_into_view_if_needed()
  if w>=1000:p.screenshot(path=str(out/'架构图_AI原位编辑.png'),animations='disabled')
  result().get_by_role('button',name='撤销本次').click()
  has_cache(False);assert state()==original
  pick()
  submit('图形验收，越界')
  expect(result()).to_contain_text('移出画布')
  assert state()==original and path_count()==edges
  pick()
  submit('图形验收：添加一个缓存节点，并连起来')
  has_cache();committed=state()
  pick()
  submit('图形验收：只看看缓存')
  expect(result()).to_contain_text('没有明确授权')
  assert state()==committed
  pick();submit('图形验收：断开连线，文档输入到缓存')
  wait_paths(edges)
  result().get_by_role('button',name='撤销本次').click()
  wait_paths(edges+1)
  pick();submit('图形验收：删除缓存节点')
  has_cache(False)
  wait_paths(edges)
  result().get_by_role('button',name='撤销本次').click()
  has_cache()
  q('#studio-page-mode').click()
  expect(q('#preview .studio-document-sheet').first).to_be_visible()
  has_cache()
  q('#studio-flow-mode').click()
  has_cache()
  save()
  assert p.evaluate("markdown.includes('保留原文。') && markdown.includes('下一段不修改。') && (markdown.match(/~~~svg/g)||[]).length===1 && markdown.includes('缓存节点')")
  p.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
  has_cache()
  q('#preview .studio-edit-rich').click()
  expect(q('.studio-example-preview svg.studio-visual-inline-svg')).to_contain_text('缓存节点',timeout=14000)
  assert not errs,errs
  print('PASS SVG object operations, namespace-only host rendering, scoped disclosure, no partial change, explicit removal, undo, page/flow, save/reopen',flush=True)
  browser.close();sys.exit(0)
 assert q('.studio-ai-chat-head').evaluate("e=>e.children.length===2 && e.querySelectorAll('button').length===1")
 assert not q('.studio-ai-card').locator('[data-ai-profile], [data-ai-profile-form], [data-ai-destination], [data-ai-key]').count()
 assert not q('#studio-insert-panel > header').count()
 expect(q('[data-ai-target]')).not_to_contain_text('正在读取')
 prompt=q('[data-ai-prompt]');prompt.fill('这条草稿不应丢')
 gear.click()
 expect(q('#settings-modal')).to_be_visible()
 expect(q('#settings-ai-tab')).to_have_attribute('aria-pressed','true')
 expect(q('#settings-general-pane')).to_be_hidden()
 expect(q('[data-ai-profile]')).to_have_value('local-id')
 q('[data-ai-preset]').select_option('modelscope')
 expect(q('[data-ai-url]')).to_have_value('https://api-inference.modelscope.cn/v1')
 expect(q('[data-ai-network]')).to_have_text('网络 · 跟随系统')
 assert q('[data-ai-proxy-mode], [data-ai-proxy]').count()==0
 q('[data-ai-key]').fill('AB中文')
 expect(q('[data-ai-key-mask]')).to_have_text('********')
 expect(q('[data-ai-key-note]')).to_contain_text('8 字节')
 q('[data-ai-suggest]').click();expect(q('[data-ai-model]')).to_have_value('Qwen/Qwen3.8-27B')
 q('[data-ai-key]').fill('test-draft-only')
 expect(q('[data-ai-key-mask]')).to_have_text('***************')
 assert q('[data-ai-key]').get_attribute('type')=='password'
 q('[data-ai-discover]').click()
 expect(q('[data-ai-choice]')).to_be_visible()
 q('[data-ai-choice]').select_option('deepseek-ai/DeepSeek-V3.2')
 expect(q('[data-ai-model]')).to_have_value('deepseek-ai/DeepSeek-V3.2')
 assert p.evaluate("discoveries[0].usingDraft && discoveries[0].proxy===undefined && calls.length===0")
 if w>=1000:
  p.screenshot(path=str(out/'轻阅Studio_模型列表.png'),animations='disabled')
 q('[data-ai-preset]').select_option('openai')
 expect(q('[data-ai-choice]')).to_be_hidden();expect(q('[data-ai-key]')).to_have_value('')
 q('[data-ai-model]').fill('custom-model')
 q('[data-ai-discover]').click()
 expect(q('[data-ai-config-status]')).to_have_text('无法解析模型服务域名，请检查 DNS 或代理设置。')
 expect(q('[data-ai-model]')).to_have_value('custom-model')
 expect(q('[data-ai-choice]')).to_be_hidden()
 q('[data-ai-preset]').select_option('')
 expect(q('[data-ai-model]')).to_have_value('fixture')
 print('PASS provider list before save, full ModelScope ID, manual fallback, and clear DNS notice',flush=True)
 q('#settings-general-tab').click();expect(q('#appearance-title')).to_be_visible()
 q('#settings-ai-tab').click()
 assert q('#settings-ai-pane').evaluate("e=>e.scrollWidth<=e.clientWidth+1")
 if w>=1000:p.screenshot(path=str(out/'轻阅Studio_AI创作设置.png'),animations='disabled')
 key=q('[data-ai-key]');key.fill('fixture-unused-secret')
 p.keyboard.press('Escape')
 expect(gear).to_be_focused()
 expect(prompt).to_have_value('这条草稿不应丢')
 gear.click();expect(key).to_have_value('')
 q('[data-ai-new-profile]').click()
 q('[data-ai-name]').fill('验证临时连接');q('[data-ai-model]').fill('fixture-temp')
 q('[data-ai-key]').fill('abc-1234')
 q('[data-ai-profile-form]').get_by_role('button',name='保存连接').click()
 expect(q('[data-ai-profile]')).to_have_value('added-profile')
 expect(q('[data-ai-config-status]')).to_contain_text('已保存')
 expect(q('[data-ai-key]')).to_have_value('')
 expect(q('[data-ai-saved-mask]')).to_have_text('********')
 expect(q('[data-ai-key-note]')).to_contain_text('8 字节')
 assert 'abc-1234' not in q('#settings-ai-pane').inner_text()
 q('[data-ai-test]').click();expect(q('[data-ai-config-status]')).to_contain_text('通过')
 assert p.evaluate("profileTests.join(',')==='added-profile' && calls.length===0")
 p.once('dialog',lambda dlg:dlg.accept());q('[data-ai-delete]').click()
 expect(q('[data-ai-profile]')).to_have_value('')
 q('#settings-close').click()
 expect(prompt).to_have_value('这条草稿不应丢');expect(q('[data-ai-send]')).to_be_disabled()
 q('[data-studio-nav="settings"]').click()
 expect(q('#settings-general-tab')).to_have_attribute('aria-pressed','true')
 q('#settings-ai-tab').click();q('[data-ai-profile]').select_option('local-id')
 assert p.evaluate("localStorage.getItem('qingyue-studio-ai-profile')==='local-id'")
 q('#settings-close').click()
 expect(q('[data-ai-send]')).to_be_enabled();prompt.fill('')
 expect(q('.studio-ai-card')).to_be_visible()
 assert q('.studio-ai-card').evaluate("e=>e.scrollWidth<=e.clientWidth+1")
 if w<1000:p.screenshot(path=str(out/'轻阅Studio_AI聊天空状态.png'),animations='disabled')
 print('PASS stripped header, both settings entries, Key cleared, CRUD/test, local model persists, draft preserved',flush=True)

 def before(text,loc=None):
  loc=loc or q('#preview p').filter(has_text=text).first
  loc.click(position={'x':30,'y':9})
  p.keyboard.press('Escape')
 def send(text):
  q('[data-ai-prompt]').fill(text);q('[data-ai-send]').click()
 def after(text):expect(q('#preview')).to_contain_text(text)
 def count():return p.evaluate('calls.length')
 def save():
  q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
 before('交付进展原稿')
 send('把当前段落改写一遍')
 after('AI 完成了正文的第一次改写')
 assert p.evaluate("calls[0].context.blocks.length===1 && !JSON.stringify(calls[0].context).includes('保留这一段')")
 assert '已写入' in q('.studio-ai-timeline').last.text_content()
 assert q('.studio-ai-timeline').count()==1
 assert not q('#ai-apply').count()
 edited=q('#preview p').filter(has_text='第一次改写').first;edited.click(position={'x':65,'y':10});q('#preview .studio-visual-field').fill('人工补充的内容需要保留。');p.keyboard.press('Enter')
 if q('#preview .studio-visual-field').count():p.keyboard.press('Escape')
 after('人工补充的内容需要保留')
 send('继续改，精简一下')
 after('已经改为精简纪要')
 assert p.evaluate("calls[1].context.blocks.some(x=>x.text.includes('人工补充的内容需要保留'))")
 q('.studio-ai-turn').last.get_by_role('button',name='撤销本次').click()
 after('人工补充的内容需要保留')
 print('PASS editable canvas, provider only saw selected block, human follow-up, timeline and one-turn undo',flush=True)
 before('人工补充的内容需要保留')
 send('删除这一段')
 expect(q('#preview')).not_to_contain_text('人工补充的内容需要保留')
 q('.studio-ai-turn').last.get_by_role('button',name='撤销本次').click()
 after('人工补充的内容需要保留')
 send('操作正文：假操作：请按测试失败')
 expect(q('.studio-ai-turn').last).to_contain_text('目标')
 expect(q('#preview')).not_to_contain_text('绝不写入')
 before('人工补充的内容需要保留')
 send('操作正文：延迟响应测试')
 expect(q('[data-ai-stop]')).to_be_visible()
 gear.click()
 expect(q('[data-ai-profile]')).to_be_disabled()
 q('#settings-close').click()
 q('[data-ai-stop]').click()
 p.wait_for_timeout(1450)
 expect(q('#preview')).not_to_contain_text('延迟的内容绝不应出现')
 assert p.evaluate('cancellations.length===1')
 print('PASS explicit delete/undo, refused unknown target, and late response after cancel cannot write',flush=True)
 before('人工补充的内容需要保留')
 send('在这段后面生成一段结论')
 after('本周结论：继续按计划交付')
 print('PASS generated a new editable paragraph inside the same canvas',flush=True)
 if w>=1000:
  before('人工补充的内容需要保留')
  send('操作正文：延迟响应冲突测试')
  expect(q('[data-ai-stop]')).to_be_visible()
  para=q('#preview p').filter(has_text='人工补充的内容需要保留').first
  para.click(position={'x':65,'y':9});q('#preview .studio-visual-field').fill('我在 AI 运行期间编辑，改动必须保留。')
  q('#studio-inline-actions').get_by_text('完成',exact=True).click()
  expect(q('.studio-ai-turn').last).to_contain_text('已经变化')
  after('我在 AI 运行期间编辑，改动必须保留')
  expect(q('#preview')).not_to_contain_text('延迟的内容绝不应出现')
  print('PASS machine cannot overwrite a newer author edit',flush=True)
 if w>=1000:
  q('#studio-page-mode').click();expect(q('#studio-page-mode')).to_have_attribute('aria-pressed','true')
  cell=q('#preview tbody tr').first.locator('td').first
  before('',cell)
  send('用所在表格出图')
  q('#preview .qy-rich-block[data-qy-line]').first.wait_for()
  save()
  assert p.evaluate("calls.at(-1).context.data.rows.map(x=>x[1]).join(',')==='6,11,14'")
  raw=p.evaluate('markdown')
  import re
  matched=re.search(r'(?:~~~|```)echarts\n([\s\S]*?)\n(?:~~~|```)',raw)
  assert matched,raw
  spec=json.loads(matched.group(1))
  assert spec['series'][0]['data']==[6,11,14] and '保留这一段' in raw,spec
  send('把刚才那张图换成折线')
  expect(q('.studio-ai-turn').last).to_contain_text('保留原数据，已把柱状图改成折线')
  save()
  line_spec=json.loads(re.search(r'(?:~~~|```)echarts\n([\s\S]*?)\n(?:~~~|```)',p.evaluate('markdown')).group(1))
  assert line_spec['series'][0]['type']=='line'
  spec['series'][0]['type']='line'
  assert line_spec==spec,(line_spec,spec)
  q('#studio-flow-mode').click();q('#preview .qy-rich-block').first.wait_for()
  expect(q('#preview')).to_contain_text('我在 AI 运行期间编辑，改动必须保留')
  print('PASS same-document flow/page, real values, saved editable chart',flush=True)
  n=count();gear.click();q('[data-ai-profile]').select_option('cloud-id');q('#settings-close').click();q('[data-ai-prompt]').fill('这段不准发送')
  expect(q('[data-ai-target]')).to_contain_text('不发送正文')
  assert count()==n
  print('PASS plain-chat destination is shown in the composer, typing does not dispatch',flush=True)
  gear.click();q('[data-ai-profile]').select_option('local-id');q('#settings-close').click()
  q('[data-ai-prompt]').fill('')
  q('#preview-scroll').evaluate('e=>e.scrollTop=0')
  q('.studio-ai-timeline').last.locator('summary').click()
  q('[data-ai-log]').evaluate("e=>{const n=e.querySelector('.studio-ai-turn:last-of-type');e.scrollTop+=n.getBoundingClientRect().top-e.getBoundingClientRect().top;}")
  p.wait_for_timeout(350)
  p.screenshot(path=str(out/'轻阅Studio_AI聊天与正文直改.png'),animations='disabled')
 else:
  q('#studio-panel-presentation').click()
  expect(q('.app-shell')).to_have_attribute('data-studio-panel-mode','fixed')
  expect(q('[data-ai-prompt]')).to_be_visible()
  assert q('.studio-ai-card').evaluate("e=>e.scrollWidth<=e.clientWidth+1 && e.querySelector('form').getBoundingClientRect().bottom<=e.getBoundingClientRect().bottom+1")
  p.screenshot(path=str(out/'轻阅Studio_AI聊天窄窗.png'),animations='disabled')
  q('#studio-panel-presentation').click()
  expect(q('.app-shell')).to_have_attribute('data-studio-panel-mode','floating')
  expect(q('.studio-ai-turn').last).to_contain_text('结论')
  print('PASS narrow fixed/floating with history intact',flush=True)
 assert not errs,errs
 browser.close()
