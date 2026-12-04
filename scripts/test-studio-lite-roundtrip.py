from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import argparse,json,os,mimetypes,hashlib
from urllib.parse import urlsplit
parser=argparse.ArgumentParser(description='Verify Studio-saved state and scene fixtures in a local Lite renderer.')
parser.add_argument('dist',type=Path)
parser.add_argument('--state',type=Path)
parser.add_argument('--scene',type=Path)
parser.add_argument('--assets',type=Path,help='optional Studio-saved Markdown after confirmed image cleanup')
parser.add_argument('--drop-images',type=Path,help='exact Studio-saved Markdown from a desktop image drop')
args=parser.parse_args()
dist=args.dist.resolve()
if not (dist/'index.html').is_file():parser.error('specify a local Lite renderer with index.html')
scenarios=[(name,source) for name,source in [('state-diagram',args.state),('scene-insert',args.scene),('drop-images',args.drop_images)] if source]
if args.assets:scenarios.append(('assets-cleaned',args.assets))
if not scenarios:parser.error('provide at least one exact Studio-saved fixture')
for _,fixture in scenarios:
 if not fixture.is_file():parser.error('fixture not found: '+str(fixture))
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('QY_CHROMIUM'),args=['--no-sandbox','--disable-gpu','--no-zygote'])
 for w in [1320,760]:
  for scenario,path in scenarios:
   data=path.read_bytes();digest=hashlib.sha256(data).hexdigest()
   page=browser.new_page(viewport={'width':w,'height':860})
   page.set_default_timeout(13000)
   errors=[];external=[];page.on('pageerror',lambda error:errors.append(str(error)))
   def route(r):
    url=r.request.url
    if not url.startswith('https://lite-qy.local/'):
     if url.startswith(('http://','https://')):external.append(url)
     r.abort();return
    f=(dist/(urlsplit(url).path.lstrip('/') or 'index.html')).resolve()
    r.fulfill(path=str(f),content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream') if dist in f.parents and f.is_file() else r.fulfill(status=404,body='missing')
   page.route('**/*',route)
   page.add_init_script("""
   (()=>{if(top!==self)return;
   window.writes=0;const path='/fixture/原件.md';
   const bridge={takeStartupFiles:async()=>[path],rendererReady:async()=>[],loadSession:async()=>null,saveSession:async()=>null,
   readFile:async()=>({path,name:'原件.md',content:FIXTURE,encoding:'utf8',revision:DIGEST,modifiedAt:1,size:BYTES}),
   statFile:async()=>({isFile:true,revision:DIGEST,modifiedAt:1,size:BYTES}),
   getAppInfo:async()=>({version:'2.0.0'}),getFullscreen:async()=>false,getUpdateState:async()=>({status:'idle'}),
   writeFile:async()=>{window.writes++;throw Error('Lite 阅读时不应写文件。');},toFileUrl:()=>''};
   window.qingyue=new Proxy(bridge,{get:(o,k)=>k in o?o[k]:String(k).startsWith('on')?()=>{}:async()=>null});
   })();
   """.replace('DIGEST',json.dumps(digest)).replace('BYTES',str(len(data))).replace('FIXTURE',json.dumps(data.decode('utf-8'),ensure_ascii=False)))
   page.goto('https://lite-qy.local/')
   q=page.locator
   expect(q('.app-shell')).to_have_attribute('data-ready','true')
   if q('[data-mode=preview]').is_visible():q('[data-mode=preview]').click()
   expect(q('#preview')).to_be_visible()
   if scenario=='state-diagram':
    expect(q('#preview .mermaid-diagram')).to_have_count(2)
    expect(q('#preview .mermaid-diagram').last).to_contain_text('等待人工')
    expect(q('#preview .mermaid-diagram').first).not_to_contain_text('等待人工')
   elif scenario=='scene-insert':
    expect(q('#preview')).to_contain_text('页尾不改。')
    expect(q('#preview img').first).to_be_visible()
    page.wait_for_function("()=>Array.from(document.querySelectorAll('#preview img')).some(e=>e.naturalWidth>0)")
    expect(q('#preview svg').first).to_be_visible()
    expect(q('#preview')).not_to_contain_text('#qy-studio-scene-v1')
   elif scenario=='drop-images':
    preview=q('#preview')
    images=preview.locator('img')
    expect(images).to_have_count(2)
    assert images.evaluate_all("images=>Promise.all(images.map(i=>i.decode())).then(()=>images.every(i=>i.naturalWidth>0))")
    assert images.evaluate_all("images=>images.map(i=>i.alt)")==['一号图.png','二号图.svg']
    assert preview.evaluate("root=>{const p=[...root.querySelectorAll('p')];const sequence=p.map(x=>x.querySelector('img')?.alt||x.textContent);return sequence.indexOf('前文保持。')<sequence.indexOf('一号图.png')&&sequence.indexOf('二号图.svg')<sequence.indexOf('定位段落。');}")
    expect(preview).to_contain_text('等图片授权时编辑的正文。')
    expect(preview).not_to_contain_text('qingyue:assets:v1')
   else:
    expect(q('#preview img[alt=正文图]')).to_have_count(1)
    page.wait_for_function("()=>document.querySelector('#preview img[alt=正文图]')?.naturalWidth>0")
    expect(q('#preview')).to_contain_text('代码示例')
    expect(q('#preview')).not_to_contain_text('qingyue:assets:v1')
   heading=data.decode('utf-8').splitlines()[0].lstrip('# ').strip()
   page.keyboard.press('Control+f')
   q('#document-find-input').fill(heading)
   expect(q('#document-find-count')).to_have_text('1 / 1')
   assert page.evaluate("value=>[...(CSS.highlights.get('qy-search-current')||[])].some(r=>r.toString()===value)",heading)
   page.keyboard.press('Escape')
   expect(q('#document-find')).to_be_hidden()
   q('[data-mode=edit]').click()
   page.keyboard.press('Control+f')
   q('#document-find-input').fill(heading)
   expect(q('#document-find-count')).to_have_text('1 / 1')
   expect(q('#editor .lite-search-current').first).to_be_visible()
   page.keyboard.press('Escape')
   expect(q('#document-find')).to_be_hidden()
   expect(q('.studio-ai-card, [data-studio-module=ai], .studio-scene-edit')).to_have_count(0)
   assert page.evaluate('writes')==0 and hashlib.sha256(path.read_bytes()).hexdigest()==digest
   assert not errors and not external,(errors,external)
   print('PASS Lite reads exact Studio-saved bytes offline; search highlights both renderer and source',w,scenario,digest,flush=True)
   page.close()
 browser.close()
