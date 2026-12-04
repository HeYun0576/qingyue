from time import monotonic,sleep
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import json,mimetypes,sys,os,re,xml.etree.ElementTree as ET
base=Path(__file__).resolve().parents[1]
out=Path(os.environ.get('QY_AI_SCREENSHOTS',Path.cwd()));out.mkdir(parents=True,exist_ok=True);root=Path(sys.argv[1]).resolve()
fixture='# 工作区验收\n\n记录本周进展、关键变化与下一步安排。\n\n---\n\n## 一、本周进展\n\n- 整理阶段成果，完成设计评审记录。\n- 汇总主要指标，按周查看变化。\n\n## 二、下周安排\n\n确认实施顺序，补齐验证记录。\n\n```text\n保护代码。\n```\n'
if '--document' in sys.argv:fixture=next(base.glob('QingYue_2.0_*渲染测试*.md')).read_text()
examples=json.loads((base/'src/studio/rich-examples.json').read_text())
by={x['id']:x for x in examples}
fence=lambda x:'~~~'+x['kind']+'\n'+x['source']+'\n~~~'
if '--size' in sys.argv:fixture='# 图块响应式验收\n\n'+fence(by['echarts-3'])+'\n\n图表边界\n\n'+fence(by['dashboard-37'])+'\n\n'+fence(by['mermaid-26'])+'\n'
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('QY_CHROMIUM'),args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-zygote'])
 page=browser.new_page(viewport={'width':int(sys.argv[2]) if len(sys.argv)>2 else 1320,'height':781});page.set_default_timeout(11000)
 page.on('dialog',lambda dialog:dialog.accept())
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('console',lambda m:print("CONSOLE",m.text[:400],flush=True) if m.type=='error' else None)
 def serve(route):
  f=route.request.url.split('https://qingyue.local/')[1].split('?')[0] or 'index.html'
  p=root/f
  if p.is_file():route.fulfill(path=p,content_type=mimetypes.guess_type(str(p))[0] or 'application/octet-stream')
  else:route.fulfill(status=404,body='Not found')
 page.route('https://qingyue.local/**',serve)
 page.add_init_script("""
 (()=>{if(window.top!==window)return;const file='/fixture/项目进度周报.md';window.qyPick=file;window.qyCsv=DATA_CSV;window.qyXlsx=DATA_XLSX;window.qyFile=localStorage.getItem('document')||FIXTURE;window.qySession=JSON.parse(localStorage.getItem('session')||'null');const rev=()=>({revision:'a'.repeat(64),size:window.qyFile.length,modifiedAt:1});
 const mock={
  takeStartupFiles:async()=>[file],rendererReady:async()=>[],loadSession:async()=>window.qySession,
  saveSession:async s=>{window.qySession=s;localStorage.setItem('session',JSON.stringify(s));return s},archiveSession:async()=>null,
  readFile:async p=>({name:p.split('/').pop(),path:p,content:/\\.(csv|tsv|json)$/i.test(p)?window.qyCsv:window.qyFile,encoding:'utf8',...rev()}), readXlsx:async()=>window.qyXlsx,
  statFile:async()=>({isFile:true,...rev()}),openChartDataDialog:async()=>{window.qyUsedChartPicker=true;if(window.qyPickDelay)await new Promise(r=>setTimeout(r,window.qyPickDelay));return window.qyPick},openDialog:async()=>{if(window.qyPickDelay)await new Promise(r=>setTimeout(r,window.qyPickDelay));return window.qyPick},
  writeFile:async x=>{window.qyFile=x.content;localStorage.setItem('document',x.content);return rev()},saveHistory:async()=>null,
  getAppInfo:async()=>({version:'0.9.0-alpha.1'}),getFullscreen:async()=>false,
  getStudioTray:async()=>({supported:false,enabled:false}),getUpdateState:async()=>({status:'idle'}),listStudioAssets:async()=>[],
  saveAsDialog:async name=>{window.qySuggested=name;return '/fixture/'+name},
  writeBinary:async payload=>{window.qyBinary={path:payload.path,bytes:Array.from(payload.data)};return {path:payload.path}},

  exportHtml:async payload=>{window.qyPublication=payload;return {path:payload.path}},
  exportPdf:async payload=>{window.qyPdf=payload;return {path:payload.path}},
  writeDocx:async payload=>{window.qyWord=payload;return {path:payload.path}},
  toFileUrl:()=>'',readWhiteboardLibrary:async()=>[],writeWhiteboardLibrary:async()=>null,
 };
 window.qingyue=new Proxy(mock,{get(t,k){return k in t?t[k]:String(k).startsWith('on')?()=>{}:async()=>null;}});
 })();
 """.replace('FIXTURE',json.dumps(fixture,ensure_ascii=False)).replace('DATA_CSV','null').replace('DATA_XLSX','null'))
 page.goto('https://qingyue.local/')
 page.wait_for_selector('.app-shell[data-ready=true]')
 def q(s):return page.locator(s)
 def verify(s):
  deadline=monotonic()+11
  while monotonic()<deadline:
   if page.evaluate(s):return
   sleep(.065)
  raise AssertionError(s)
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
 if '--document' not in sys.argv:
  q('#studio-visual-button').click()
  q('#preview[data-studio-visual-ready=true]').wait_for()








 work=q('.studio-example-preview')
 def svg():return work.locator('svg.studio-visual-inline-svg')
 def wait():
  q('[data-example-insert]:enabled').wait_for(timeout=14000)
  svg().wait_for()
 def draft():return q('.studio-example-config textarea[aria-label="内部图表数据"]').input_value()
 def scene():return ET.fromstring(draft())
 def tb(name):return q('.studio-chart-canvas-toolbar').get_by_role('button',name=name,exact=True)
 def open_example(key):
  open_panel('charts')
  q('.studio-gallery-tabs button').filter(has_text='全部图表').click()
  q('[data-studio-example="'+key+'"]').click()
  wait()
 def coords(loc):
  loc.scroll_into_view_if_needed()
  b=loc.bounding_box()
  assert b and b['width'] and b['height'],loc
  return b['x']+b['width']/2,b['y']+b['height']/2
 def drag(loc,dx,dy):
  x,y=coords(loc)
  page.mouse.move(x,y);page.mouse.down()
  page.mouse.move(x+dx,y+dy,steps=10);page.mouse.up()
  wait()
 def pick(loc,shift=False):
  x,y=coords(loc)
  if shift:page.keyboard.down('Shift')
  try:page.mouse.click(x,y)
  finally:
   if shift:page.keyboard.up('Shift')
 def each(name):
  return [x for x in scene().iter() if x.tag.endswith('}'+name)]
 def by_node(i):return next(e for e in scene().iter() if e.get('data-studio-node')==i)
 def by_edge(a,b):return next(e for e in each('path') if e.get('data-studio-from')==a and e.get('data-studio-to')==b)
 def links():return [e for e in each('path') if e.get('data-studio-from')]
 open_example('svg-1')
 if '--keyboard-svg-connect' in sys.argv:
  connect=tb('连接');connect.focus();page.keyboard.press('Enter')
  for node_id,key in [('arch-2','Enter'),('arch-4','Space')]:
   target=svg().locator('[data-studio-node="'+node_id+'"] > rect')
   assert target.get_attribute('tabindex')=='0'
   target.focus();expect(target).to_be_focused()
   page.keyboard.press(key)
  wait()
  assert len(links())==10 and any(e.get('data-studio-from')=='arch-2' and e.get('data-studio-to')=='arch-4' and e.get('marker-end') for e in links())
  expect(svg().locator('[data-studio-node="arch-4"] > rect')).to_be_focused()
  shot('SVG键盘连接_焦点保持')
  q('[data-example-insert]').click();q('#utility-modal').wait_for(state='hidden')
  q('#save-button').click()
  page.wait_for_function("()=>Boolean(localStorage.getItem('document'))")
  stored=page.evaluate("localStorage.getItem('document')")
  persisted=ET.fromstring(re.search(r'~~~svg\n(.*?)\n~~~',stored,re.S).group(1))
  assert any(e.get('data-studio-from')=='arch-2' and e.get('data-studio-to')=='arch-4' for e in persisted.iter())
  print('PASS keyboard starts Connect, chooses two SVG endpoints by Enter/Space, restores focus, inserts and saves real link',flush=True)
  browser.close();sys.exit(0)

 if '--keyboard-svg-nudge' in sys.argv:
  node=svg().locator('[data-studio-node="arch-0"] > rect')
  assert node.get_attribute('tabindex')=='0'
  node.focus();expect(node).to_be_focused()
  edge=by_edge('arch-0','arch-1').get('d')
  for key,expected in [('ArrowRight',1),('ArrowRight',2),('Shift+ArrowRight',12)]:
   page.keyboard.press(key)
   wait()
   move=by_node('arch-0').get('transform','')
   dx=sum(float(x) for x in re.findall(r'translate\(([+-]?[0-9.]+) [+-]?[0-9.]+\)',move))
   assert dx==expected,(key,move,dx)
   expect(node).to_be_focused()
  assert by_edge('arch-0','arch-1').get('d')!=edge
  shot('SVG键盘微调_焦点保持')
  q('[data-example-insert]').click();q('#utility-modal').wait_for(state='hidden')
  q('#save-button').click();page.wait_for_function("(localStorage.getItem('document')||'').includes('translate(10 0)')")
  print('PASS focused SVG node moves repeatedly with arrow keys, retains focus and connector geometry, and saves',flush=True)
  browser.close();sys.exit(0)

 assert len(each('g'))==7 and len(links())==9,(len(each('g')),len(links()),draft())
 old=by_edge('arch-0','arch-1').get('d')
 drag(svg().locator('[data-studio-node="arch-0"] > rect'),45,7)
 assert by_node('arch-0').get('transform').startswith('translate('),draft()
 assert old!=by_edge('arch-0','arch-1').get('d'), draft()
 print('PASS architecture group moves as a unit and existing connector updates',flush=True)
 q('.studio-chart-canvas-toolbar').get_by_label('新增图形类型').select_option('ellipse')
 tb('添加形状').click();wait()
 drag(svg().locator(':scope > ellipse').last, -45, 16)
 assert each('ellipse')[-1].get('transform','').startswith('translate(')
 tb('连接').click()
 pick(svg().locator(':scope > ellipse').last)
 pick(svg().locator('[data-studio-node="arch-0"] > rect'))
 wait()
 assert len(links())==10,draft()
 assert any(e.get('data-studio-to')=='arch-0' and e.get('marker-end') for e in links())
 before_group=len(each('g'))
 q('.studio-chart-canvas-toolbar').get_by_label('新增图形类型').select_option('rect')
 tb('添加形状').click();wait()
 drag(svg().locator(':scope > rect').last,55,8)
 pick(svg().locator(':scope > ellipse').last)
 pick(svg().locator(':scope > rect').last,shift=True)
 tb('编组').click();wait()
 assert len(each('g'))==before_group+1
 group=svg().locator(':scope > g[data-studio-group]').last
 assert group.locator(':scope > ellipse').count()==1
 drag(group.locator(':scope > ellipse'),-12,12)
 group=svg().locator(':scope > g[data-studio-group]').last
 assert group.get_attribute('transform').startswith('translate(')
 pick(group.locator(':scope > ellipse'));tb('取消编组').click();wait()
 assert len(each('g'))==before_group
 pick(svg().locator(':scope > ellipse').last);tb('置于顶层').click();wait()
 assert list(scene())[-1].tag.endswith('}ellipse')
 pick(svg().locator(':scope > ellipse').last);tb('删除所选图形').click();wait()
 assert len(each('ellipse'))==0 and len(links())==9
 tb('撤销图形操作').click();wait()
 assert len(each('ellipse'))==1 and len(links())==10
 tb('重做图形操作').click();wait()
 assert len(each('ellipse'))==0 and len(links())==9
 tb('撤销图形操作').click();wait()
 print('PASS add, place, bind, group, move group, ungroup, layer, delete with links, undo/redo',flush=True)
 # Direct label editing remains usable inside grouped shapes.
 label=svg().locator('[data-studio-node="arch-0"] text').first
 label.dblclick()
 work.get_by_role('textbox',name='在图上编辑文字').fill('新版文档节点')
 work.get_by_role('textbox',name='在图上编辑文字').press('Enter')
 wait();assert '新版文档节点' in draft(),draft()
 if int(sys.argv[2])>=1200:
  box=svg().bounding_box()
  for selector,xpos,ypos in [(':scope > ellipse',.17,.23),(':scope > rect:not(:first-child)',.83,.22)]:
   loc=svg().locator(selector).last
   x,y=coords(loc)
   drag(loc,box['x']+xpos*box['width']-x,box['y']+ypos*box['height']-y)
 shot('轻阅Studio_架构图自由布局')
 q('[data-example-insert]').click();q('#utility-modal').wait_for(state='hidden')
 q('#save-button').click();page.wait_for_function("(localStorage.getItem('document')||'').includes('新版文档节点')")
 saved=page.evaluate("localStorage.getItem('document')")
 assert saved and '新版文档节点' in saved and 'data-studio-from' in saved,saved
 page.reload();q('.app-shell[data-ready=true]').wait_for()
 if q('#preview').get_attribute('data-studio-visual-ready')!='true':q('#studio-visual-button').click()
 q('#preview .qy-rich-block').first.wait_for()
 q('#preview .studio-edit-rich').first.click()
 wait();assert len(links())==10 and '新版文档节点' in draft() and by_node('arch-0').get('transform')
 close_utility()
 print('PASS saved Markdown and reopened original chart with editable nodes and connections',flush=True)
 open_example('svg-35')
 q('.studio-chart-canvas-toolbar').get_by_label('新增图形类型').select_option('circle')
 tb('添加形状').click();wait()
 drag(svg().locator(':scope > circle').last,32,-16)
 assert each('circle')[-1].get('transform','').startswith('translate(')
 close_utility()
 print('PASS another SVG (FEC) shares free move',flush=True)
 assert not errors,errors
 browser.close()
