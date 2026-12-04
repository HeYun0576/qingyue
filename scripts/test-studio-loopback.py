from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urlsplit
import json,mimetypes,os,subprocess,sys,tempfile

root=Path(sys.argv[1]).resolve()
scripts=Path(__file__).resolve().parent
repo=scripts.parent
out=Path(os.environ.get('QY_AI_SCREENSHOTS','.')).resolve()
out.mkdir(parents=True,exist_ok=True)
width=int(sys.argv[2])
large_catalog='--large-model-list' in sys.argv
hold_catalog='--deferred-model-list' in sys.argv
model='sample-org/fixture-chat:free@rev-2' if large_catalog else 'sample-org/fixture-chat'
current='要修改的选中段原稿。'
other='邻段标记：DO_NOT_FORWARD_413'
doc='# 联调验收\n\n'+current+'\n\n'+other+'\n\n| 月份 | 完成量 | 私人备注 |\n| --- | --- | --- |\n| 10月 | 6 | OMIT_NOTE_1 |\n| 11月 | 11 | OMIT_NOTE_2 |\n| 12月 | 14 | OMIT_NOTE_3 |\n'
origin='https://qingyue-loopback.local'
with tempfile.TemporaryDirectory(prefix='qy-loopback-profiles-') as profiles:
 with subprocess.Popen(['node',str(scripts/'studio-loopback-fixture.cjs'),str(repo),profiles],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,encoding='utf-8',env={**os.environ,'QY_LOOPBACK_LARGE_CATALOG':'1' if large_catalog else '0'}) as rpc:
  ready=json.loads(rpc.stdout.readline())
  assert ready['ready']
  def call(message):
   rpc.stdin.write(json.dumps(message,ensure_ascii=False)+'\n');rpc.stdin.flush()
   line=rpc.stdout.readline()
   assert line,'test IPC relay closed'
   return json.loads(line)
  with sync_playwright() as pw:
   browser=pw.chromium.launch(executable_path=os.environ.get('QY_CHROMIUM'),args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-zygote'])
   page=browser.new_page(viewport={'width':width,'height':700})
   page.set_default_timeout(12000)
   errors,outbound=[],[]
   page.on('pageerror',lambda err:errors.append(str(err)))
   def serve(route):
    url=urlsplit(route.request.url)
    if f'{url.scheme}://{url.netloc}'!=origin:
     if url.scheme in ('http','https'):outbound.append(url.netloc)
     route.abort();return
    f=(root/(url.path.lstrip('/') or 'index.html')).resolve()
    if root in f.parents and f.is_file():
     route.fulfill(path=str(f),content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream')
    else:route.fulfill(status=404,body='Not found')
   page.route('**/*',serve)
   page.expose_function('qyFixtureIpc',call)
   page.add_init_script("""
    (()=>{if(top!==self)return;
    const path='/fixture/联调验收.md',source=SOURCE;
    window.fixtureSaves=0;window.fixturePhases=[];
    const subs=new Set(),v={revision:'f'.repeat(64),size:new TextEncoder().encode(source).length,modifiedAt:1};
    const op=async(op,arg)=>{const r=await window.qyFixtureIpc({op,arg});if(!r.ok)throw Error(r.message);return r.value;};
    const io={takeStartupFiles:async()=>[path],rendererReady:async()=>[],loadSession:async()=>null,saveSession:async()=>null,
      readFile:async()=>({path,name:'联调验收.md',content:source,encoding:'utf8',...v}),
      statFile:async()=>({isFile:true,...v}),listStudioAssets:async()=>[],getAppInfo:async()=>({version:'0.9.0'}),
      getFullscreen:async()=>false,getUserSettings:async()=>({}),getUpdateState:async()=>({status:'idle'}),
      studioAiListProfiles:()=>op('list'),studioAiSaveProfile:x=>op('save',x),studioAiDiscoverModels:async x=>{
        const list=await op('discover',x);
        if(__HOLD_CATALOG__&&!window.fixtureHeldList){window.fixtureHeldList=true;await new Promise(done=>window.fixtureReleaseList=done);}
        return list;
      },studioAiTestProfile:x=>op('test',x),
      studioAiRun:async x=>{
       const id=await op('start',x);
       let next=0;
       for(;;){
        const state=await op('poll',id);
        for(const phase of state.phases.slice(next)){fixturePhases.push(phase);for(const cb of subs)cb({requestId:id,phase});}
        next=state.phases.length;
        if(state.done){if(state.error)throw Error(state.error);return state.result;}
        await new Promise(r=>setTimeout(r,35));
       }
      },
      studioAiCancel:x=>op('cancel',x),onStudioAiProgress:cb=>{subs.add(cb);return ()=>subs.delete(cb);},
      writeFile:async x=>{window.fixtureSaves++;return v;},toFileUrl:()=>''};
    window.qingyue=new Proxy(io,{get:(obj,key)=>key in obj?obj[key]:String(key).startsWith('on')?()=>{}:async()=>null});
    })();
   """.replace('SOURCE',json.dumps(doc,ensure_ascii=False)).replace('__HOLD_CATALOG__',json.dumps(hold_catalog)))
   page.goto(origin)
   q=page.locator
   expect(q('.app-shell')).to_have_attribute('data-ready','true')
   q('#studio-visual-button').click()
   expect(q('#preview')).to_have_attribute('data-studio-visual-ready','true')
   q('[data-studio-module=ai]').click()
   q('[data-ai-settings]').click()
   expect(q('#settings-ai-pane')).to_be_visible()
   q('[data-ai-new-profile]').click()
   q('[data-ai-preset]').select_option('local')
   q('[data-ai-url]').fill(ready['url'])
   q('[data-ai-name]').fill('本机回环联调')
   q('[data-ai-key]').fill('fixture-key-do-not-persist')
   q('[data-ai-discover]').click()
   if hold_catalog:
    expect(q('[data-ai-config-status]')).to_contain_text('正在获取模型列表')
    page.wait_for_function("typeof fixtureReleaseList==='function'")
    q('#settings-close').click()
    expect(q('#settings-modal')).to_be_hidden()
    q('[data-ai-settings]').click()
    expect(q('#settings-ai-pane')).to_be_visible()
    page.evaluate('fixtureReleaseList()')
    expect(q('[data-ai-new-profile]')).to_be_enabled()
    expect(q('[data-ai-choice]')).to_be_hidden()
    expect(q('[data-ai-key]')).to_have_value('')
    q('[data-ai-preset]').select_option('local')
    q('[data-ai-url]').fill(ready['url'])
    q('[data-ai-key]').fill('fixture-key-do-not-persist')
    q('[data-ai-discover]').click()
    expect(q('[data-ai-choice]')).to_be_visible()
    q('[data-ai-choice]').select_option(model)
    expect(q('[data-ai-model]')).to_have_value(model)
    audit=call({'op':'seen'})['value']
    assert len(audit['requests'])==2 and all(x=={'path':'/v1/models','method':'GET','auth':True,'hasBody':False} for x in audit['requests']),audit
    assert not errors and not outbound and page.evaluate('fixtureSaves')==0,(errors,outbound)
    print('PASS settings close ignores a delayed model list, clears the key input and lets the next request select its full ID',width,flush=True)
    browser.close()
    raise SystemExit(0)
   expect(q('[data-ai-choice]')).to_be_visible()
   if large_catalog:
    expect(q('[data-ai-search]')).to_be_visible()
    assert q('[data-ai-choice] option').count()==1203
    q('[data-ai-search]').fill('FREE@REV')
    assert q('[data-ai-choice] option').count()==2
   else:
    assert q('[data-ai-choice] option').count()==3
   q('[data-ai-choice]').select_option(model)
   expect(q('[data-ai-model]')).to_have_value(model)
   if large_catalog:
    q('[data-ai-search]').fill('catalog/absent')
    expect(q('[data-ai-choice] option')).to_have_text('没有匹配的模型')
    expect(q('[data-ai-model]')).to_have_value(model)
    print('PASS 1202 usable model IDs can be searched; selection keeps namespace and suffix across a no-match search',flush=True)
   q('[data-ai-profile-form]').get_by_role('button',name='保存连接').click()
   expect(q('[data-ai-config-status]')).to_contain_text('已保存')
   expect(q('[data-ai-key]')).to_have_value('')
   q('[data-ai-test]').click()
   expect(q('[data-ai-config-status]')).to_contain_text('通过')
   q('#settings-close').click()
   before=q('#preview p').filter(has_text=current)
   before.click(position={'x':20,'y':7});page.keyboard.press('Escape')
   prompt=q('[data-ai-prompt]')
   prompt.fill('你好啊');q('[data-ai-send]').click()
   expect(q('.studio-ai-turn').last).to_contain_text('你好，普通聊天正常。')
   expect(prompt).to_be_focused()
   assert not q('.studio-ai-turn').last.locator('.studio-ai-timeline').count()
   page.evaluate("fixturePhases.length=0")
   prompt.fill('修改当前段落，验证停止')
   q('[data-ai-send]').click()
   stopped=q('.studio-ai-turn').last
   expect(stopped).to_have_attribute('data-status','running')
   expect(stopped.locator('.studio-ai-timeline')).to_contain_text('正在接收完整操作')
   expect(q('#preview')).to_contain_text(current)
   assert page.evaluate('fixtureSaves')==0
   page.screenshot(path=str(out/'真实回环_等待完整操作可停止.png'),animations='disabled')
   q('[data-ai-stop]').click()
   expect(stopped).to_have_attribute('data-status','cancelled')
   expect(stopped.locator('.studio-ai-result')).to_contain_text('未提交的改动没有写入正文')
   expect(q('#preview')).to_contain_text(current)
   prompt.fill('改写当前段用于本机联调')

   q('[data-ai-send]').click()
   expect(q('#preview')).to_contain_text('当前段落已完成回环验收。')
   expect(q('#preview')).to_contain_text(other)
   turn=q('.studio-ai-turn').last
   expect(turn.locator('.studio-ai-result')).to_be_visible()
   if turn.locator('details').get_attribute('open') is None:turn.locator('summary').click()
   expect(turn.locator('.studio-ai-timeline')).to_contain_text('已写入')
   assert page.evaluate('fixturePhases')==['connecting','receiving']*2
   page.screenshot(path=str(out/'回环模型联调_改写与轨迹.png'),animations='disabled')

   turn.get_by_role('button',name='撤销本次').click()
   expect(q('#preview')).to_contain_text(current)
   expect(q('#preview')).not_to_contain_text('当前段落已完成回环验收。')
   expect(q('#preview')).to_contain_text(other)
   q('#preview table tbody td').first.click(position={'x':12,'y':8})
   page.keyboard.press('Escape')
   columns=q('[data-ai-chart-columns]')
   expect(columns).to_be_visible()
   if columns.get_attribute('open') is None:columns.locator('summary').click()
   q('[data-ai-chart-category]').select_option('0')
   q('[data-ai-chart-value]').select_option('1')
   prompt.fill('用选择的两列制作柱状图')
   q('[data-ai-send]').click()
   chart=q('#preview .qy-chart-canvas')
   expect(chart.locator('svg')).to_have_count(1)
   echarts_module,=('/assets/'+asset.name for asset in (root/'assets').glob('index-*.js') if 'getInstanceByDom' in asset.read_text())
   options=chart.evaluate('''async (node,path)=>{
     const E=await import(path),option=E.getInstanceByDom(node).getOption();
     return {category:option.xAxis[0].data,values:option.series[0].data};
   }''',echarts_module)
   assert options=={'category':['10月','11月','12月'],'values':[6,11,14]},options
   plotting=chart.evaluate('''async (node,path)=>{
     const E=await import(path),inst=E.getInstanceByDom(node);
     return {canvas:inst.getHeight(),plot:inst.getModel().getComponent('grid').coordinateSystem.getRect().height};
   }''',echarts_module)
   assert plotting['plot']>=50 and plotting['plot']>=plotting['canvas']*.30,plotting
   print('PASS compact AI chart has a usable plot rectangle',plotting,flush=True)

   chart_turn=q('.studio-ai-turn').last
   if chart_turn.locator('details').get_attribute('open') is None:chart_turn.locator('summary').click()
   # The SVG exists before the bars finish their entrance animation.
   page.wait_for_function('''async path=>{
     const E=await import(path),node=document.querySelector('#preview .qy-chart-canvas');
     return E.getInstanceByDom(node).getZr().animation.isFinished();
   }''',arg=echarts_module)
   page.screenshot(path=str(out/'回环模型联调_真实数据图.png'),animations='disabled')
   chart_turn.get_by_role('button',name='撤销本次').click()
   expect(chart).to_have_count(0)
   expect(q('#preview table')).to_contain_text('OMIT_NOTE_2')
   audit=call({'op':'seen'})['value']
   model_list,probe,plain,cancelled,run,chart_run=audit['requests']
   assert plain['chat']==[{'role':'user','content':'你好啊'}] and not plain['tools'] and 'blocks' not in plain
   assert cancelled['connectionClosed'] and cancelled['scope']=='current',cancelled
   assert model_list=={'path':'/v1/models','method':'GET','auth':True,'hasBody':False},model_list
   assert probe['probe']==[{'role':'user','content':'Reply with the single word OK.'}] and probe['auth']
   assert run['scope']=='current' and len(run['blocks'])==1 and current==run['blocks'][0]['text'],run
   assert chart_run['data']['columns']==['月份','完成量'] and chart_run['data']['rows']==[['10月',6],['11月',11],['12月',14]],chart_run
   assert 'DO_NOT_FORWARD_413' not in json.dumps(audit) and 'OMIT_NOTE' not in json.dumps(audit) and not audit['persistedKey']
   assert page.evaluate('fixturePhases')==['connecting','receiving']*3
   assert not outbound and not errors and page.evaluate('fixtureSaves')==0,(outbound,errors)
   page.screenshot(path=str(out/'回环模型联调_真实UI.png'),animations='disabled')
   print('PASS actual Studio renderer, production adapter and loopback HTTP discover complete model ID, probe sends no document, live receipt appears before the response finishes, cancellation closes actual socket, selected block changes and selected columns render as real chart, and undo works without a file write',flush=True)
   browser.close()
  rpc.stdin.close()
  assert rpc.wait(timeout=8)==0
