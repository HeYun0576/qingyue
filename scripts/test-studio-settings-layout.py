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
bootstrap=r"""
(()=>{if(top!==self)return;
 const path='/fixture/工作区交付周报.md';
 window.markdown=localStorage.getItem('qy-ai-fixture')??FIXTURE;
 localStorage.setItem('qingyue-studio-ai-profile',localStorage.getItem('qingyue-studio-ai-profile')??'local-id');
 window.profileTests=[];window.discoveries=[];
 window.calls=[];window.cancellations=[];window.progress=new Set();window.studioSession=null;window.fakeRevision=1;
 const revision=()=>({revision:String(window.fakeRevision).padStart(64,'a'),size:window.markdown.length,modifiedAt:window.fakeRevision});
 const models=[{id:'local-id',name:'测试本地模型',mode:'local',baseUrl:'http://127.0.0.1:11434/v1',model:'fixture',hasKey:false,keyStorage:'none'},{id:'cloud-id',name:'测试云端模型',mode:'cloud',baseUrl:'https://example.invalid/v1',model:'fixture-cloud',hasKey:true,keyStorage:'session'}];
 const bridge={
 takeStartupFiles:async()=>[path],rendererReady:async()=>[],loadSession:async()=>window.studioSession,
 saveSession:async data=>(window.studioSession=data),archiveSession:async()=>null,saveHistory:async()=>null,
 readFile:async()=>({path,name:'工作区交付周报.md',content:window.markdown,encoding:'utf8',...revision()}),
 statFile:async()=>({isFile:true,...revision()}),
 writeFile:async v=>{window.markdown=v.content;localStorage.setItem('qy-ai-fixture',v.content);window.fakeRevision++;return revision();},
 getAssociationStatus:async()=>({registered:false}),getAppInfo:async()=>({version:'0.9.0-alpha.1'}),getFullscreen:async()=>false,getUpdateState:async()=>({status:'idle'}),
 getStudioTray:async()=>({supported:true,enabled:false}),setStudioTray:async enabled=>{window.trayChanged=enabled;return {supported:true,enabled}},quitStudio:async()=>{},getUserSettings:async()=>({}),toFileUrl:()=>'',listStudioAssets:async()=>[],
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
 studioAiRun:async({requestId,profileId,context})=>{
  window.calls.push({requestId,profileId,context});progress.forEach(cb=>cb({requestId,phase:'receiving'}));
  const t=context.prompt, blocks=context.blocks, target=blocks.find(b=>b.editable)?.id;
  if(t.includes('换成折线'))return {kind:'edit',summary:'保留原数据，已把柱状图改成折线。',operations:[{type:'changeChartType',target:blocks.find(b=>b.chartType)?.id,chart:'line'}]};
  if(t.includes('生成一段结论'))return {kind:'edit',summary:'已在选中段落后生成结论。',operations:[{type:'insertAfter',target,text:'本周结论：继续按计划交付。'}]};
  if(t.includes('出图'))return {kind:'edit',summary:'已使用表格原值生成柱状图。',operations:[{type:'insertChart',target,id:context.data.id,chart:'bar'}]};
  if(t.includes('假操作'))return {kind:'edit',summary:'不可信操作',operations:[{type:'replace',target:'unauthorized-block',text:'绝不写入'}]};
  if(t.includes('插入示例'))return {kind:'edit',summary:'插入正式示例。',operations:[{type:'insertExample',target,id:'mermaid-26'}]};
  if(t.includes('删除这一段'))return {kind:'edit',summary:'删掉了选中的一段。',operations:[{type:'delete',target}]};
  if(t.includes('延迟'))await new Promise(r=>setTimeout(r,1300));
  return {kind:'edit',summary:'已直接更新当前正文。',operations:[{type:'replace',target,text:t.includes('继续改')?'已经改为精简纪要，保留人工补充。':t.includes('延迟')?'延迟的内容绝不应出现':'AI 完成了正文的第一次改写。'}]};
 },
 };
 window.qingyue=new Proxy(bridge,{get:(t,k)=>k in t?t[k]:String(k).startsWith('on')?()=>{}:async()=>null});
})()
""".replace("FIXTURE",json.dumps(fixture,ensure_ascii=False))
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('QY_CHROMIUM'),args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-zygote'])
 p=browser.new_page(viewport={'width':w,'height':int(sys.argv[3]) if len(sys.argv)>3 else 860});p.set_default_timeout(9000);errs=[];p.on('pageerror',lambda e:errs.append(str(e)))
 if not dist.startswith('http'):
  def route(r):
   request=r.request.url.split('https://qingyue-ai.local/')[1].split('?')[0] or 'index.html';f=Path(dist)/request
   r.fulfill(path=str(f),content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream') if f.is_file() else r.fulfill(status=404,body='not found')
  p.route('https://qingyue-ai.local/**',route)
 p.add_init_script(bootstrap)
 p.goto(dist if dist.startswith('http') else 'https://qingyue-ai.local/')
 q=p.locator; expect(q('.app-shell')).to_have_attribute('data-ready','true')
 q('#studio-visual-button').click();expect(q('#preview')).to_have_attribute('data-studio-visual-ready','true')
 q('[data-studio-module="ai"]').click()
 gear=q('[data-ai-settings]')
 expect(gear).to_be_visible()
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
 if '--keyboard' in sys.argv:
  def walk_inside(count,key):
   for _ in range(count):
    p.keyboard.press(key)
    focus=p.evaluate("()=>[!!document.activeElement?.closest('#settings-modal'),document.activeElement?.id,document.activeElement?.textContent?.slice(0,50)]")
    assert focus[0],(key,focus)
   print('PASS keyboard stayed inside settings for',key,count,'steps',flush=True)
  walk_inside(28,'Tab')
  walk_inside(28,'Shift+Tab')
  q('#settings-update-toggle').click()
  expect(q('#settings-update-popover')).to_be_visible()
  walk_inside(20,'Tab')
  walk_inside(20,'Shift+Tab')
  q('#settings-general-tab').click()
  walk_inside(45,'Tab')
  walk_inside(45,'Shift+Tab')
  p.keyboard.press('Escape')
  if q('#settings-modal').is_visible():p.keyboard.press('Escape')
  expect(gear).to_be_focused()
  assert not errs,errs
  print('PASS general, AI and update controls keep forward and backward keyboard focus inside; Escape restores entry',flush=True)
  browser.close();sys.exit(0)

 q('[data-ai-preset]').select_option('modelscope')
 expect(q('[data-ai-url]')).to_have_value('https://api-inference.modelscope.cn/v1')
 expect(q('[data-ai-proxy-mode]')).to_have_value('system')
 q('[data-ai-proxy-mode]').select_option('manual')
 q('[data-ai-proxy]').fill('127.0.0.1:7897')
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
 assert p.evaluate("discoveries[0].usingDraft && discoveries[0].proxy==='127.0.0.1:7897' && calls.length===0")
 if p.viewport_size['height']<=600:
  save=q('[data-ai-profile-form]').get_by_role('button',name='保存连接')
  at_point='e=>{const r=e.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest("button")===e}'
  pane=q('#settings-scroll')
  pane.evaluate('e=>e.scrollTop=0')
  assert save.evaluate(at_point),'Save must remain in reach at the start of a cloud connection form'
  pane.evaluate('e=>e.scrollTop=e.scrollHeight')
  assert save.evaluate(at_point),'Save must stay in reach with a model list and manual proxy expanded'
  # A workspace notice must not cover the sticky Save button, even if pointer
  # events already pass through. Keep the live region and settings feedback.
  notice=p.locator('#toast-region').evaluate_handle("region=>{const n=document.createElement('div');n.className='toast normal visible';n.id='fixture-workspace-notice';n.textContent='已打开 工作区交付周报.md';region.append(n);return n}")
  expect(q('#fixture-workspace-notice')).to_have_css('opacity','0',timeout=1500)
  p.screenshot(path=str(out/f'设置_云端连接_最小窗口_{w}.png'),animations='disabled')
  print('PASS cloud form keeps save accessible in a short window with model list and proxy',flush=True)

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
 original=q('.settings-card').bounding_box()
 nav=q('.studio-settings-nav').bounding_box()
 pane=q('#settings-scroll').bounding_box()
 assert nav['x']+nav['width']<=pane['x']+1 if w>780 else nav['y']+nav['height']<=pane['y']+1
 q('#settings-general-tab').click();expect(q('#appearance-title')).to_be_visible()
 expect(q('#studio-tray-settings')).to_be_visible()
 assert q('#settings-general-pane').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
 q('#studio-tray-toggle').check()
 expect(q('#studio-tray-feedback')).to_have_text('已保存')
 assert p.evaluate('trayChanged===true')
 q('#theme-select').select_option('dark')
 expect(q('.app-shell')).to_have_attribute('data-theme','dark')
 p.wait_for_timeout(2600)
 p.screenshot(path=str(out/f'设置_通用_深色_{w}.png'),animations='disabled')
 q('#theme-select').select_option('light')
 q('#settings-scroll').evaluate('e=>e.scrollTop=0')
 p.screenshot(path=str(out/f'设置_通用_{w}.png'),animations='disabled')
 q('#settings-ai-tab').click()
 assert q('.settings-card').bounding_box()==original
 assert q('button[type=submit]').filter(has_text='保存连接').evaluate('e=>{const r=e.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest("button")===e}')
 p.screenshot(path=str(out/f'设置_AI创作_{w}.png'),animations='disabled')
 assert q('#settings-ai-pane').evaluate("e=>e.scrollWidth<=e.clientWidth+1")
 if w>=1000:p.screenshot(path=str(out/'轻阅Studio_AI创作设置.png'),animations='disabled')
 key=q('[data-ai-key]');key.fill('fixture-unused-secret')
 p.keyboard.press('Escape')
 expect(gear).to_be_focused()
 if p.viewport_size['height']<=600:
  expect(q('#fixture-workspace-notice')).to_have_css('opacity','1')
  notice.evaluate('n=>n.remove()')
  print('PASS workspace notice does not cover settings and reappears after close',flush=True)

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

 assert not errs, errs
 print("settings PASS", w)
