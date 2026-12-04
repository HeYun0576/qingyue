#!/usr/bin/env python3
"""Exercise box-plot import, correction, cancellation and offline whiteboard fonts."""
from time import monotonic, sleep
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import json,mimetypes,os,subprocess,sys
root=Path(sys.argv[1]).resolve()
out=Path(os.environ.get('QY_AI_SCREENSHOTS',Path.cwd())).resolve()
out.mkdir(parents=True,exist_ok=True)
csv_fixture='最大值,中位数,类别,上四分位,最小值,下四分位\n80,45,机房甲,62,12,25\n98,66,机房乙,84,14,34\n'
xlsx_fixture={'name': '对比箱线样例.xlsx', 'sheets': [{'name': '说明页', 'truncated': False, 'rows': [[{'value': '备注'}, {'value': '版本'}], [{'value': '下面是有效数据表'}, {'value': 'v1'}]]}, {'name': '箱线数据', 'truncated': False, 'rows': [[{'value': '最大值'}, {'value': '中位数'}, {'value': '类别'}, {'value': '上四分位'}, {'value': '最小值'}, {'value': '下四分位'}], [{'value': '70'}, {'value': {'formula':'21*2','result':42}}, {'value': '机房 A'}, {'value': '55'}, {'value': '10'}, {'value': '23'}], [{'value': '92'}, {'value': '58'}, {'value': '机房 B'}, {'value': '78'}, {'value': '14'}, {'value': '32'}]]}]}
xlsx_fixture['sheets'].append({'name':'公式未重算','rows':[
    xlsx_fixture['sheets'][1]['rows'][0],
    [{'value':'80'},{'value':{'formula':'20+22'}},{'value':'机房 C'},{'value':'62'},{'value':'10'},{'value':'25'}],
]})
fixture='# 项目进度周报\n\n记录本周进展、关键变化与下一步安排。\n\n---\n\n## 一、本周进展\n\n- 整理阶段成果，完成设计评审记录。\n- 汇总主要指标，按周查看变化。\n\n## 二、下周安排\n\n确认实施顺序，补齐验证记录。\n\n```text\n保护代码。\n```\n'
# The workbook below is created as XLSX bytes and decoded by the same Office
# adapter as the desktop bridge. The separate long-sheet UI fixture injects a
# malformed cell on purpose to exercise precise row diagnostics.
build_workbook = '''
const fs=require('node:fs');
const ExcelJS=require('exceljs');
const {readXlsx}=require('./electron/office.cjs');
(async()=>{
 const seed=JSON.parse(fs.readFileSync(0,'utf8')), file=process.argv[1], book=new ExcelJS.Workbook();
 for(const sheet of seed.sheets){
  const page=book.addWorksheet(sheet.name);
  for(const row of sheet.rows)page.addRow(row.map(item=>item.value));
 }
 await book.xlsx.writeFile(file);
 const parsed=await readXlsx(file);
 process.stdout.write(JSON.stringify(parsed));
})().catch(error=>{console.error(error);process.exitCode=1;});
'''
xlsx_fixture=json.loads(subprocess.check_output(
 ['node','-e',build_workbook,str(out/'对比箱线样例.xlsx')],
 input=json.dumps(xlsx_fixture,ensure_ascii=False),text=True,
 cwd=Path(__file__).resolve().parents[1]
))
assert [s['name'] for s in xlsx_fixture['sheets']]==['说明页','箱线数据','公式未重算']
formula_cell=xlsx_fixture['sheets'][1]['rows'][1][1]
assert formula_cell['value']=='=21*2' and formula_cell['cachedFormulaResult']=='42'
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('QY_CHROMIUM'),args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-zygote'])
 page=browser.new_page(viewport={'width':1320,'height':741});page.set_default_timeout(11000)
 decisions=[]
 page.on('dialog',lambda dialog:dialog.dismiss() if len(decisions) else dialog.accept())
 page.on('pageerror',lambda e:print("PAGE ERROR",e,flush=True))
 page.on('console',lambda m:print("CONSOLE",m.text[:400],flush=True) if m.type=='error' else None)
 def serve(route):
  f=route.request.url.split('https://qingyue.local/')[1].split('?')[0] or 'index.html'
  p=root/f
  if p.is_file():route.fulfill(path=p,content_type=mimetypes.guess_type(str(p))[0] or 'application/octet-stream')
  else:route.fulfill(status=404,body='Not found')
 external=[];font_requests=[]
 def hold(route):
  external.append(route.request.url);route.abort()
 page.route('https://**/*',hold)
 page.route('http://**/*',hold)
 page.route('https://qingyue.local/**',serve)
 page.on('request',lambda request:font_requests.append(request.url) if '/whiteboard/fonts/' in request.url else None)
 page.add_init_script("""
 (()=>{if(window.top!==window)return;const file='/fixture/项目进度周报.md';window.qyPick=file;window.qyCsv=DATA_CSV;window.qyXlsx=DATA_XLSX;window.qyFile=localStorage.getItem('document')||FIXTURE;window.qySession=JSON.parse(localStorage.getItem('session')||'null');const rev=()=>({revision:'a'.repeat(64),size:window.qyFile.length,modifiedAt:1});
 const mock={
  takeStartupFiles:async()=>[file],rendererReady:async()=>[],loadSession:async()=>window.qySession,
  saveSession:async s=>{window.qySession=s;localStorage.setItem('session',JSON.stringify(s));return s},archiveSession:async()=>null,
  readFile:async p=>{if(p.endsWith('/late-import.csv'))await new Promise(resolve=>{window.qyReleaseFileRead=resolve;});return {name:p.split('/').pop(),path:p,content:/\\.(csv|tsv|json)$/i.test(p)?window.qyCsv:window.qyFile,encoding:'utf8',...rev()};}, readXlsx:async()=>window.qyXlsx,
  statFile:async()=>({isFile:true,...rev()}),openChartDataDialog:async()=>{window.qyUsedChartPicker=true;if(window.qyPickDelay)await new Promise(r=>setTimeout(r,window.qyPickDelay));return window.qyPick},openDialog:async()=>{if(window.qyPickDelay)await new Promise(r=>setTimeout(r,window.qyPickDelay));return window.qyPick},
  writeFile:async x=>{window.qyFile=x.content;localStorage.setItem('document',x.content);return rev()},saveHistory:async()=>null,
  getAppInfo:async()=>({version:'0.9.0-alpha.1'}),getFullscreen:async()=>false,
  getUpdateState:async()=>({status:'idle'}),listStudioAssets:async()=>[],
  saveAsDialog:async name=>{window.qySuggested=name;return '/fixture/'+name},
  writeBinary:async payload=>{window.qyBinary={path:payload.path,bytes:Array.from(payload.data)};return {path:payload.path}},

  exportHtml:async payload=>{window.qyPublication=payload;return {path:payload.path}},
  exportPdf:async payload=>{window.qyPdf=payload;return {path:payload.path}},
  writeDocx:async payload=>{window.qyWord=payload;return {path:payload.path}},
  toFileUrl:()=>'',readWhiteboardLibrary:async()=>[],writeWhiteboardLibrary:async()=>null,
 };
 window.qingyue=new Proxy(mock,{get(t,k){return k in t?t[k]:String(k).startsWith('on')?()=>{}:async()=>null;}});
 })();
 """.replace('FIXTURE',json.dumps(fixture,ensure_ascii=False)).replace('DATA_CSV',json.dumps(csv_fixture,ensure_ascii=False)).replace('DATA_XLSX',json.dumps(xlsx_fixture,ensure_ascii=False)))
 page.goto('https://qingyue.local/')
 page.wait_for_selector('.app-shell[data-ready=true]')
 def q(s):return page.locator(s)
 def verify(s):
  deadline=monotonic()+11
  while monotonic()<deadline:
   if page.evaluate(s):return
   sleep(.06)
  raise AssertionError('Wait timed out: '+s)
 def mod(name):return q('[data-studio-module="'+name+'"]')
 def shot(name):page.screenshot(path=out/(name+'.png'),animations='disabled')
 def open_panel(name):
  if mod(name).get_attribute('aria-expanded')!='true':mod(name).click()
 def close_utility():
  if q('#utility-modal').is_visible():
   q('#utility-close').click()
   q('#utility-modal').wait_for(state='hidden')
 def snapshot():
  return page.evaluate("""()=>({tabs:document.querySelector('#document-tabs').innerText,line:document.querySelector('#cursor-status').textContent,scroll:document.querySelector('#preview-scroll').scrollTop})""")
 def more(sel):
  q('#studio-command-menu > summary').click()
  assert q('#studio-command-menu .studio-command-list').is_visible()
  group=q(sel).locator('xpath=ancestor::details[contains(@class,"studio-command-group")]')
  if group.count() and not group.evaluate('e=>e.open'):group.locator('summary').click()
  q(sel).click()
 q('#studio-visual-button').click()
 q('#preview[data-studio-visual-ready=true]').wait_for()








 page.set_viewport_size({'width':int(sys.argv[2]),'height':600})
 open_panel('charts')
 q('#studio-insert-panel').get_by_role('button',name='全部图表',exact=True).click()
 q('[data-studio-example=echarts-13]').wait_for()
 q('[data-studio-example=echarts-13]').click()
 ready="document.querySelector('[data-example-insert]')?.disabled===false"
 verify(ready)
 q('[data-example-tab=data]').click()
 grid=q('.studio-advanced-data')
 tally=grid.get_by_role('textbox',name='第 1 行 中位数')
 old=tally.input_value()
 tally.fill('2')
 q('[data-example-refresh]').click()
 assert q('[data-example-insert]').is_disabled()
 assert '从小到大' in q('.studio-example-editor>p').inner_text()
 assert tally.input_value()=='2'
 assert tally.get_attribute('aria-invalid')=='true' and tally.evaluate('el=>document.activeElement===el')
 decisions.append('dismiss discard')
 q('#utility-close').click()
 assert q('#utility-modal').is_visible()
 assert tally.input_value()=='2'
 decisions.clear()
 q('.studio-advanced-data button').filter(has_text='撤销未应用').click()
 assert tally.input_value()==old
 q('.studio-advanced-data button').filter(has_text='下载 CSV 模板').click()
 assert page.evaluate("new TextDecoder().decode(new Uint8Array(window.qyBinary.bytes)).includes('下四分位')")
 sample_rows=[['备注','Q3','Q1','机房','Q2','max','min']]+[[f'辅助{i}', '58','22',f'站点 {i+1}', '40','70','12'] for i in range(52)]
 sample_rows.insert(9,['']*7)
 sample_rows[51][4]='待确认'
 custom={'name':'别名与空白行','truncated':False,'rows':[[{'value':v} for v in r] for r in sample_rows]}
 page.evaluate("sample=>{window.fixtureBefore=window.qyXlsx;window.qyXlsx={sheets:[sample]};window.qyPick='/fixture/映射验证.xlsx'}",custom)
 q('.studio-advanced-data button').filter(has_text='导入 CSV').click()
 stage=q('.studio-import-stage')
 stage.wait_for()
 apply=stage.get_by_role('button',name='应用到图表')
 assert apply.is_disabled()
 assert stage.get_by_role('combobox',name='下四分位的来源列').input_value()=='2'
 stage.get_by_role('combobox',name='类别的来源列').select_option(label='机房')
 assert apply.is_enabled()
 page.set_viewport_size({'width':760,'height':530})
 assert apply.is_visible()
 assert stage.bounding_box()['x']+stage.bounding_box()['width']<=760
 assert stage.get_by_role('combobox',name='类别的来源列').input_value()=='3'
 page.set_viewport_size({'width':int(sys.argv[2]),'height':600})
 verify("!document.querySelector('.toast')")
 shot('81_窄窗_Excel列映射')
 apply.click()
 bad=stage.get_by_role('textbox',name='工作表第 52 行 Q2')
 bad.wait_for();assert bad.evaluate('el=>document.activeElement===el')
 assert '工作表第 52 行' in q('.studio-data-table-status').inner_text()
 shot('82_窄窗_Excel定位原表第52行')
 stage.get_by_role('button',name='取消',exact=True).click()
 assert tally.is_visible() and tally.input_value()==old
 q('.studio-advanced-data button').filter(has_text='导入 CSV').click()
 stage.get_by_role('combobox',name='类别的来源列').select_option(label='机房')
 apply.click();bad.fill('45');apply.click()
 assert tally.input_value()=='40'
 assert '站点 1' in grid.get_by_role('textbox',name='第 1 行 类别').input_value()
 q('.studio-advanced-data button').filter(has_text='撤销未应用').click()
 assert tally.input_value()==old
 print('PASS CSV template, Excel aliases, manual column choice, physical row 52 with blank row, repair/apply and cancel preserve original data',flush=True)
 page.evaluate("window.qyXlsx=window.fixtureBefore;window.qyPick='/fixture/对比箱线样例.xlsx'")
 q('.studio-advanced-data button').filter(has_text='导入 CSV').click()
 sheets=grid.get_by_role('combobox',name='Excel 工作表')
 sheets.wait_for()
 assert tally.input_value()==old
 sheets.select_option(label='说明页')
 assert stage.is_visible() and not tally.is_visible()
 assert '不会替换' in q('.studio-data-table-status').inner_text()
 q('.studio-import-stage').get_by_role('button',name='取消',exact=True).click()
 assert tally.is_visible() and tally.input_value()==old
 sheets.select_option(label='箱线数据')
 assert tally.input_value()=='42'
 assert '上次保存的结果' in q('.studio-data-table-status').inner_text()
 print('PASS actual XLSX cached formula value 42 is used without rewriting the workbook',flush=True)
 sheets.select_option(label='公式未重算')
 expect(stage).to_be_visible()
 expect(q('.studio-data-table-status')).to_contain_text('重算并保存')
 expect(q('.studio-data-table-status')).to_contain_text('工作表第 2 行')
 stage.get_by_role('button',name='取消',exact=True).click()
 assert tally.input_value()=='42' and sheets.locator('option:checked').inner_text()=='箱线数据'
 print('PASS formula without a saved result opens a row-specific correction and cancel preserves the accepted sheet',flush=True)
 # The rejected input must not wipe the existing workbook UI or chart.
 chooser=q('.studio-advanced-data button').filter(has_text='导入 CSV')
 accepted=sheets.input_value()
 page.evaluate("window.qyPick=null")
 chooser.click()
 expect(chooser).to_be_enabled()
 assert sheets.is_visible() and sheets.input_value()==accepted and tally.input_value()=='42'
 page.evaluate("csv=>{window.qySavedCsv=window.qyCsv;window.qyCsv=csv;window.qyPick='/fixture/duplicate-columns.csv';}",'类别,中位数,中位数,下四分位,上四分位,最小值,最大值\n机房甲,45,44,25,60,10,80')
 chooser.click()
 verify("document.querySelector('.studio-data-table-status').textContent.includes('重名')")
 assert sheets.is_visible() and sheets.input_value()==accepted and tally.input_value()=='42'
 page.evaluate("()=>{window.qyOldBook=window.qyXlsx;window.qyXlsx={name:'坏工作簿',sheets:[{name:'被截断',truncated:true,rows:[]}]};window.qyPick='/fixture/broken.xlsx';}")
 chooser.click()
 verify("document.querySelector('.studio-data-table-status').textContent.includes('超过读取限制')")
 assert sheets.is_visible() and sheets.input_value()==accepted and tally.input_value()=='42'
 page.evaluate("()=>{window.qyXlsx=window.qyOldBook;window.qyCsv=window.qySavedCsv;}")
 print('PASS cancelled picker and rejected CSV/XLSX keep previous workbook selection and original chart data',flush=True)
 sheets.select_option(label='说明页')
 assert stage.is_visible()
 page.evaluate("window.qyPick='/fixture/late-import.csv'")
 chooser.click()
 verify("typeof window.qyReleaseFileRead==='function'")
 stage.get_by_role('button',name='取消',exact=True).click()
 assert not stage.is_visible() and tally.input_value()=='42'
 page.evaluate("window.qyReleaseFileRead()")
 expect(chooser).to_be_enabled()
 assert sheets.is_visible() and sheets.input_value()==accepted and tally.input_value()=='42' and not stage.is_visible()
 print('PASS cancel returns to accepted workbook sheet and ignores a late decoded CSV result',flush=True)
 assert q('.studio-example-preview').is_hidden()
 assert grid.get_by_role('textbox',name='第 1 行 最大值').is_visible()
 verify("!document.querySelector('.toast')")
 shot('71_箱线图_窄窗核对六列')
 q('[data-example-refresh]').click()
 verify(ready)
 assert q('.studio-example-config').is_hidden()
 verify("(()=>{const p=document.querySelector('.studio-example-preview'),h=document.querySelector('.studio-example-preview svg')?.getBoundingClientRect().height;return h>p.clientHeight*.80&&h<=p.clientHeight})()")
 shot('73_箱线图_窄窗完整预览')
 q('[data-example-tab=data]').click()
 page.evaluate("csv=>{window.qySavedCsv=window.qyCsv;window.qyCsv=csv;window.qyPick='/fixture/duplicate-columns.csv';}",'类别,中位数,中位数,下四分位,上四分位,最小值,最大值\n机房甲,45,44,25,60,10,80')
 q('.studio-advanced-data button').filter(has_text='导入 CSV').click()
 verify("document.querySelector('.studio-data-table-status').textContent.includes('重名')")
 assert tally.input_value()=='42' and not stage.is_visible()
 page.evaluate("()=>{window.qyCsv=window.qySavedCsv;window.qyPick='/fixture/box-sample.csv';}")
 q('.studio-advanced-data button').filter(has_text='导入 CSV').click()
 verify("document.querySelector('.studio-advanced-data input[aria-label=\"第 1 行 中位数\"]').value==='45'")
 q('[data-example-refresh]').click();verify(ready)
 q('[data-example-insert]').click()
 q('#preview .studio-edit-rich').first.wait_for()
 q('#preview .studio-edit-rich').first.click()
 verify(ready)
 q('[data-example-tab=data]').click()
 grid=q('#utility-modal .studio-advanced-data')
 field=grid.get_by_role('textbox',name='第 1 行 中位数')
 field.wait_for()
 assert field.input_value()=='45'
 field.fill('47')
 q('[data-example-refresh]').click()
 verify("document.querySelector('[data-example-insert]')?.disabled===false")
 q('[data-example-insert]').click()
 verify("document.querySelector('#utility-modal').hidden")
 q('#save-button').click()
 verify("""localStorage.getItem('document')?.includes('47')&&localStorage.getItem('document')?.includes('机房甲')""")
 print('PASS boxplot edit + invalid ordering + cancel-discard preserve + multitab XLSX + reordered CSV + insert/reopen/update/save',flush=True)
 mod('whiteboard').click()
 q('#studio-insert-panel').get_by_role('button',name='新建空白白板',exact=False).click()
 q('#whiteboard-host[data-scene-ready=true] canvas').first.wait_for()
 result=page.evaluate("""async()=>{
  const faces=[...document.fonts].map(f=>f.family);
  const fetchFaces=async (face,sample)=>(await document.fonts.load('16px "'+face+'"',sample)).filter(f=>f.status==='loaded').length;
  return {virgil:await fetchFaces('Virgil','Office 2026'),latin:await fetchFaces('Excalifont','Whiteboard'),cjk:await fetchFaces('Xiaolai','白板离线字体'),registered:[...new Set(faces)]};
 }""")
 assert result['virgil']>0 and result['latin']>0 and result['cjk']>0,result
 assert not external,external
 assert any('/Virgil/' in x for x in font_requests) and any('/Xiaolai/' in x for x in font_requests),font_requests
 q('.studio-scene-toggle').click()
 q('[data-board-tab=library]').click()
 q('.studio-board-asset-card').first.click()
 verify("Number(document.querySelector('#studio-board-count').textContent)>0")
 q('.studio-scene-toggle').click()
 verify("!document.querySelector('.toast')")
 shot('72_断网白板_中文模板')
 q('#studio-whiteboard-insert').click()
 q('#preview .studio-scene-edit[data-scene-kind=whiteboard]').wait_for()
 assert not external,external
 print('PASS actual Virgil/Excalifont/Xiaolai local FontFace loads and whiteboard inserts under hard network block',result,'local requests',len(set(font_requests)),flush=True)
 browser.close()
