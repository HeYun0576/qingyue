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
 getStudioTray:async()=>({supported:false,enabled:false}),getUserSettings:async()=>({}),toFileUrl:()=>'',listStudioAssets:async()=>[],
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
 expect(q('#studio-authoring-layout').get_by_text('两个视图，共用一份正文', exact=True)).to_have_count(0)
 keys=['ai','templates','charts','assets','mindmap','whiteboard']
 sizes=[]
 closed=q('.workspace').bounding_box(); closed_body=q('#preview-scroll').bounding_box(); closed_paper=q('#preview').bounding_box()
 assert abs((closed_body['x']+closed_body['width']/2)-(closed_paper['x']+closed_paper['width']/2))<=6
 if w==1320:
  p.locator('#toast-region').evaluate("e=>e.replaceChildren()")
  p.screenshot(path=str(out/'Centered-1320.png'))
 for key in keys:
  button=q(f'[data-studio-module="{key}"]');button.click()
  expect(button).to_have_attribute('aria-expanded','true')
  card=q('#studio-insert-panel');expect(card).to_be_visible()
  if key=='ai':
   expect(q('[data-ai-settings]')).to_be_visible()
   assert button.locator('svg.studio-robot-glyph').count()==1 and button.inner_text()=='AI 创作'
  p.wait_for_function("()=>getComputedStyle(document.querySelector('.app-shell')).backgroundColor===getComputedStyle(document.querySelector('#preview-scroll')).backgroundColor")
  if w>650:
   p.wait_for_function("()=>Math.abs(document.querySelector('#studio-insert-panel').getBoundingClientRect().top-document.querySelector('#studio-visual-bar').getBoundingClientRect().bottom-6)<=1")
  box=card.bounding_box(); doc=q('#preview-scroll').bounding_box(); area=q('.workspace').bounding_box(); rail=q('#studio-rail').bounding_box()
  print(w,key,box,doc,flush=True)
  if w>650:
   assert doc['x']+doc['width']+4<=box['x'], (key,doc,box)
   assert doc['width']<closed_body['width'] and box['x']+box['width']<=rail['x'],(key,doc,box,rail)
   paper=q('#preview').bounding_box()
   assert paper['x']+paper['width']/2<closed_paper['x']+closed_paper['width']/2,(key,closed_paper,paper)
   assert box['y']+box['height']<=doc['y']+doc['height'],(key,doc,box)
   for bar in [q('#studio-authoring-layout'),q('#studio-visual-bar')]:
    b=bar.bounding_box()
    assert abs(b['x']+b['width']-rail['x'])<=2,(key,b,rail)
    assert p.evaluate("([x,y])=>Boolean(document.elementFromPoint(x,y)?.closest('#studio-authoring-layout,#studio-visual-bar'))",[rail['x']-3,b['y']+b['height']/2]),(key,b)

  else:
   assert area['y']+area['height']+4<=box['y'] and abs(doc['width']-closed_body['width'])<=1,(key,doc,box)
  assert int(card.evaluate("e=>e.scrollWidth-e.clientWidth"))<=1,(key,card.evaluate("e=>[e.scrollWidth,e.clientWidth]"))
  sizes.append((box['width'],box['height']))
  if key=='templates':
   initial=q('.app-shell').get_attribute('data-studio-panel-mode')
   q('#studio-panel-presentation').click();assert card.bounding_box()==box
   assert q('.app-shell').get_attribute('data-studio-panel-mode')!=initial
   q('#studio-panel-presentation').click();assert card.bounding_box()==box
   p.screenshot(path=str(out/('Template-'+str(w)+'.png')))
  if key=="assets":
   card.get_by_role("button",name="图片",exact=True).click()
   thumb=card.locator(".studio-asset-card img").first
   expect(thumb).to_be_visible()
   assert thumb.bounding_box()["height"]==64
   p.screenshot(path=str(out/("Assets-"+str(w)+".png")))
   q("#studio-panel-presentation").click();assert thumb.bounding_box()["height"]==64
   q("#studio-panel-presentation").click()
  if key=='ai':
   p.locator('#toast-region').evaluate("e=>e.replaceChildren()")
   p.screenshot(path=str(out/('AI-'+str(w)+'.png')))
   if w>650:
    surface=q('.app-shell').evaluate("e=>getComputedStyle(e).backgroundColor")
    assert surface==q('#preview-scroll').evaluate("e=>getComputedStyle(e).backgroundColor")
    assert p.evaluate("([x,y])=>['app-shell','workspace'].some(cls=>document.elementFromPoint(x,y)?.classList.contains(cls))",[box['x']-4,box['y']+80])
    scroll=q('#preview-scroll')
    scroll.evaluate("e=>e.scrollTop=120")
    p.wait_for_timeout(120)
    assert abs(card.bounding_box()['y']-box['y'])<=1
    scroll.evaluate("e=>e.scrollTop=0")
   q('#studio-panel-presentation').click()
   assert card.bounding_box()==box
   q('#studio-panel-presentation').click()
 assert len(set(sizes))==1,sizes
 q('[data-studio-module="whiteboard"]').click()
 expect(q('#studio-insert-panel')).to_be_hidden()
 assert q('.workspace').bounding_box()==closed
 assert abs(q('#preview').bounding_box()['x']-closed_paper['x'])<=1
 if w>650:
  q('#studio-page-mode').click()
  q('#preview .studio-document-sheet').first.wait_for()
  q('[data-studio-module="ai"]').click()
  p.wait_for_function("()=>Math.abs(document.querySelector('#studio-insert-panel').getBoundingClientRect().top-document.querySelector('#studio-visual-bar').getBoundingClientRect().bottom-6)<=1")
  assert q('#preview-scroll').bounding_box()['x']+q('#preview-scroll').bounding_box()['width']<q('#studio-insert-panel').bounding_box()['x']
  q('#studio-flow-mode').click()
  p.wait_for_function("()=>Math.abs(document.querySelector('#studio-insert-panel').getBoundingClientRect().top-document.querySelector('#studio-visual-bar').getBoundingClientRect().bottom-6)<=1")
  print('PASS page and flow keep the same gap below the writing toolbar',flush=True)
 assert not errs,errs
 print('PASS',w,flush=True)
 browser.close()
