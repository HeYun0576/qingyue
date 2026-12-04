#!/usr/bin/env python3
"""Render the supplied QingYue 2.0 rich-Markdown acceptance sample as a whole."""
import argparse
import hashlib
import json
import mimetypes
import os
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('dist', type=Path)
parser.add_argument('document', type=Path, nargs='?', help='external acceptance document; omit with --resize-fixture')
parser.add_argument('--width', type=int, default=760)
parser.add_argument('--dark-fit',type=Path,help='Studio dark narrow window with a chart panel and screenshot output')
parser.add_argument('--export-html', type=Path, help='also verify and retain the renderer-produced static HTML artifact')
parser.add_argument('--resize-cycle', action='store_true', help='also repeatedly resize and toggle the Studio chart panel')
parser.add_argument('--zoom-retention', action='store_true', help='also require ECharts ranges and legend to persist')
parser.add_argument('--restore-reading', choices=('wait','wheel'), help='restore a saved position while chart loading is held')
parser.add_argument('--hold-chart', choices=('resume','fail'), help='hold the local chart module to verify the visible loading state and cleanup')
parser.add_argument('--measure-layout', action='store_true', help='report Chromium layout counters before user interaction')
parser.add_argument('--binary-chart-export',action='store_true',help='export inline SVG and live chart SVG/PNG into the test bridge')
parser.add_argument('--resize-fixture', action='store_true', help='built-in synthetic Sankey and line-chart acceptance fixture')
parser.add_argument('--chart-header-fixture',action='store_true',help='test unanchored title and visible legend layout in either edition')
parser.add_argument('--chart-subtitle-edit',action='store_true',help='edit existing chart subtitle without altering main title')
parser.add_argument('--chart-subtitle-roundtrip',action='store_true',help='save and reopen the edited subtitle in both layouts')
args = parser.parse_args()
args.chart_subtitle_edit|=args.chart_subtitle_roundtrip
args.chart_header_fixture|=args.chart_subtitle_edit
fixture=args.resize_fixture
if fixture:
    if args.document is not None:
        parser.error('--resize-fixture does not take an external document')
    if args.export_html:
        parser.error('--resize-fixture is for interaction testing, not whole-document static export')
    args.dark_fit=Path(os.environ.get('QY_AI_SCREENSHOTS','.'))/'dark-fit.png'
    args.resize_cycle=args.zoom_retention=True
elif args.document is None and not args.chart_header_fixture:
    parser.error('provide a document or a built-in fixture')
if args.restore_reading and args.hold_chart!='resume':
    parser.error('--restore-reading requires --hold-chart resume')
if args.binary_chart_export and (not fixture or args.hold_chart):
    parser.error('--binary-chart-export requires the synthetic fixture, without --hold-chart')
if args.hold_chart and not fixture:
    parser.error('--hold-chart requires --resize-fixture')
if args.zoom_retention and not args.resize_cycle:
    parser.error('--zoom-retention requires --resize-cycle')
if args.resize_cycle and not args.dark_fit:
    parser.error('--resize-cycle requires --dark-fit')
root = args.dist.resolve()
def resize_fixture():
    names=['本地入口','远程入口','处理','队列','报告','明细']
    edges=[(0,2,60),(0,3,15),(1,2,30),(1,3,25),(2,4,55),(2,5,35),(3,4,20),(3,5,20)]
    sankey={'series':[{'type':'sankey','left':28,'right':92,'top':22,'bottom':25,
      'nodeWidth':16,'nodeGap':24,'data':[{'name':name} for name in names],
      'links':[{'source':names[a],'target':names[b],'value':v} for a,b,v in edges]}]}
    fold={'legend':{'top':8},'grid':{'bottom':64},
      'xAxis':{'type':'category','data':[f'{i:02d}:00' for i in range(8,18)]},'yAxis':{'type':'value'},
      'dataZoom':[{'type':'inside'},{'type':'slider','height':20,'bottom':10}],
      'series':[{'type':'line','name':'直连','data':[18,21,16,25,22,19,21,22,25,18]},
                {'type':'line','name':'中转','data':[21,23,20,28,25,20,23,27,18,22]}]}
    return '\n'.join(f'{heading}\n\n```echarts\n{json.dumps(options,ensure_ascii=False)}\n```\n'
      for heading,options in (('### 2.5 多系列折线图',fold),('### 2.15 桑基图',sankey))).encode()
if args.chart_header_fixture:
    header={'title':{'text':'季度交付','subtext':'实际记录'},'legend':{'top':8},
       'grid':{'left':54,'right':28,'top':46,'bottom':38},
       'xAxis':{'type':'category','data':['一月','二月']},'yAxis':{'type':'value'},
       'series':[{'type':'bar','name':'通过','data':[42,17]},{'type':'bar','name':'待确认','data':[0,7]}]}
    source=('# 图表验收\n\n```echarts\n'+json.dumps(header,ensure_ascii=False)+'\n```\n').encode()
else:
    source=resize_fixture() if fixture else args.document.read_bytes()
if args.restore_reading:
    source+=('\n'+'\n\n'.join('尾段 '+str(i) for i in range(45))).encode()
chart_count,rich_count,mermaid_count=(1,1,0) if args.chart_header_fixture else (2,2,0) if fixture else (24,32,8)
if args.binary_chart_export:
    source+=('\n```svg\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><text x="5" y="40">中文矢量导出</text><path d="M 5 55 H 150" stroke="#336699"/></svg>\n```\n').encode()
    rich_count+=1

assert (root / 'index.html').is_file()
digest = hashlib.sha256(source).hexdigest()
origin = 'https://qingyue-acceptance.local'

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('QY_CHROMIUM'),
                                 args=['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-zygote'])
    page = browser.new_page(viewport={'width': args.width, 'height': 820})
    page.set_default_timeout(22000)
    errors, outbound = [], []
    phase='initial render'
    def page_error(error):
        details=getattr(error,'stack',None) or str(error)
        errors.append(details)
        print('RENDERER ERROR',phase,details,flush=True)
    page.on('pageerror', page_error)

    held=[]
    chart_asset=None
    if args.hold_chart:
        chart_asset,=(f.name for f in (root/'assets').glob('index-*.js') if 'getInstanceByDom' in f.read_text())
    def serve(route):
        url = urlsplit(route.request.url)
        if f'{url.scheme}://{url.netloc}' != origin:
            if url.scheme in ('http', 'https'):
                outbound.append(url.netloc)
            route.abort()
            return
        f = (root / (url.path.lstrip('/') or 'index.html')).resolve()
        if f.name==chart_asset and not held:
            held.append((route,f))
            return

        if root in f.parents and f.is_file():
            route.fulfill(path=str(f), content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream')
        else:
            route.fulfill(status=404, body='Not found')

    page.route('**/*', serve)
    page.add_init_script("""
    (()=>{if(top!==self)return;if(DARK_MODE)localStorage.setItem('qingyue-theme','dark');const path='/fixture/rich-acceptance.md',source=SOURCE;
    window.acceptanceWrites=0;window.binaryProof=[];window.binaryCancelled=false;
    let stored=SUBTITLE_ROUNDTRIP?(localStorage.getItem('qySubtitleRoundtrip')||source):source;
    const version={revision:DIGEST,size:BYTES,modifiedAt:1};
    const io={takeStartupFiles:async()=>(RESTORE_STATE?[]:[path]),rendererReady:async()=>[],loadSession:async()=>(RESTORE_STATE?
      {version:2,activeTabId:'restore',tabs:[{id:'restore',path,name:'富 Markdown 渲染验收.md',kind:'text',encoding:'utf8',view:'preview',previewScrollTop:780,cursorLine:1,cursorColumn:1}]}:null),
      readFile:async()=>({path,name:'富 Markdown 渲染验收.md',content:stored,encoding:'utf8',...version}),
      statFile:async()=>({isFile:true,...version}),getAppInfo:async()=>({version:'0.9.0'}),
      getFullscreen:async()=>false,getUserSettings:async()=>({}),getUpdateState:async()=>({status:'idle'}),
      listStudioAssets:async()=>[],saveSession:async()=>null,
      saveAsDialog:async name=>window.binaryCancelled?null:'/fixture/'+name,writeBinary:async payload=>{window.binaryProof.push({path:payload.path,data:Array.from(payload.data)});return true;},exportHtml:async payload=>{window.acceptanceHtml=payload.html;},
      writeFile:async request=>{
      window.acceptanceWrites++;if(!SUBTITLE_ROUNDTRIP)throw Error('试读不得写回文件');
      stored=request.content;localStorage.setItem('qySubtitleRoundtrip',stored);return {...version,size:new TextEncoder().encode(stored).length};
    },toFileUrl:()=>''};
    window.qingyue=new Proxy(io,{get:(obj,key)=>key in obj?obj[key]:String(key).startsWith('on')?()=>{}:async()=>null});
    })();
    """.replace('DIGEST', json.dumps(digest)).replace('BYTES', str(len(source))).replace('DARK_MODE',json.dumps(bool(args.dark_fit))).replace('RESTORE_STATE',json.dumps(bool(args.restore_reading))).replace('SOURCE', json.dumps(source.decode('utf-8'), ensure_ascii=False)).replace('SUBTITLE_ROUNDTRIP',json.dumps(args.chart_subtitle_roundtrip)))
    cdp=None
    if args.measure_layout:
        page.add_init_script('''(()=>{
           window.qyLongTasks=[];
           if(PerformanceObserver.supportedEntryTypes.includes('longtask')){
             new PerformanceObserver(list=>window.qyLongTasks.push(...list.getEntries().map(e=>e.duration)))
               .observe({type:'longtask',buffered:true});
           }
        })();''')
        cdp=page.context.new_cdp_session(page)
        cdp.send('Performance.enable')
    page.goto(origin)
    q = page.locator
    expect(q('.app-shell')).to_have_attribute('data-ready', 'true')
    preview_control = q('[data-mode=preview]')
    if preview_control.is_visible():
        preview_control.click()
    preview = q('#preview')
    if args.hold_chart:
        blocks=preview.locator('.qy-rich-block')
        expect(blocks).to_have_count(2)
        expect(blocks.locator('.qy-chart-loading')).to_have_count(2)
        expect(preview.locator('.qy-rich-block[aria-busy=true]')).to_have_count(2)
        expect(blocks.locator('.qy-chart-loading').first).to_be_visible()
        expect(blocks.locator('.qy-chart-loading').first).to_have_text('图表加载中…')
        expect(preview.locator('.qy-chart-canvas svg')).to_have_count(0)
        heights=blocks.locator('.qy-chart-canvas').evaluate_all('list=>list.map(x=>x.getBoundingClientRect().height)')
        assert all(178<=h<=360 for h in heights),heights
        assert len(held)==1,held
        page.screenshot(path=str(args.dark_fit.parent/f'chart-loading-{args.hold_chart}.png'),animations='disabled')
        if args.restore_reading:
            before=q('#preview-scroll').evaluate('e=>e.scrollTop')
            assert before>500,before
            if args.restore_reading=='wheel':
                page.mouse.move(args.width//2,425)
                page.mouse.wheel(0,-2000)
                page.wait_for_function("()=>document.querySelector('#preview-scroll').scrollTop<30")
        route,f=held[0]
        if args.hold_chart=='fail':
            route.abort('failed')
            expect(blocks.locator('.qy-rich-error')).to_have_text(['图表无法显示：图表组件未能加载，请重新打开应用后再试。']*2)
        else:
            route.fulfill(path=str(f),content_type='text/javascript')
            expect(preview.locator('.qy-chart-canvas svg')).to_have_count(2)
            final=blocks.locator('.qy-chart-canvas').evaluate_all('list=>list.map(x=>x.getBoundingClientRect().height)')
            assert all(abs(a-b)<=2 for a,b in zip(heights,final)),(heights,final)
        expect(preview.locator('.qy-chart-loading,.qy-rich-block[aria-busy=true]')).to_have_count(0)
        page.screenshot(path=str(args.dark_fit.parent/f'chart-result-{args.hold_chart}.png'),animations='disabled')
        if args.restore_reading:
            expected=0 if args.restore_reading=='wheel' else 780
            page.evaluate('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done))))')
            page.wait_for_function(f"()=>Math.abs(document.querySelector('#preview-scroll').scrollTop-{expected})<30")
            print('PASS scroll after delayed chart layout meets expected reading intent',args.restore_reading,expected,flush=True)
        assert not outbound and not errors and page.evaluate('acceptanceWrites')==0,(outbound,errors)
        print('PASS chart loading reserves canvas; dependency '+args.hold_chart+' removes placeholder without writing',flush=True)
        browser.close()
        raise SystemExit(0)

    expect(preview.locator('.qy-rich-block')).to_have_count(rich_count, timeout=25000)
    expect(preview.locator('.mermaid-diagram:not(.mermaid-error)')).to_have_count(mermaid_count, timeout=25000)
    expect(preview.locator('.qy-chart-canvas svg')).to_have_count(chart_count, timeout=25000)
    expect(preview.locator('.qy-rich-error,.mermaid-error,.qy-local-image-error')).to_have_count(0)
    if args.chart_header_fixture:
        chart=preview.locator('.qy-chart-canvas')
        selected=[chart.get_by_text(label,exact=True) for label in ['季度交付','实际记录','通过']]
        for item in selected:
            expect(item).to_be_visible(timeout=12000)
        boxes=[item.bounding_box() for item in selected]
        assert all(boxes),boxes
        assert boxes[0]['y']+boxes[0]['height']+2<=boxes[1]['y'],boxes
        assert boxes[1]['y']+boxes[1]['height']+4<=boxes[2]['y'],boxes
        if args.chart_subtitle_edit:
            q('#studio-visual-button').click()
            expect(preview).to_have_attribute('data-studio-visual-ready','true')
            preview.locator('.studio-edit-rich').click()
            figure=q('.studio-example-preview')
            expect(figure.get_by_text('实际记录',exact=True)).to_be_visible()
            figure.get_by_text('实际记录',exact=True).dblclick()
            editor=figure.get_by_role('textbox',name='在图上编辑文字')
            expect(editor).to_have_value('实际记录')
            editor.fill('复核后记录');editor.press('Enter')
            expect(figure.get_by_text('复核后记录',exact=True)).to_be_visible()
            expect(figure.get_by_text('季度交付',exact=True)).to_be_visible()
            config=q('#utility-modal textarea[aria-label="内部图表数据"]')
            direct=json.loads(config.input_value())
            assert direct['title']=={'text':'季度交付','subtext':'复核后记录'}
            assert direct['series']==header['series'] and direct['legend']==header['legend']
            q('#utility-modal').get_by_role('button',name='撤销图形操作').click()
            expect(figure.get_by_text('实际记录',exact=True)).to_be_visible()
            q('[data-example-tab="data"]').click()
            q('.studio-gallery-chart-form').get_by_label('图表副标题').fill('设置中更新')
            q('[data-example-refresh]').click()
            expect(figure.get_by_text('设置中更新',exact=True)).to_be_visible()
            final=json.loads(config.input_value())
            assert final['title']=={'text':'季度交付','subtext':'设置中更新'} and final['series']==header['series']
            if os.environ.get('QY_AI_SCREENSHOTS'):
                figure.screenshot(path=Path(os.environ['QY_AI_SCREENSHOTS'])/'主标题保留_副标题独立编辑.png',animations='disabled')
            if args.chart_subtitle_roundtrip:
                q('#utility-modal [data-example-insert]').click()
                expect(preview.get_by_text('设置中更新',exact=True)).to_be_visible()
                assert page.evaluate('acceptanceWrites')==0
                q('#studio-page-mode').click()
                expect(preview.locator('.studio-document-sheet').first).to_be_visible()
                expect(preview.get_by_text('设置中更新',exact=True)).to_be_visible()
                q('#studio-flow-mode').click()
                expect(preview.locator('.studio-document-sheet')).to_have_count(0)
                expect(preview.get_by_text('设置中更新',exact=True)).to_be_visible()
                q('#save-button').click()
                page.wait_for_function('acceptanceWrites===1')
                saved=page.evaluate("localStorage.getItem('qySubtitleRoundtrip')")
                import re
                block=re.search(r'(?ms)^(~{3,}|'+chr(96)+r'{3,})echarts\n(.*?)\n^\1$',saved)
                assert block,saved
                raw=json.loads(block.group(2))
                assert raw=={**header,'title':{'text':'季度交付','subtext':'设置中更新'}},(raw,header)
                page.reload()
                expect(q('.app-shell')).to_have_attribute('data-ready','true')
                expect(preview.get_by_text('设置中更新',exact=True)).to_be_visible()
                expect(preview.get_by_text('季度交付',exact=True)).to_be_visible()
                print('PASS saved subtitle is shared by flow and page modes and survives reopening',args.width,flush=True)
            assert not outbound and not errors and page.evaluate('acceptanceWrites')==0,(outbound,errors)
            print('PASS direct subtitle edits and undo; advanced subtitle editable without changing title or data',args.width,flush=True)
            browser.close()
            raise SystemExit(0)
        chart.screenshot(path=str(Path(os.environ.get('QY_AI_SCREENSHOTS','.'))/'chart-header-separated.png'),animations='disabled')
        assert not outbound and not errors and page.evaluate('acceptanceWrites')==0,(outbound,errors)
        print('PASS real title, subtitle and legend SVG bands are separated, no file writes',args.width,flush=True)
        browser.close()
        raise SystemExit(0)
    if args.binary_chart_export:
        from io import BytesIO
        from PIL import Image
        vector=preview.get_by_role('img',name='SVG 矢量图',exact=True)
        vector.scroll_into_view_if_needed()
        static_button=preview.locator('.qy-rich-block').filter(has=page.get_by_role('img',name='SVG 矢量图',exact=True)).get_by_role('button',name='导出 SVG',exact=True)
        page.evaluate('window.binaryCancelled=true')
        static_button.click()
        expect(static_button).to_be_enabled()
        assert page.evaluate('binaryProof.length')==0
        page.evaluate('window.binaryCancelled=false')
        def run_export(button,count):
            button.click()
            page.wait_for_function('(count)=>binaryProof.length===count',arg=count)
            data=page.evaluate('binaryProof.at(-1)')
            return data['path'],bytes(data['data'])
        from urllib.parse import unquote
        path,raw=run_export(static_button,1)
        assert path.endswith('.svg') and raw.decode('utf-8')==unquote(vector.get_attribute('src').split(',',1)[1])
        live=preview.locator('.qy-rich-block').filter(has=page.locator('.qy-chart-canvas')).first
        path,svg=run_export(live.get_by_role('button',name='导出 SVG',exact=True),2)
        assert path.endswith('.svg') and b'<svg' in svg and '直连' in svg.decode('utf-8')
        path,png=run_export(live.get_by_role('button',name='导出 PNG',exact=True),3)
        assert path.endswith('.png') and png.startswith(b'\x89PNG\r\n\x1a\n')
        with Image.open(BytesIO(png)) as bitmap:
            assert bitmap.width>=120 and bitmap.height>=140
            bitmap.verify()
        assert not errors and not outbound and page.evaluate('acceptanceWrites')==0,(outbound,errors)
        print('PASS actual SVG and PNG downloads preserve native image data, cancellation does not write',flush=True)
        browser.close()
        raise SystemExit(0)

    if cdp:
        metrics=page.evaluate('''()=>({allRichMs:Math.round(performance.now()),
            longTasks:window.qyLongTasks.map(x=>Math.round(x))})''')
        perf={entry['name']:entry['value'] for entry in cdp.send('Performance.getMetrics')['metrics']}
        metrics.update({key:perf[key] for key in ('LayoutCount','LayoutDuration','RecalcStyleCount','RecalcStyleDuration')})
        print('RENDER_TIMING',json.dumps(metrics),flush=True)
    if not fixture:
        assert preview.locator('.katex').count() > 0

        image_labels = ('PNG', 'JPEG', 'WebP', 'GIF', 'BMP', 'SVG')
        for label in image_labels:
            picture = preview.get_by_role('img', name=('SVG 图片' if label=='SVG' else label)+' 测试图片', exact=True)
            picture.scroll_into_view_if_needed()
            page.wait_for_function('img=>img.complete&&img.naturalWidth>0', arg=picture.element_handle())
        original_png=preview.get_by_role('img',name='PNG 测试图片',exact=True)
        repeated_png=preview.get_by_role('img',name='重复引用的 PNG',exact=True)
        assert original_png.get_attribute('src')==repeated_png.get_attribute('src')

        rate = page.get_by_role('slider', name='视频码率', exact=True)
        widget = preview.locator('.qy-rich-block').filter(has=rate)
        rates = widget.locator('.qy-metric-value')
        expect(rates).to_have_text(['48.0 Mbps', '60.0 Mbps', '8.0 Mbps'])
        rate.focus()
        rate.press('ArrowRight')
        expect(rates).to_have_text(['54.0 Mbps', '67.5 Mbps', '9.0 Mbps'])
        rtt = page.get_by_role('slider', name='网络 RTT', exact=True)
        timing = preview.locator('.qy-rich-block').filter(has=rtt).locator('.qy-metric-value').first
        expect(timing).to_have_text('36.3 ms')
        rtt.focus()
        rtt.press('ArrowRight')
        expect(timing).to_have_text('37.3 ms')

    if args.export_html:
        q('#export-button').click()
        page.get_by_role('button', name='HTML 网页', exact=False).click()
        page.wait_for_function("()=>typeof window.acceptanceHtml==='string'")
        html=page.evaluate("window.acceptanceHtml")
        snapshot=browser.new_page(viewport={'width':args.width,'height':820})
        snapshot.route('**/*',serve)
        snapshot.on('pageerror',lambda error:errors.append(str(error)))
        snapshot.set_content(html,wait_until='load')
        export=snapshot.locator('article.document')
        expect(export.locator('.qy-rich-block')).to_have_count(32)
        expect(export.locator('.mermaid-diagram:not(.mermaid-error)')).to_have_count(8)
        expect(export.locator('input[type=range],.qy-rich-export')).to_have_count(0)
        expect(export.locator('.qy-metric-value').filter(has_text='54.0 Mbps')).to_have_count(1)
        expect(export.locator('.qy-metric-value').filter(has_text='37.3 ms')).to_have_count(1)
        for label in image_labels:
            picture=export.get_by_role('img',name=('SVG 图片' if label=='SVG' else label)+' 测试图片',exact=True)
            picture.scroll_into_view_if_needed()
            snapshot.wait_for_function('img=>img.complete&&img.naturalWidth>0',arg=picture.element_handle())
        args.export_html.write_text(html,encoding='utf-8')
        snapshot.close()
        print('PASS one static HTML file retains all charts, embedded images and the latest calculator values offline',flush=True)

    if args.dark_fit:
        expect(q('.app-shell')).to_have_attribute('data-theme','dark')
        phase='enable authoring view'
        q('#studio-visual-button').click()
        expect(preview).to_have_attribute('data-studio-visual-ready','true')
        chart_button=q('[data-studio-module=charts]')
        phase='open chart panel'
        chart_button.click()
        expect(q('#studio-insert-panel')).to_be_visible()
        expect(preview.locator('.qy-chart-canvas svg')).to_have_count(chart_count,timeout=25000)
        expect(preview.locator('.mermaid-diagram:not(.mermaid-error)')).to_have_count(mermaid_count,timeout=25000)
        preview.locator('.qy-chart-canvas').first.scroll_into_view_if_needed()
        metrics=page.evaluate('''()=>{
         const scroll=document.querySelector('#preview-scroll'),doc=document.querySelector('#preview'),panel=document.querySelector('#studio-insert-panel');
         const s=scroll.getBoundingClientRect(),p=panel.getBoundingClientRect(),d=doc.getBoundingClientRect();
         const spilling=[...doc.querySelectorAll('.qy-rich-block,.mermaid-diagram')].map(e=>e.getBoundingClientRect()).filter(r=>r.right>d.right+2||r.left<d.left-2).length;
         const overlapX=Math.max(0,Math.min(s.right,p.right)-Math.max(s.left,p.left));
         const overlapY=Math.max(0,Math.min(s.bottom,p.bottom)-Math.max(s.top,p.top));
         return {bodyOverflow:scroll.scrollWidth-scroll.clientWidth,overlap:overlapY>1?overlapX:0,panelOverflow:panel.scrollWidth-panel.clientWidth,spilling,stacked:p.top>=s.bottom-1};
        }''')
        print('Dark window geometry',metrics,flush=True)
        assert metrics['stacked']==(args.width<=650),metrics
        page.screenshot(path=str(args.dark_fit),animations='disabled')
        assert metrics['bodyOverflow']<=2 and metrics['panelOverflow']<=2 and metrics['overlap']<=2 and metrics['spilling']==0,metrics
        print('PASS dark narrow document, chart blocks and panel fit without overflow or overlay',flush=True)

        if args.resize_cycle:
            lines=source.decode('utf-8').splitlines()
            section=lines.index('### 2.15 桑基图')
            source_line=lines.index('```echarts',section)+1
            sankey=preview.locator(f'.qy-rich-block[data-qy-line="{source_line}"] .qy-chart-canvas')
            expect(sankey).to_have_count(1)
            def assert_sankey():
                expect(sankey.locator('svg text')).to_have_count(6)
                # The eight SVG paths are the filled bands between columns, not rectangular nodes.
                links=sankey.locator('svg path').evaluate_all('''paths=>paths.filter(p=>/C/.test(p.getAttribute("d")||"") && !/NaN|Infinity/.test(p.getAttribute("d")||"")).length''')
                assert links==8,links
                expect(preview.locator('.qy-chart-canvas svg')).to_have_count(chart_count)
                expect(preview.locator('.qy-rich-error,.mermaid-error')).to_have_count(0)
            if args.zoom_retention:
                chart_module,=('/assets/'+f.name for f in (root/'assets').glob('index-*.js') if 'getInstanceByDom' in f.read_text())
                line_section=lines.index('### 2.5 多系列折线图')
                line_source=lines.index('```echarts',line_section)+1
                line_chart=preview.locator(f'.qy-rich-block[data-qy-line="{line_source}"] .qy-chart-canvas')
                async_options='''async (node,[path,change])=>{
                    const echarts=await import(path),instance=echarts.getInstanceByDom(node);
                    if(change){
                       instance.dispatchAction({type:'dataZoom',dataZoomIndex:0,start:20,end:70});
                       instance.dispatchAction({type:'legendUnSelect',name:'直连'});
                    }
                    const {dataZoom,legend}=instance.getOption();
                    return [dataZoom.map(({start,end})=>[start,end]),legend[0].selected['直连']===false];
                }'''
                expected_state=[[[20,70],[20,70]],True]
                assert line_chart.evaluate(async_options,[chart_module,True])==expected_state
            for width, panel_open in ((900,True),(580,True),(580,False),(900,False),(580,False),(580,True)):
                phase=f'resize cycle {width}px panel {panel_open}'
                page.set_viewport_size({'width':width,'height':820})
                if q('#studio-insert-panel').is_visible()!=panel_open:
                    chart_button.click()
                (expect(q('#studio-insert-panel')).to_be_visible if panel_open else expect(q('#studio-insert-panel')).to_be_hidden)()
                page.evaluate('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done))))')
                assert_sankey()
                if args.zoom_retention:
                    actual_state=line_chart.evaluate(async_options,[chart_module,False])
                    assert actual_state==expected_state,(phase,actual_state)
                assert not errors, errors
                print('PASS',phase,flush=True)
            if not fixture:
                before=float(rates.first.inner_text().split()[0])
                rate.focus()
                rate.press('ArrowRight')
                expect(rates.first).to_have_text(f'{before+6:.1f} Mbps')

    assert not outbound and not errors, (outbound, errors)
    assert page.evaluate('acceptanceWrites') == 0
    if fixture:
        print('PASS synthetic Sankey and line chart retain connections, zoom and legend without network or writes',flush=True)
    else:
        assert hashlib.sha256(args.document.read_bytes()).hexdigest() == digest
        print(f'PASS {args.width}px full sample: 32 rich + 8 Mermaid, six image formats and both live calculators; no external requests or writes', flush=True)
    browser.close()
