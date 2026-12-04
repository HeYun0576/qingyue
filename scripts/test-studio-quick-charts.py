#!/usr/bin/env python3
"""Quick chart CSV and wrong sheet regression on the live Studio renderer."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import json,mimetypes,os,sys
root=Path(sys.argv[1]).resolve()
evidence=Path(os.environ.get('QY_AI_SCREENSHOTS',Path.cwd())).resolve()
evidence.mkdir(parents=True,exist_ok=True)
csv_fixture='周次,完成项,参考值\n第 01 周,1,6\n第 02 周,2,7\n第 03 周,3,8\n第 04 周,4,9\n第 05 周,5,10\n第 06 周,6,11\n第 07 周,7,12\n第 08 周,8,13\n第 09 周,9,14\n第 10 周,10,15\n第 11 周,11,16\n第 12 周,12,17\n第 13 周,13,18\n第 14 周,14,19\n第 15 周,15,20\n第 16 周,16,21\n第 17 周,17,22\n第 18 周,18,23\n第 19 周,19,24\n第 20 周,20,25\n第 21 周,21,26\n第 22 周,22,27\n第 23 周,23,28\n第 24 周,24,29\n第 25 周,25,30\n第 26 周,26,31\n第 27 周,27,32\n第 28 周,28,33\n第 29 周,29,34\n第 30 周,30,35\n第 31 周,31,36\n第 32 周,32,37\n第 33 周,33,38\n第 34 周,34,39\n第 35 周,35,40\n第 36 周,36,41\n第 37 周,37,42\n第 38 周,38,43\n第 39 周,39,44\n第 40 周,40,45\n第 41 周,41,46\n第 42 周,42,47\n第 43 周,43,48\n第 44 周,44,49\n第 45 周,45,50\n第 46 周,46,51\n第 47 周,47,52\n第 48 周,48,53\n第 49 周,49,54\n第 50 周,50,55\n第 51 周,51,56\n第 52 周,52,57\n第 53 周,53,58\n第 54 周,54,59\n第 55 周,55,60\n第 56 周,56,61\n第 57 周,57,62\n第 58 周,58,63\n第 59 周,59,64\n第 60 周,60,65\n第 61 周,61,66\n第 62 周,62,67\n第 63 周,63,68\n第 64 周,64,69\n第 65 周,65,70'
cover_fixtures={'timeline': {'name': 'timeline-cover.xlsx', 'sheets': [{'name': '封面', 'truncated': False, 'rows': [[{'value': '说明'}, {'value': '记录'}], [{'value': '旧版使用手册'}, {'value': '不要用于作图'}]]}, {'name': '数据', 'truncated': False, 'rows': [[{'value': '事件'}, {'value': '日期'}], [{'value': '需求确认'}, {'value': '2026-12-03'}], [{'value': '原型评审'}, {'value': '2026-12-07'}], [{'value': '功能验收'}, {'value': '2026-12-12'}], [{'value': '正式上线'}, {'value': '2026-12-16'}]]}]}, 'gantt': {'name': 'gantt-cover.xlsx', 'sheets': [{'name': '封面', 'truncated': False, 'rows': [[{'value': '说明'}, {'value': '记录'}], [{'value': '旧版使用手册'}, {'value': '不要用于作图'}]]}, {'name': '数据', 'truncated': False, 'rows': [[{'value': '任务'}, {'value': '开始日期'}, {'value': '结束日期'}], [{'value': '需求梳理'}, {'value': '2026-12-01'}, {'value': '2026-12-04'}], [{'value': '界面设计'}, {'value': '2026-12-04'}, {'value': '2026-12-09'}], [{'value': '开发联调'}, {'value': '2026-12-08'}, {'value': '2026-12-14'}], [{'value': '验收上线'}, {'value': '2026-12-15'}, {'value': '2026-12-15'}]]}]}}
fixture='# 项目进度周报\n\n记录本周进展、关键变化与下一步安排。\n\n---\n\n## 一、本周进展\n\n- 整理阶段成果，完成设计评审记录。\n- 汇总主要指标，按周查看变化。\n\n## 二、下周安排\n\n确认实施顺序，补齐验证记录。\n'
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('QY_CHROMIUM'),args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-zygote'])
 page=browser.new_page(viewport={'width':int(sys.argv[2]),'height':741});page.set_default_timeout(11000)
 page.on('pageerror',lambda e:print("PAGE ERROR",e,flush=True))
 page.on('console',lambda m:print("CONSOLE",m.text[:400],flush=True) if m.type=='error' else None)
 def serve(route):
  f=route.request.url.split('https://qingyue.local/')[1].split('?')[0] or 'index.html'
  p=root/f
  if p.is_file():route.fulfill(path=p,content_type=mimetypes.guess_type(str(p))[0] or 'application/octet-stream')
  else:route.fulfill(status=404,body='Not found')
 page.route('https://qingyue.local/**',serve)
 page.add_init_script("""
 (()=>{const file='/fixture/项目进度周报.md';window.qyPick=file;window.qyCsv=DATA_CSV;window.qyXlsx=DATA_XLSX;window.qyFile=(ROUNDTRIP&&localStorage.getItem("qy-chart-roundtrip"))||FIXTURE;window.qyWrites=[];window.qyExports=[];window.qySession=null;const rev=()=>({revision:'a'.repeat(64),size:window.qyFile.length,modifiedAt:1});
 const mock={
  takeStartupFiles:async()=>[file],rendererReady:async()=>[],loadSession:async()=>window.qySession,
  saveSession:async s=>window.qySession=s,archiveSession:async()=>null,
  readFile:async p=>({name:p.split('/').pop(),path:p,content:/\\.(csv|tsv|json)$/i.test(p)?window.qyCsv:window.qyFile,encoding:'utf8',...rev()}), readXlsx:async()=>window.qyXlsx,
  statFile:async()=>({isFile:true,...rev()}),openChartDataDialog:async()=>{window.qyUsedChartPicker=true;if(window.qyPickDelay)await new Promise(r=>setTimeout(r,window.qyPickDelay));return window.qyPick},openDialog:async()=>{if(window.qyPickDelay)await new Promise(r=>setTimeout(r,window.qyPickDelay));return window.qyPick},
  writeFile:async x=>{window.qyWrites.push(x.path);window.qyFile=x.content;if(ROUNDTRIP)localStorage.setItem("qy-chart-roundtrip",x.content);return rev()},saveHistory:async()=>null,
  exportPdf:async x=>{window.qyExports.push({...x,kind:"pdf"});return true},
  writeDocx:async x=>{window.qyExports.push({...x,kind:"docx"});return true},
  getAppInfo:async()=>({version:'0.9.0-alpha.1'}),getFullscreen:async()=>false,
  getUpdateState:async()=>({status:'idle'}),listStudioAssets:async()=>[],
  saveAsDialog:async name=>{window.qySuggested=name;return '/fixture/'+name},
  writeBinary:async payload=>{window.qyBinary={path:payload.path,bytes:Array.from(payload.data)};return {path:payload.path}},

  toFileUrl:()=>'',readWhiteboardLibrary:async()=>[],writeWhiteboardLibrary:async()=>null,
 };
 window.qingyue=new Proxy(mock,{get(t,k){return k in t?t[k]:String(k).startsWith('on')?()=>{}:async()=>null;}});
 })();
 """.replace('ROUNDTRIP',json.dumps(any(flag in sys.argv for flag in ('--csv-xlsx-document-roundtrip','--xlsx-chart-export-roundtrip','--xlsx-formula-cache-roundtrip','--xlsx-schedule-real-dates')))).replace('FIXTURE',json.dumps(fixture,ensure_ascii=False)).replace('DATA_CSV',json.dumps(csv_fixture,ensure_ascii=False)).replace('DATA_XLSX',json.dumps(cover_fixtures['timeline'],ensure_ascii=False)))
 page.goto('https://qingyue.local/')
 page.wait_for_selector('.app-shell[data-ready=true]')
 def q(s):return page.locator(s)
 def verify(s):page.wait_for_function("()=>("+s+")")
 def mod(name):return q('[data-studio-module="'+name+'"]')
 def shot(name):page.screenshot(path=evidence/(name+'.png'),animations='disabled')
 def open_panel(name):
  if mod(name).get_attribute('aria-expanded')!='true':mod(name).click()
 def close_utility():
  if q('#utility-modal').is_visible():
   page.once('dialog',lambda d:d.accept())
   q('#utility-close').click()
   q('#utility-modal').wait_for(state='hidden')
 def snapshot():
  return page.evaluate("""()=>({tabs:document.querySelector('#document-tabs').innerText,line:document.querySelector('#cursor-status').textContent,scroll:document.querySelector('#preview-scroll').scrollTop})""")
 def more(sel):
  q('#studio-command-menu summary').click()
  assert q('#studio-command-menu .studio-command-list').is_visible()
  q(sel).click()
 q('#studio-visual-button').click()
 q('#preview[data-studio-visual-ready=true]').wait_for()

 import re,os
 baseline='--baseline' in sys.argv
 to=q('#preview li').filter(has_text='汇总主要指标')
 kits=[
  ('bar','柱状图','地区,数值','台州,8','bar'),
  ('line','折线图','月份,数值','一月,8','line'),
  ('donut','环形图','分类,数值','一期,8','pie'),
  ('scatter','散点图','X,Y','2,8','scatter'),
  ('area','面积图','月份,数值','一月,8','line'),
  ('pie','饼图','分类,数值','一期,8','pie'),
  ('timeline','时间线','事件,日期','验收,2026-12-01','scatter'),
  ('gantt','甘特图','任务,开始日期,结束日期','验收,2026-12-01,2026-12-03','lines'),
  ('graph','关系拓扑','节点ID,名称','node1,核心路由','graph'),
  ('sankey','桑基图','来源,去向,流量','入口,出口,8','sankey')]
 def pick(name, content, delay=0):
  page.evaluate("([name,c,d])=>{window.qyPick=name;window.qyCsv=c;window.qyPickDelay=d;window.qyUsedChartPicker=false}",[name,content,delay])
  q('#studio-import').click()
 def clean_chart():
  verify("!!document.querySelector('#studio-preview svg')&&!document.querySelector('#studio-insert-button').disabled")
 def start_chart(chart):
  open_panel('charts')
  if chart in ['bar','pie','timeline','graph','sankey']:
   b=to.bounding_box()
   q('[data-studio-chart-insert='+chart+']').drag_to(to,target_position={'x':24,'y':int(b['height'])-2})
  else:
   q('[data-studio-chart-insert='+chart+']').click()
  q('#utility-modal[data-studio-surface=context]').wait_for()
 if any(flag in sys.argv for flag in ('--csv-xlsx-document-roundtrip','--xlsx-chart-export-roundtrip')):
  from hashlib import sha256
  import subprocess
  target=evidence/'图表本地数据样本.xlsx'
  decode=r"""const Excel=require('exceljs'),{readXlsx}=require('./electron/office.cjs');
  (async()=>{const w=new Excel.Workbook(),cover=w.addWorksheet('说明'),s=w.addWorksheet('原始数据');
  cover.addRows([['说明','用途'],['封面','不可作图']]);
  s.addRows([['站点','记录数'],['甲站',{formula:'13*2',result:26}],['乙站',{formula:'5-5',result:0}]]);
  await w.xlsx.writeFile(process.argv[1]);console.log(JSON.stringify(await readXlsx(process.argv[1])));})().catch(e=>{console.error(e);process.exitCode=1});"""
  book=json.loads(subprocess.check_output(['node','-e',decode,str(target)],text=True,cwd=Path(__file__).resolve().parents[1]))
  orig_hash=sha256(target.read_bytes()).hexdigest()
  assert [row[1]['cachedFormulaResult'] for row in book['sheets'][1]['rows'][1:]]==['26','0']
  before=page.evaluate('window.qyFile')
  assert before==fixture
  start_chart('bar')
  text='\ufeff"站,点";记录数;备注\r\n"甲;东";26;"复核,保留"\r\n乙站;0;复核\r\n'
  pick('/fixture/分号版Excel导出.csv',text)
  verify("!document.querySelector('#studio-import').disabled")
  assert q('#studio-import-feedback').is_hidden(),q('#studio-import-feedback').inner_text()
  assert [q(f'[data-chart-cell="{i}:0"]').input_value() for i in range(2)]==['甲;东','乙站']
  assert [q(f'[data-chart-cell="{i}:1"]').input_value() for i in range(2)]==['26','0']
  anchor=q('.studio-insert-location').inner_text()
  pick('/fixture/错误列数.csv','站点;记录数\r\n甲站;26;错误列')
  verify("document.querySelector('#studio-import-feedback')?.textContent.includes('没有对应表头')")
  assert q('[data-chart-cell="0:0"]').input_value()=='甲;东' and q('.studio-insert-location').inner_text()==anchor
  clean_chart();q('#studio-title').fill('CSV 批次')
  q('#studio-insert-button').click()
  q('#utility-modal').wait_for(state='hidden')
  expect(q('#preview .qy-rich-block')).to_have_count(1)
  q('#save-button').click()
  expect(q('#saved-state')).to_contain_text('已保存')
  assert 'CSV 批次' in page.evaluate('qyFile')
  start_chart('bar')
  page.evaluate("book=>{window.qyPick='/fixture/图表本地数据样本.xlsx';window.qyXlsx=book}",book)
  q('#studio-import').click()
  verify("!document.querySelector('#studio-import').disabled")
  assert q('#studio-sheet').input_value()=='1'
  assert '上次保存的结果' in q('#studio-import-status').inner_text()
  assert [q(f'[data-chart-cell="{i}:1"]').input_value() for i in range(2)]==['26','0']
  clean_chart();q('#studio-title').fill('Excel 批次')
  preview_tab=q('#utility-modal').get_by_role('button',name='预览',exact=True)
  if preview_tab.is_visible():preview_tab.click()
  expect(q('#studio-preview').get_by_text('Excel 批次',exact=True)).to_be_visible()
  q('#toast-region').evaluate('e=>e.replaceChildren()')
  shot('Excel公式结果和零值_导入预览')
  q('#studio-insert-button').click()
  q('#utility-modal').wait_for(state='hidden')
  expect(q('#preview .qy-rich-block')).to_have_count(2)
  q('#save-button').click()
  expect(q('#saved-state')).to_contain_text('已保存')
  saved=page.evaluate('qyFile')
  specs=[json.loads(x) for x in re.findall(r'(?ms)^(?:~{3,}|'+chr(96)+r'{3,})echarts\n(.*?)\n^(?:~{3,}|'+chr(96)+r'{3,})$',saved)]
  assert len(specs)==2 and {x['title']['text'] for x in specs}=={'CSV 批次','Excel 批次'}
  assert all(x['series'][0]['data']==[26,0] for x in specs)
  for spec in specs:
   assert spec['xAxis']['data']==(['甲;东','乙站'] if spec['title']['text']=='CSV 批次' else ['甲站','乙站'])
  assert all(line in saved for line in fixture.splitlines() if line)
  if os.environ.get('QY_CAPTURE_ROUNDTRIPS'):(evidence/'imported-chart-document.md').write_bytes(saved.encode('utf-8'))
  assert sha256(target.read_bytes()).hexdigest()==orig_hash
  assert page.evaluate("qyWrites.length===2&&qyWrites.every(p=>p==='/fixture/项目进度周报.md')")
  page.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
  expect(q('#preview .qy-rich-block')).to_have_count(2)
  expect(q('#preview')).to_contain_text('CSV 批次')
  expect(q('#preview')).to_contain_text('Excel 批次')
  if '--xlsx-chart-export-roundtrip' in sys.argv:
   import zipfile,base64
   def export(label,kind):
    n=page.evaluate('qyExports.length')
    q('#export-button').click()
    choice=q('.export-choice').filter(has_text=label)
    if kind=='docx':expect(choice).to_contain_text('图表以图片保留')
    choice.click()
    page.wait_for_function("(n)=>qyExports.length===n+1",arg=n,timeout=20000)
    result=page.evaluate('qyExports.at(-1)')
    assert result['kind']==kind
    return result
   if not q('#studio-visual-button').get_attribute('aria-pressed')=='true':q('#studio-visual-button').click()
   q('#studio-page-mode').click()
   expect(q('#preview .studio-document-sheet').first).to_be_visible()
   pdf_payload=export('PDF','pdf')
   proof=evidence/'表格导入_成稿.pdf'
   print_page=browser.new_page()
   print_page.set_content(pdf_payload['html'],wait_until='load')
   expect(print_page.locator('body .qy-rich-block svg')).to_have_count(2)
   assert not print_page.locator('body .studio-edit-rich, body .qy-rich-export button').count()
   print_page.pdf(path=str(proof),prefer_css_page_size=True,print_background=True,format='A4')
   print_page.close()
   pdf_text=' '.join(subprocess.check_output(['pdftotext','-layout',str(proof),'-'],text=True).split())
   for value in ['项目进度周报','CSV 批次','Excel 批次','甲;东','甲站','确认实施顺序']:assert pdf_text.count(value)==1,(value,pdf_text)
   docx_payload=export('Word（DOCX）','docx')
   pictures=[item for item in docx_payload['blocks'] if item['type']=='image']
   assert len(pictures)==2 and pictures[0]['data']!=pictures[1]['data']
   assert all(base64.b64decode(item['data'],validate=True).startswith(b'\x89PNG\r\n\x1a\n') for item in pictures)
   dest=evidence/'表格导入_成稿.docx'
   js="const {writeDocx}=require('./electron/office.cjs');const data=JSON.parse(require('node:fs').readFileSync(0,'utf8'));writeDocx(process.argv[1],data.blocks,undefined,undefined,data.pageLayout).catch(e=>{console.error(e);process.exitCode=1});"
   subprocess.run(['node','-e',js,str(dest)],input=json.dumps(docx_payload,ensure_ascii=False),text=True,cwd=Path(__file__).resolve().parents[1],check=True)
   with zipfile.ZipFile(dest) as z:
    xml=z.read('word/document.xml').decode()
    a=[name for name in z.namelist() if name.startswith('word/media/') and name.endswith('.png')]
    assert len(a)==2 and all(z.read(x).startswith(b'\x89PNG\r\n\x1a\n') for x in a)
   assert xml.count('<w:drawing>')==2 and xml.count('项目进度周报')==1 and xml.count('确认实施顺序')==1
   assert '未能导出' not in xml and '编辑组件' not in xml
   assert page.evaluate('qyWrites.length')==0 and sha256(target.read_bytes()).hexdigest()==orig_hash
   print('PASS actual PDF retains both chart titles/categories and final Word contains separate chart images and editable prose; export never writes source',flush=True)
  print('PASS semicolon CSV with quotes and malformed retry; actual XLSX cached zero and cover sheet; independent editable charts persist on reload without writing the original workbook',flush=True)
  browser.close();raise SystemExit(0)
 if '--xlsx-formula-cache-roundtrip' in sys.argv:
  import subprocess,hashlib
  target=evidence/'公式缓存对照.xlsx'
  decode=r"""const Excel=require('exceljs'),{readXlsx}=require('./electron/office.cjs');
  (async()=>{const w=new Excel.Workbook(),draft=w.addWorksheet('草表'),old=w.addWorksheet('保存前'),fresh=w.addWorksheet('重算后');
  draft.addRows([['站点','完成量'],['甲站',6],['乙站','未填']]);
  for(const [sheet,result] of [[old,6],[fresh,18]])
   sheet.addRows([['站点','完成量','基值'],['甲站',{formula:'C2*2',result},9],['乙站',{formula:'C3*2',result:0},0]]);
  await w.xlsx.writeFile(process.argv[1]);console.log(JSON.stringify(await readXlsx(process.argv[1])));})().catch(e=>{console.error(e);process.exitCode=1});"""
  book=json.loads(subprocess.check_output(['node','-e',decode,str(target)],text=True,cwd=Path(__file__).resolve().parents[1]))
  before=hashlib.sha256(target.read_bytes()).hexdigest()
  assert [item['rows'][1][1]['cachedFormulaResult'] for item in book['sheets'][1:]]==['6','18']
  for i,(index,expected,title) in enumerate([(1,'6','工作簿保存值'),(2,'18','工作簿重算后保存值')]):
   start_chart('bar')
   page.evaluate("book=>{window.qyPick='/fixture/公式缓存对照.xlsx';window.qyXlsx=book}",book)
   q('#studio-import').click()
   verify("!document.querySelector('#studio-import').disabled")
   assert q('#studio-sheet').input_value()=='1',q('#studio-import-status').inner_text()
   if index==2:q('#studio-sheet').select_option('2')
   expect(q('#studio-import-status')).to_contain_text('Studio 不会重算')
   assert q('[data-chart-cell="0:1"]').input_value()==expected
   assert q('[data-chart-cell="1:1"]').input_value()=='0'
   q('#studio-title').fill(title)
   q('#studio-insert-button').click()
   q('#utility-modal').wait_for(state='hidden')
   expect(q('#preview .qy-rich-block')).to_have_count(i+1)
  q('#save-button').click()
  expect(q('#saved-state')).to_contain_text('已保存')
  saved=page.evaluate('qyFile')
  charts=[json.loads(x) for x in re.findall(r'(?ms)^(?:~{3,}|'+chr(96)+r'{3,})echarts\n(.*?)\n^(?:~{3,}|'+chr(96)+r'{3,})$',saved)]
  assert {x['title']['text']:x['series'][0]['data'] for x in charts}=={'工作簿保存值':[6,0],'工作簿重算后保存值':[18,0]}
  assert all(x['xAxis']['data']==['甲站','乙站'] for x in charts)
  assert page.evaluate("qyWrites.length===1&&qyWrites[0]==='/fixture/项目进度周报.md'")
  assert hashlib.sha256(target.read_bytes()).hexdigest()==before
  page.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
  expect(q('#preview .qy-rich-block')).to_have_count(2)
  for name in ('工作簿保存值','工作簿重算后保存值'):expect(q('#preview').get_by_text(name,exact=True)).to_be_visible()
  print('PASS skips partially unusable first sheet, never recalculates stale Excel formulas, keeps cached zero in both charts and saves/reopens without touching XLSX',flush=True)
  browser.close();raise SystemExit(0)
 if '--identifier-columns' in sys.argv:
  start_chart('bar')
  pick('/fixture/订单汇总.csv','订单编号,金额\n0017,22\n0018,0')
  verify("!document.querySelector('#studio-import').disabled")
  clean_chart()
  q('#studio-title').fill('订单金额')
  assert q('#studio-category').input_value()=='0' and q('#studio-value').input_value()=='1'
  assert q('[data-chart-cell="0:0"]').input_value()=='0017'
  q('#studio-insert-button').click()
  q('#utility-modal').wait_for(state='hidden')
  expect(q('#preview .qy-rich-block')).to_have_count(1)
  start_chart('bar')
  pick('/fixture/人员编码.csv','站点,工号\n甲站,0042\n乙站,0043')
  verify("!document.querySelector('#studio-import').disabled")
  assert q('#studio-category').input_value()=='0' and q('#studio-value').input_value()==''
  expect(q('#studio-mapping-hint')).to_contain_text('编号不自动当作数值')
  expect(q('#studio-status.error')).to_be_visible()
  expect(q('#studio-insert-button')).to_be_disabled()
  q('#studio-value').select_option('1')
  q('#studio-title').fill('手动选择编码')
  clean_chart()
  q('#studio-insert-button').click()
  q('#utility-modal').wait_for(state='hidden')
  expect(q('#preview .qy-rich-block')).to_have_count(2)
  q('#save-button').click();expect(q('#saved-state')).to_contain_text('已保存')
  specs={x['title']['text']:x for x in [json.loads(raw) for raw in re.findall(r'(?ms)^(?:~{3,}|'+chr(96)+r'{3,})echarts\n(.*?)\n^(?:~{3,}|'+chr(96)+r'{3,})$',page.evaluate('qyFile'))]}
  assert specs['订单金额']['xAxis']['data']==['0017','0018']
  assert specs['订单金额']['series'][0]['data']==[22,0]
  assert specs['手动选择编码']['series'][0]['data']==[42,43]
  print('PASS leading-zero order IDs remain category labels, employee IDs are never auto-measures and explicit selection remains possible',flush=True)
  browser.close();raise SystemExit(0)
 if '--xlsx-schedule-real-dates' in sys.argv:
  import subprocess,hashlib
  target=evidence/'包含真实日期的计划表.xlsx'
  decode=r"""const Excel=require('exceljs'),{readXlsx}=require('./electron/office.cjs');
  (async()=>{const w=new Excel.Workbook(),blank=w.addWorksheet('格式样例'),milestones=w.addWorksheet('里程碑'),tasks=w.addWorksheet('正式任务');
  const d=(day)=>new Date(Date.UTC(2026,11,day)),serial=day=>(d(day).getTime()-Date.UTC(1899,11,30))/86400000;
  blank.addRows([['任务','开始日期','结束日期','事件','日期'],['待填写','待填写','待填写','待填写','待填写']]);
  milestones.addRows([['事件','日期'],['上线',{formula:'DATE(2026,12,5)',result:serial(5)}],['开始',d(3)]]);
  tasks.addRows([['任务','开始日期','结束日期'],['当天验收',d(3),{formula:'DATE(2026,12,3)',result:serial(3)}],['部署',d(4),d(5)]]);
  for(const cell of ['B2','B3'])milestones.getCell(cell).numFmt='yyyy-mm-dd';
  for(const cell of ['B2','C2','B3','C3'])tasks.getCell(cell).numFmt='yyyy-mm-dd';
  await w.xlsx.writeFile(process.argv[1]);console.log(JSON.stringify(await readXlsx(process.argv[1])));})().catch(e=>{console.error(e);process.exitCode=1});"""
  book=json.loads(subprocess.check_output(['node','-e',decode,str(target)],text=True,cwd=Path(__file__).resolve().parents[1]))
  orig=hashlib.sha256(target.read_bytes()).hexdigest()
  assert book['sheets'][1]['rows'][1][1]['cachedFormulaResult']=='2026-12-05 00:00:00'
  for i,(kind,selected,title) in enumerate([('timeline','1','实际里程碑'),('gantt','2','实际甘特')]):
   start_chart(kind)
   page.evaluate("b=>{window.qyPick='/fixture/包含真实日期的计划表.xlsx';window.qyXlsx=b}",book)
   q('#studio-import').click()
   verify("!document.querySelector('#studio-import').disabled")
   assert q('#studio-sheet').input_value()==selected,q('#studio-import-status').inner_text()
   expect(q('#studio-import-status')).to_contain_text('不会重算')
   date=q('[data-chart-cell="0:1"]')
   assert date.input_value()==('2026-12-05' if kind=='timeline' else '2026-12-03')
   q('#studio-title').fill(title)
   clean_chart()
   q('#studio-insert-button').click()
   q('#utility-modal').wait_for(state='hidden')
   expect(q('#preview .qy-rich-block')).to_have_count(i+1)
  q('#save-button').click()
  expect(q('#saved-state')).to_contain_text('已保存')
  charts={x['title']['text']:x for x in [json.loads(raw) for raw in re.findall(r'(?ms)^(?:~{3,}|'+chr(96)+r'{3,})echarts\n(.*?)\n^(?:~{3,}|'+chr(96)+r'{3,})$',page.evaluate('qyFile'))]}
  assert charts['实际里程碑']['yAxis']['data']==['开始','上线']
  assert [x['value'][0] for x in charts['实际里程碑']['series'][0]['data']]==['2026-12-03','2026-12-05']
  assert [x['coords'] for x in charts['实际甘特']['series'][0]['data']]==[[['2026-12-03',0],['2026-12-04',0]],[['2026-12-04',1],['2026-12-06',1]]]
  assert hashlib.sha256(target.read_bytes()).hexdigest()==orig
  assert page.evaluate("qyWrites.length===1&&qyWrites[0]==='/fixture/项目进度周报.md'")
  page.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
  expect(q('#preview .qy-rich-block')).to_have_count(2)
  print('PASS genuine Excel dates and saved date formulas skip placeholders, timeline sorts chronologically, one-day and multi-day Gantt finish dates are inclusive after save/reopen',flush=True)
  browser.close();raise SystemExit(0)
 if '--xlsx-truncation' in sys.argv:
  import subprocess
  target=evidence/'501行数据表.xlsx'
  decode='''const Excel=require('exceljs'),{readXlsx}=require('./electron/office.cjs');
  (async()=>{const w=new Excel.Workbook(),s=w.addWorksheet('业务记录'),good=w.addWorksheet('完整数据'),nodes=w.addWorksheet('节点');
  s.addRow(['来源ID','去向ID','数值']);for(let i=0;i<501;i++)s.addRow(['站点 '+(i+1),'终点',i+1]);
  good.addRows([['地区','数值'],['完整站点',42]]);nodes.addRows([['节点ID','名称'],['key','核心交换']]);
  await w.xlsx.writeFile(process.argv[1]);console.log(JSON.stringify(await readXlsx(process.argv[1])));})().catch(e=>{console.error(e);process.exitCode=1});'''
  workbook=json.loads(subprocess.check_output(['node','-e',decode,str(target)],text=True,cwd=Path(__file__).resolve().parents[1]))
  assert workbook['sheets'][0]['truncated'] and len(workbook['sheets'][0]['rows'])==500
  assert not workbook['sheets'][1]['truncated']
  def import_workbook(value):
   page.evaluate("book=>{window.qyPick='/fixture/501行数据表.xlsx';window.qyXlsx=book}",value)
   q('#studio-import').click()
   verify("!document.querySelector('#studio-import').disabled")
  def expect_refused():
   feedback=q('#studio-import-feedback').inner_text()
   assert '超过读取限制' in feedback and '保留原草稿' in feedback,feedback
  start_chart('bar');clean_chart()
  initial=q('[data-chart-cell="0:1"]').input_value()
  anchor=q('.studio-insert-location').inner_text()
  import_workbook({**workbook,'sheets':workbook['sheets'][:1]})
  expect_refused();clean_chart()
  assert q('[data-chart-cell="0:1"]').input_value()==initial
  assert q('.studio-insert-location').inner_text()==anchor
  import_workbook(workbook);clean_chart()
  assert q('#studio-sheet').input_value()=='1'
  assert q('#studio-sheet option[value="0"]').is_disabled()
  assert q('[data-chart-cell="0:1"]').input_value()=='42'
  assert '跳过不符合要求' in q('#studio-import-status').inner_text()
  close_utility()
  start_chart('graph');clean_chart()
  graph_node=q('[data-chart-cell="0:0"]')
  original_node=graph_node.input_value()
  import_workbook(workbook)
  expect_refused();clean_chart()
  assert graph_node.input_value()==original_node
  assert '# 项目进度周报' in page.evaluate('window.qyFile')
  print('PASS actual 501-row XLSX refuses incomplete standalone chart and topology, skips its disabled sheet when valid data exists, and keeps the draft',flush=True)
  browser.close()
  raise SystemExit(0)
 if '--xlsx-style-padding' in sys.argv:
  import subprocess
  target=evidence/'空白格式不影响作图.xlsx'
  decode='''const Excel=require('exceljs'),{readXlsx}=require('./electron/office.cjs');
  (async()=>{const w=new Excel.Workbook(),unsafe=w.addWorksheet('真实数据超限'),good=w.addWorksheet('只有格式延伸');
  for(const sheet of [unsafe,good]){
    sheet.addRows([['地区','数值'],['站点甲',42],['站点乙',0]]);
    sheet.getCell('AZ2').font={bold:true};sheet.getCell('AZ510').numFmt='0.00';
  }
  unsafe.getCell('B520').value=0;await w.xlsx.writeFile(process.argv[1]);
  console.log(JSON.stringify(await readXlsx(process.argv[1])));})().catch(e=>{console.error(e);process.exitCode=1});'''
  workbook=json.loads(subprocess.check_output(['node','-e',decode,str(target)],text=True,cwd=Path(__file__).resolve().parents[1]))
  assert all(sheet['truncated'] for sheet in workbook['sheets'])
  assert [sheet['chartDataTruncated'] for sheet in workbook['sheets']]==[True,False]
  start_chart('bar');clean_chart()
  page.evaluate("book=>{window.qyPick='/fixture/空白格式不影响作图.xlsx';window.qyXlsx=book}",workbook)
  q('#studio-import').click();verify("!document.querySelector('#studio-import').disabled");clean_chart()
  assert q('#studio-sheet').input_value()=='1'
  assert q('#studio-sheet option[value="0"]').is_disabled()
  assert not q('#studio-sheet option[value="1"]').is_disabled()
  assert q('[data-chart-cell="0:1"]').input_value()=='42' and q('[data-chart-cell="1:1"]').input_value()=='0'
  assert not q('[data-chart-cell="0:2"]').count()
  print('PASS actual styled empty rows and columns do not block chart import, but a hidden off-limit real zero still blocks its sheet',flush=True)
  browser.close()
  raise SystemExit(0)
 if '--xlsx-text-cover' in sys.argv:
  import subprocess
  target=evidence/'多页数据.xlsx'
  decode="""const Excel=require('exceljs'),{readXlsx}=require('./electron/office.cjs');
  (async()=>{const w=new Excel.Workbook(),cover=w.addWorksheet('使用说明'),data=w.addWorksheet('月度数据');
  cover.addRows([['说明','备注'],['适用范围','只供参考'],['填写要求','按月录入']]);
  data.addRows([['月份','数值'],['一月',42],['二月',0]]);
  await w.xlsx.writeFile(process.argv[1]);console.log(JSON.stringify(await readXlsx(process.argv[1])));})().catch(e=>{console.error(e);process.exitCode=1});"""
  workbook=json.loads(subprocess.check_output(['node','-e',decode,str(target)],text=True,cwd=Path(__file__).resolve().parents[1]))
  start_chart('bar');clean_chart()
  page.evaluate("book=>{window.qyPick='/fixture/多页数据.xlsx';window.qyXlsx=book}",workbook)
  q('#studio-import').click()
  verify("!document.querySelector('#studio-import').disabled")
  selected=q('#studio-sheet').input_value()
  assert selected=='1',q('#studio-import-status').inner_text()
  clean_chart()
  assert q('[data-chart-cell="0:1"]').input_value()=='42'
  assert q('[data-chart-cell="1:1"]').input_value()=='0'
  assert '跳过不符合要求的前置工作表' in q('#studio-import-status').inner_text()
  assert not q('#studio-sheet option[value="0"]').is_disabled()
  shot('Excel多表_自动选中可作图工作表')
  page.evaluate("book=>{window.qyXlsx=book}",{**workbook,'sheets':workbook['sheets'][:1]})
  q('#studio-import').click()
  verify("!document.querySelector('#studio-import').disabled")
  assert '可切换工作表或补充数据' in q('#studio-import-status').inner_text()
  assert q('[data-chart-cell="0:1"]').input_value()=='只供参考'
  assert q('#studio-insert-button').is_disabled()
  print('PASS actual Excel text-cover is skipped by default; text-only workbook opens editable data without inserting an invalid chart',flush=True)
  browser.close()
  raise SystemExit(0)
 for chart,name,header,row,kind in kits:
  start_chart(chart)
  clean_chart()
  assert q('#utility-title').inner_text()=='编辑'+name
  assert q('#studio-import').is_visible()
  anchor=q('.studio-insert-location').inner_text()
  pick('/fixture/空文件.csv','')
  if baseline:
   verify("document.querySelector('#studio-status').classList.contains('error')")
   print(chart,'empty:',q('#studio-status').inner_text(),flush=True)
  else:
   q('#studio-import-feedback').wait_for()
   assert '文件为空' in q('#studio-import-feedback').inner_text()
   assert page.evaluate('window.qyUsedChartPicker') is True
  clean_chart()
  pick('/fixture/仅表头.csv',header)
  if baseline:
   verify("document.querySelector('#studio-status').classList.contains('error')")
   print(chart,'header-only:',q('#studio-status').inner_text(),flush=True)
  else:
   verify("document.querySelector('#studio-import-feedback')?.textContent.includes('只有表头')")
   assert '原草稿' in q('#studio-import-feedback').inner_text()
  assert q('.studio-insert-location').inner_text()==anchor
  if chart=='bar' and not baseline:
   verify("!document.querySelector('.toast')")
   shot('13_空表提示·保留草稿')
  pick('/fixture/'+name+'验收.csv',header+'\n'+row)
  verify("!document.querySelector('#studio-insert-button').disabled&&document.querySelector('#studio-import-status').textContent.includes('验收.csv')")
  if not baseline: assert q('#studio-import-feedback').is_hidden()
  assert q('.studio-insert-location').inner_text()==anchor
  if not baseline:
   col=0 if chart=='graph' else 2 if chart in ['sankey','gantt'] else 1
   field=q('[data-chart-cell="0:'+str(col)+'"]')
   prior=field.input_value()
   wrong='' if chart=='graph' else '2026-02-30' if chart in ['timeline','gantt'] else '-3' if chart in ['sankey','pie','donut'] else '无效'
   field.fill(wrong)
   q('#studio-status.error').wait_for()
   assert q('#studio-insert-button').is_disabled()
   assert '第 1 行' in q('#studio-status').inner_text()
   if chart=='bar':
    pick('/fixture/错误JSON.json','[{"地区":1,}]')
    q('#studio-import-feedback').wait_for()
    assert 'JSON 格式不正确' in q('#studio-import-feedback').inner_text()
    assert q('.studio-quick-locate').is_visible()
   q('.studio-quick-locate').click()
   assert field.evaluate('e=>e===document.activeElement')
   field.fill(prior)
   clean_chart()
   if chart=='bar':
    pick(None,None)
    verify("!document.querySelector('#studio-import').disabled")
    assert q('#studio-import-feedback').is_hidden()
  q('#studio-insert-button').click()
  verify("!!document.querySelector('#preview .qy-chart-canvas svg')")
  verify("window.qySession?.tabs[0]?.content?.includes('"+('```graph' if chart=='graph' else '```echarts')+"')")
  content=page.evaluate("window.qySession.tabs[0].content")
  b=re.search(r'```(graph|echarts)\n(.*?)\n```',content,re.S)
  spec=json.loads(b.group(2))
  assert (b.group(1) if chart=='graph' else spec['series'][0]['type'])==kind
  for value in row.split(','):
   if not value.isdigit() and not (chart=='gantt' and value=='2026-12-03'):
    assert value in b.group(2),(chart,b.group(2),value)
  page.keyboard.press('Control+z')
  verify("!document.querySelector('#preview .qy-rich-block')")
  verify("!window.qySession.tabs[0].content.includes('```echarts')&&!window.qySession.tabs[0].content.includes('```graph')")
  print('PASS',chart,'sample, empty import protection, actual CSV, insert and one undo',flush=True)
 if not baseline:
  start_chart('bar')
  clean_chart()
  formula_book={'name':'公式结果.xlsx','sheets':[{'name':'汇总','truncated':False,'rows':[
   [{'value':'地区'},{'value':'数值'}],
   [{'value':'台州'},{'value':'=21*2','cachedFormulaResult':'42'}],
   [{'value':'宁波'},{'value':'=1-1','cachedFormulaResult':'0'}],
  ]}]}
  page.evaluate("book=>{window.qyPick='/fixture/公式结果.xlsx';window.qyXlsx=book}",formula_book)
  q('#studio-import').click()
  verify("document.querySelector('#studio-import-status').textContent.includes('上次保存的结果')")
  clean_chart()
  assert q('[data-chart-cell="0:1"]').input_value()=='42'
  assert q('[data-chart-cell="1:1"]').input_value()=='0'
  q('#studio-insert-button').click()
  verify("!!document.querySelector('#preview .qy-chart-canvas svg')")
  verify("window.qySession?.tabs[0]?.content?.includes('```echarts')")
  content=page.evaluate("window.qySession.tabs[0].content")
  spec=json.loads(re.search(r'```echarts\n(.*?)\n```',content,re.S).group(1))
  assert spec['series'][0]['data']==[42,0] and spec['xAxis']['data']==['台州','宁波']
  page.keyboard.press('Control+z')
  verify("!document.querySelector('#preview .qy-rich-block')")
  print('PASS quick chart inserts only saved Excel results including zero and can undo',flush=True)
  for chart in ('timeline','gantt'):
   start_chart(chart)
   clean_chart()
   data=cover_fixtures[chart]
   page.evaluate("book=>{window.qyPick='/fixture/模板加封面.xlsx';window.qyXlsx=book}",data)
   q('#studio-import').click()
   verify("document.querySelector('#studio-import-status').textContent.includes('跳过不符合要求')")
   clean_chart()
   assert q('#studio-sheet').input_value()=='1'
   q('#studio-sheet').select_option('0')
   assert q('#studio-sheet').input_value()=='1'
   assert '已保留原工作表' in q('#studio-import-feedback').inner_text()
   clean_chart()
   if chart=='timeline':
    q('#studio-quick-expand').click()
    verify("!document.querySelector('.toast')")
    shot('14_时间线·选错工作表保留预览')
   q('#utility-modal button').filter(has_text='取消').click()
   print('PASS '+chart+' ignores nonempty cover, rejects wrong sheet and keeps current draft',flush=True)
 browser.close()
