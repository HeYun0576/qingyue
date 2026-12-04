#!/usr/bin/env python3
"""Open each built-in chart in the live Studio renderer without touching the document."""
import json
import mimetypes
import os
from pathlib import Path
import sys
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

root = Path(sys.argv[1]).resolve()
width = int(sys.argv[2])
height = next((int(arg) for arg in sys.argv[3:] if arg.isdecimal()), 780)
favorites_roundtrip = '--favorites-roundtrip' in sys.argv
preview_history_boundary = '--chart-history-settings-boundary' in sys.argv
preview_history_close = '--chart-history-close' in sys.argv
preview_history = '--chart-preview-history' in sys.argv or preview_history_boundary or preview_history_close
direct_bar = '--direct-bar-value' in sys.argv or preview_history
direct_input_label = '--direct-input-label' in sys.argv
direct_heatmap = '--direct-heatmap-value' in sys.argv or direct_input_label
local_property_feedback = '--direct-property-feedback' in sys.argv
preserve_point_style = '--chart-title-preserves-palette' in sys.argv
direct_bubble = '--direct-bubble-diameter' in sys.argv or local_property_feedback or preserve_point_style
series_variant = next((arg.split('=',1)[1] for arg in sys.argv if arg.startswith('--direct-series=')), None)
vector_variant = next((arg.split('=',1)[1] for arg in sys.argv if arg.startswith('--direct-vector=')), None)
sankey_edge='--direct-sankey-edge' in sys.argv
radar_vertex='--direct-radar-vertex' in sys.argv
waterfall_derived='--waterfall-derived' in sys.argv
pareto_derived='--pareto-derived' in sys.argv
gauge_tick_ambiguity='--direct-gauge-tick-ambiguity' in sys.argv
gauge_readout='--direct-gauge-readout' in sys.argv or gauge_tick_ambiguity
origin = 'https://qingyue-catalog.local'
fixture = ('# 图表市场验收\n\n前文保持。\n\n定位段落。\n\n后文保持。\n' if favorites_roundtrip else '# 图表市场验收\n\n测试段落必须原样保留。\n')
examples = json.loads((Path(__file__).resolve().parents[1] / 'src/studio/rich-examples.json').read_text())
expected = {item['id'] for item in examples}
assert len(expected) == len(examples) and len(examples) >= 40

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('QY_CHROMIUM'),
                                 args=['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-zygote'])
    page = browser.new_page(viewport={'width': width, 'height': height})
    page.set_default_timeout(12000)
    errors, network = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))

    def local_only(route):
        url = urlsplit(route.request.url)
        if f'{url.scheme}://{url.netloc}' != origin:
            if url.scheme in ('http', 'https'):
                network.append(url.netloc)
            route.abort()
            return
        target = (root / (url.path.lstrip('/') or 'index.html')).resolve()
        if root in target.parents and target.is_file():
            route.fulfill(path=str(target), content_type=mimetypes.guess_type(str(target))[0] or 'application/octet-stream')
        else:
            route.fulfill(status=404, body='Not found')

    page.route('**/*', local_only)
    page.add_init_script("""
    (()=>{if(top!==self)return;const path='/fixture/catalog.md';let source=ROUNDTRIP?(localStorage.getItem('qy-favorite-saved')??FIXTURE):FIXTURE;
    window.chartWrites=0; window.chartSession=null;
    const version={revision:'a'.repeat(64),size:source.length,modifiedAt:1};
    const io={takeStartupFiles:async()=>[path],rendererReady:async()=>[],loadSession:async()=>null,
     readFile:async()=>({path,name:'catalog.md',content:source,encoding:'utf8',...version}),
     statFile:async()=>({isFile:true,...version}),getAppInfo:async()=>({version:'0.9.0'}),
     getFullscreen:async()=>false,getUserSettings:async()=>({}),getUpdateState:async()=>({status:'idle'}),
     listStudioAssets:async()=>[],saveSession:async snapshot=>{window.chartSession=snapshot;},
     writeFile:async x=>{window.chartWrites++;if(!ROUNDTRIP)throw Error('反复打开预览不应写文件');source=x.content;localStorage.setItem('qy-favorite-saved',source);return {revision:'b'.repeat(64),size:new TextEncoder().encode(source).length,modifiedAt:2};},toFileUrl:()=>''};
    window.qingyue=new Proxy(io,{get:(obj,key)=>key in obj?obj[key]:String(key).startsWith('on')?()=>{}:async()=>null});
    })();
    """.replace('ROUNDTRIP',json.dumps(favorites_roundtrip)).replace('FIXTURE', json.dumps(fixture, ensure_ascii=False)))
    page.goto(origin)
    q = page.locator
    expect(q('.app-shell')).to_have_attribute('data-ready', 'true')
    q('#studio-visual-button').click()
    expect(q('#preview')).to_have_attribute('data-studio-visual-ready', 'true')
    catalog = q('[data-studio-module=charts]')
    catalog.click()
    all_charts = q('.studio-chart-catalog').get_by_role('button', name='全部图表', exact=True)
    all_charts.click()
    actual = q('[data-studio-example]').evaluate_all('nodes=>nodes.map(x=>x.dataset.studioExample)')
    assert len(actual) == len(expected) and set(actual) == expected

    if waterfall_derived:
        q('[data-studio-example="echarts-14"]').click()
        preview=q('.studio-example-preview')
        chart=preview.locator('.qy-chart-canvas')
        expect(chart.locator('svg')).to_have_count(1)
        module,=('/assets/'+f.name for f in (root/'assets').glob('index-*.js') if 'getInstanceByDom' in f.read_text())
        read=lambda:chart.evaluate("""async (node,path)=>{const E=await import(path),c=E.getInstanceByDom(node),o=c.getOption(),r=node.getBoundingClientRect();
          const series=o.series.map(x=>x.data),p=c.convertToPixel({gridIndex:0},[o.xAxis[0].data[1],series[0][1]+series[1][1]/2]),t=c.convertToPixel({gridIndex:0},[o.xAxis[0].data[5],series[3][5]/2]);
          return {point:[r.x+p[0],r.y+p[1]],total:[r.x+t[0],r.y+t[1]],series,palette:o.color};}""",module)
        before=read();page.mouse.dblclick(*before['point'])
        field=preview.get_by_role('textbox',name='在图上编辑数值')
        expect(field).to_have_value('30')
        field.fill('-1');field.press('Enter')
        expect(q('#utility-modal .studio-visual-chart-error')).to_contain_text('须为非负')
        assert read()['series']==before['series']
        field.fill('35');field.press('Enter')
        expect(q('[data-example-insert]')).to_be_enabled()
        chart.locator('svg').wait_for(state='visible')
        after=read()
        assert after['series']==[[0,100,135,145,135,0], [0,35,20,0,0,0], [0,0,0,10,10,0], [100,0,0,0,0,135]],after
        page.mouse.dblclick(*after['total'])
        expect(field).to_be_hidden()
        assert read()['series']==after['series'] and after['palette']==before['palette']
        assert page.evaluate('chartWrites')==0 and not errors and not network
        print('PASS waterfall inputs are editable directly; baseline and total recalculate, derived total is not directly editable',width,flush=True)
        browser.close()
        raise SystemExit(0)

    if pareto_derived:
        q('[data-studio-example="echarts-23"]').click()
        preview=q('.studio-example-preview')
        chart=preview.locator('.qy-chart-canvas')
        expect(chart.locator('svg')).to_have_count(1)
        module,=('/assets/'+f.name for f in (root/'assets').glob('index-*.js') if 'getInstanceByDom' in f.read_text())
        read=lambda:chart.evaluate("""async (node,path)=>{const E=await import(path),c=E.getInstanceByDom(node),o=c.getOption(),r=node.getBoundingClientRect();
          const series=o.series.map(x=>x.data),name=o.xAxis[0].data[1],p=c.convertToPixel({xAxisIndex:0,yAxisIndex:0},[name,series[0][1]/2]),t=c.convertToPixel({xAxisIndex:0,yAxisIndex:1},[name,series[1][1]]);
          return {point:[r.x+p[0],r.y+p[1]],total:[r.x+t[0],r.y+t[1]],series,palette:o.color};}""",module)
        before=read();page.mouse.dblclick(*before['point'])
        field=preview.get_by_role('textbox',name='在图上编辑数值')
        expect(field).to_have_value('25')
        field.fill('-1');field.press('Enter')
        expect(q('#utility-modal .studio-visual-chart-error')).to_contain_text('频数须为非负数')
        assert read()['series']==before['series']
        field.fill('30');field.press('Enter')
        expect(q('[data-example-insert]')).to_be_enabled()
        chart.locator('svg').wait_for(state='visible')
        after=read()
        frequencies=[40,30,15,12,8]
        cumulative=[round(sum(frequencies[:i+1])*100/sum(frequencies),2) for i in range(len(frequencies))]
        assert after['series']==[frequencies,cumulative],after
        page.mouse.dblclick(*after['total'])
        expect(field).to_be_hidden()
        assert read()['series']==after['series'] and after['palette']==before['palette']
        assert page.evaluate('chartWrites')==0 and not errors and not network
        print('PASS Pareto raw inputs are editable, cumulative percentages recalc, and the derived line is not directly editable',width,flush=True)
        browser.close()
        raise SystemExit(0)

    if gauge_readout:
        q('[data-studio-example="echarts-17"]').click()
        preview=q('.studio-example-preview')
        chart=preview.locator('.qy-chart-canvas')
        expect(chart.locator('svg')).to_have_count(1)
        module,=('/assets/'+f.name for f in (root/'assets').glob('index-*.js') if 'getInstanceByDom' in f.read_text())
        read=lambda:chart.evaluate("""async (node,path)=>{const E=await import(path),o=E.getInstanceByDom(node).getOption();
          const {data,min,max,axisLine}=o.series[0];return {data,min,max,axisLine,palette:o.color};}""",module)
        before=read();value=before['data'][0]['value']
        label=chart.get_by_text(str(value),exact=True)
        expect(label).to_have_count(1);label.dblclick()
        field=preview.get_by_role('textbox',name='在图上编辑数值')
        expect(field).to_have_value(str(value))
        field.fill('150');field.press('Enter')
        expect(q('#utility-modal .studio-visual-chart-error')).to_contain_text('仪表盘范围内')
        assert read()==before
        wanted_value=value+1
        if gauge_tick_ambiguity:
            field.fill('80');field.press('Enter')
            readings=chart.get_by_text('80',exact=True)
            expect(readings).to_have_count(2)
            assert readings.evaluate_all('nodes=>nodes.every(e=>!e.classList.contains("studio-visual-chart-target"))')
            point=chart.evaluate('''async(node,path)=>{const E=await import(path),c=E.getInstanceByDom(node),el=c.getModel().getSeriesByIndex(0).getData().getItemGraphicEl(0),s=el.shape,r=node.getBoundingClientRect();
               const p=el.transformCoordToGlobal(s.x+Math.cos(s.angle)*s.r*.38,s.y+Math.sin(s.angle)*s.r*.38);
               return [r.x+p[0],r.y+p[1]];}''',module)
            page.mouse.dblclick(*point)
            expect(field).to_have_value('80')
            wanted_value=81
            print('PASS duplicate gauge readout and scale tick are not guessed; the real pointer still edits the reading',width,flush=True)
        field.fill(str(wanted_value));field.press('Enter')
        expect(chart.get_by_text(str(wanted_value),exact=True)).to_be_visible()
        after=read()
        wanted=[{**before['data'][0],'value':wanted_value}]
        assert after=={**before,'data':wanted},(before,after)
        assert page.evaluate('chartWrites')==0 and not errors and not network
        print('PASS live gauge readout double click edits only the displayed data and retains allowed range/threshold colors',width,flush=True)
        browser.close()
        raise SystemExit(0)

    if radar_vertex:
        q('[data-studio-example="echarts-11"]').click()
        preview=q('.studio-example-preview')
        chart=preview.locator('.qy-chart-canvas')
        expect(chart.locator('svg')).to_have_count(1)
        module,=('/assets/'+f.name for f in (root/'assets').glob('index-*.js') if 'getInstanceByDom' in f.read_text())
        read=lambda:chart.evaluate("""async (node,path)=>{const E=await import(path),c=E.getInstanceByDom(node),o=c.getOption(),r=node.getBoundingClientRect();
          const coords=c.getModel().getSeriesByIndex(0).getData().getItemLayout(0);
          return {point:[r.x+coords[2][0],r.y+coords[2][1]],data:o.series[0].data,axes:o.radar[0].indicator,palette:o.color};}""",module)
        before=read();page.mouse.dblclick(*before['point'])
        field=preview.get_by_role('textbox',name='在图上编辑数值')
        expect(field).to_be_visible()
        original=before['data'][0]['value'][2]
        print('RADAR',before['data'][0]['value'],'field',field.input_value(),'expected',original,flush=True)
        expect(field).to_have_value(str(original))
        expect(field).to_have_attribute('aria-description','易用性')
        if os.environ.get('QY_AI_SCREENSHOTS'):
            preview.screenshot(path=Path(os.environ['QY_AI_SCREENSHOTS'])/'雷达图顶点就地编辑.png',animations='disabled')
        field.fill('120');field.press('Enter')
        expect(q('#utility-modal .studio-visual-chart-error')).to_contain_text('维度范围')
        assert read()['data']==before['data']
        field.fill(str(original+3));field.press('Enter')
        expect(q('[data-example-insert]')).to_be_enabled()
        chart.locator('svg').wait_for(state='visible')
        after=read()
        expected=before['data'].copy()
        expected[0]={**expected[0],'value':expected[0]['value'].copy()};expected[0]['value'][2]+=3
        assert after['data']==expected and after['axes']==before['axes'] and after['palette']==before['palette'],(before,after)
        print('PASS actual radar point edits exactly the clicked indicator without changing other scores',width,flush=True)
        assert page.evaluate('chartWrites')==0 and not errors and not network
        browser.close()
        raise SystemExit(0)

    if vector_variant:
        specimen=vector_variant
        q('[data-studio-example="echarts-'+specimen+'"]').click()
        preview=q('.studio-example-preview')
        chart=preview.locator('.qy-chart-canvas')
        expect(chart.locator('svg')).to_have_count(1)
        module,=('/assets/'+f.name for f in (root/'assets').glob('index-*.js') if 'getInstanceByDom' in f.read_text())
        box=specimen=='13'
        value_idx=2 if box else 1
        read=lambda:chart.evaluate("""async (node,[path,box])=>{const E=await import(path),c=E.getInstanceByDom(node),o=c.getOption(),r=node.getBoundingClientRect();
          const sample=o.series[0].data[1],category=o.xAxis[0].data[1],val=box?sample[2]:(sample[0]+sample[1])/2;
          const pt=c.convertToPixel({gridIndex:0},[category,val]);
          return {point:[r.x+pt[0],r.y+pt[1]],data:o.series[0].data,col:o.xAxis[0].data,palette:o.color};}""",[module,box])
        before=read();page.mouse.dblclick(*before['point'])
        field=preview.get_by_role('textbox',name='在图上编辑数值')
        expect(field).to_be_visible()
        original=before['data'][1][value_idx]
        print('VECTOR',specimen,before['data'][1],'FIELD',field.input_value(),'EXPECTED',original,flush=True)
        expect(field).to_have_value(str(original))
        expect(field).to_have_attribute('aria-description','中位数' if box else '收盘')
        field.fill('1000');field.press('Enter')
        expect(q('#utility-modal .studio-visual-chart-error')).to_contain_text('依次递增' if box else '最高、最低')
        assert read()['data']==before['data']
        field.fill(str(original+1));field.press('Enter')
        expect(q('[data-example-insert]')).to_be_enabled()
        chart.locator('svg').wait_for(state='visible')
        after=read()
        expected=before['data'].copy();expected[1]=expected[1].copy();expected[1][value_idx]+=1
        assert after['data']==expected and after['col']==before['col'] and after['palette']==before['palette'],(before,after)
        print('PASS direct edits change the intended median or closing price only; invalid vector bounds preserve data',specimen,width,flush=True)
        assert page.evaluate('chartWrites')==0 and not errors and not network
        browser.close()
        raise SystemExit(0)

    if sankey_edge:
        q('[data-studio-example="echarts-16"]').click()
        preview=q('.studio-example-preview')
        chart=preview.locator('.qy-chart-canvas')
        expect(chart.locator('svg')).to_have_count(1)
        module,=('/assets/'+f.name for f in (root/'assets').glob('index-*.js') if 'getInstanceByDom' in f.read_text())
        read=lambda:chart.evaluate("""async (node,path)=>{const E=await import(path),c=E.getInstanceByDom(node),o=c.getOption(),r=node.getBoundingClientRect();
          const el=c.getModel().getSeriesByIndex(0).getData('edge').getItemGraphicEl(0),s=el.shape,t=.38,u=1-t;
          const bez=(a,b,d,e)=>u*u*u*a+3*u*u*t*b+3*u*t*t*d+t*t*t*e;
          const x=bez(s.x1,s.cpx1,s.cpx2,s.x2)+(s.orient==='vertical'?s.extent*.45:0),y=bez(s.y1,s.cpy1,s.cpy2,s.y2)+(s.orient==='vertical'?0:s.extent*.45);
          const pt=el.transformCoordToGlobal(x,y);
          return {point:[r.x+pt[0],r.y+pt[1]],links:o.series[0].links,nodes:o.series[0].data, palette:o.color};}""",module)
        before=read();page.mouse.click(*before['point'])
        modify=preview.get_by_role('button',name='修改图形属性')
        expect(modify).to_be_visible();modify.click()
        form=preview.locator('.studio-visual-chart-form')
        value=form.get_by_label('权重',exact=True)
        expect(value).to_have_value(str(before['links'][0]['value']))
        value.fill('0');form.get_by_role('button',name='应用到预览').click()
        expect(q('#utility-modal .studio-visual-chart-error')).to_contain_text('必须大于 0')
        blocked=read();assert blocked['links']==before['links'],(blocked,before)
        value.fill('63');form.get_by_role('button',name='应用到预览').click()
        expect(q('[data-example-insert]')).to_be_enabled()
        chart.locator('svg').wait_for(state='visible')
        after=read()
        expected=before['links'].copy();expected[0]={**expected[0],'value':63}
        assert after['links']==expected and after['nodes']==before['nodes'] and after['palette']==before['palette'],(before,after)
        print('PASS actual Sankey edge changes only selected edge weight; invalid zero rejected in its property panel',width,flush=True)
        assert page.evaluate('chartWrites')==0 and not errors and not network
        browser.close()
        raise SystemExit(0)

    if direct_bubble:
        q('[data-studio-example="echarts-10"]').click()
        preview=q('.studio-example-preview')
        chart=preview.locator('.qy-chart-canvas')
        expect(chart.locator('svg')).to_have_count(1)
        module,=('/assets/'+f.name for f in (root/'assets').glob('index-*.js') if 'getInstanceByDom' in f.read_text())
        def read():
            return chart.evaluate("""async (node,path)=>{const E=await import(path),c=E.getInstanceByDom(node),o=c.getOption(),r=node.getBoundingClientRect(),p=c.convertToPixel({gridIndex:0},o.series[0].data[2].value.slice(0,2));
             return {point:[r.x+p[0],r.y+p[1]],data:o.series[0].data,size:c.getModel().getSeriesByIndex(0).getData().getItemVisual(2,'symbolSize'), palette:o.color};}""",module)
        before=read()
        page.mouse.click(*before['point'])
        modify=preview.get_by_role('button',name='修改图形属性')
        expect(modify).to_be_visible();modify.click()
        form=preview.locator('.studio-visual-chart-form')
        expect(form).to_be_visible()
        print('BUBBLE_FIELDS',form.locator('label').all_text_contents(),'ACTUAL_SIZE',before['size'],flush=True)
        size=form.get_by_label('气泡直径（像素）')
        expect(size).to_have_value(str(before['size']))
        size.fill('-2');form.get_by_role('button',name='应用到预览').click()
        feedback=q('#utility-modal .studio-visual-chart-error')
        expect(feedback).to_contain_text('1–120')
        if local_property_feedback:
            assert feedback.evaluate("e=>e.parentElement.matches('.studio-chart-context-panel')")
            assert feedback.evaluate("e=>{const r=e.getBoundingClientRect(),p=e.parentElement.getBoundingClientRect();return r.top>=p.top&&r.bottom<=p.bottom+2;}")
            if os.environ.get('QY_AI_SCREENSHOTS'):
                preview.screenshot(path=Path(os.environ['QY_AI_SCREENSHOTS'])/'气泡图输入出错就地提示.png',animations='disabled')
        unchanged=read()
        assert all(unchanged[key]==before[key] for key in ['data','size','palette']),(before,unchanged)
        size.fill('32')
        if local_property_feedback:
            expect(feedback).to_have_text('')
        form.get_by_role('button',name='应用到预览').click()
        expect(q('[data-example-insert]')).to_be_enabled()
        chart.locator('svg').wait_for(state='visible')
        after=read()
        assert before['size']!=32 and after['size']==32,(before,after)
        expected=before['data'].copy();expected[2]={**expected[2],'symbolSize':32}
        assert after['data']==expected and after['palette']==before['palette'],(before,after)
        if preserve_point_style:
            page.mouse.click(*after['point'])
            expect(modify).to_be_visible();modify.click()
            form.get_by_label('图形颜色',exact=True).fill('#c72b5e')
            form.get_by_role('button',name='应用到预览').click()
            expect(q('[data-example-insert]')).to_be_enabled()
            chart.locator('svg').wait_for(state='visible')
            styled=read()
            assert styled['data'][2].get('itemStyle',{}).get('color')=='#c72b5e',styled
            q('[data-example-tab="data"]').click()
            q('.studio-gallery-chart-form').get_by_label('图表标题').fill('散点图只改标题')
            q('[data-example-refresh]').click()
            expect(chart.get_by_text('散点图只改标题',exact=True)).to_be_visible()
            titled=read()
            assert titled['palette']==styled['palette'] and titled['data']==styled['data'],(styled,titled)
            if os.environ.get('QY_AI_SCREENSHOTS'):
                preview.screenshot(path=Path(os.environ['QY_AI_SCREENSHOTS'])/'改图表标题保留自定颜色.png',animations='disabled')
            print('PASS editing just the advanced chart heading preserves palette and selected bubble custom color',width,flush=True)
            q('[data-example-tab="data"]').click()
            q('.studio-gallery-chart-form').get_by_label('配色 3',exact=True).fill('#923465')
            q('[data-example-refresh]').click()
            expect(chart.get_by_text('散点图只改标题',exact=True)).to_be_visible()
            recolored=read()
            assert recolored['palette'][2]=='#923465' and recolored['data'][2]['itemStyle']['color']=='#923465',recolored
            assert [pt['value'] for pt in recolored['data']]==[pt['value'] for pt in styled['data']]
            print('PASS explicitly changing the palette still recolors the point without modifying chart data',width,flush=True)
        assert page.evaluate('chartWrites')==0 and not errors and not network,(errors,network)
        print('PASS actual bubble enlarges from original diameter to 32 without modifying the input vector or other points',width,flush=True)
        browser.close()
        raise SystemExit(0)

    if direct_bar or direct_heatmap or series_variant:
        specimen = 'echarts-12' if direct_heatmap else 'echarts-'+(series_variant or '2')
        edited_series = 1 if series_variant=='8' else 0
        q('[data-studio-example="' + specimen + '"]').click()
        preview=q('.studio-example-preview')
        chart=preview.locator('.qy-chart-canvas')
        expect(chart.locator('svg')).to_have_count(1)
        module,=('/assets/'+f.name for f in (root/'assets').glob('index-*.js') if 'getInstanceByDom' in f.read_text())
        page.wait_for_function('''async path=>{
          const E=await import(path),node=document.querySelector('.studio-example-preview .qy-chart-canvas');
          return !!node&&E.getInstanceByDom(node).getZr().animation.isFinished();
        }''',arg=module)
        def data():
            return chart.evaluate('''async (node,[path,seriesIndex])=>{const E=await import(path),o=E.getInstanceByDom(node).getOption();
              const attrs=axes=>axes.map(a=>({type:a.type,name:a.name,data:a.data}));
              return {data:o.series[seriesIndex].data,other:o.series.filter((x,i)=>i!==seriesIndex).map(x=>x.data),xAxis:attrs(o.xAxis),yAxis:attrs(o.yAxis),colors:o.color};}''',[module,edited_series])
        before=data()
        coords=chart.evaluate('''async(node,[path,heatmap,seriesIndex])=>{const E=await import(path),chart=E.getInstanceByDom(node),o=chart.getOption();
           const r=node.getBoundingClientRect();
           if (heatmap) {
             const [x,y]=o.series[0].data[2],at=chart.convertToPixel({gridIndex:0},[x,y]);
             return [r.x+at[0],r.y+at[1]];
           }
           const current=o.series[seriesIndex],v=current.data[2];
           if(current.yAxisIndex===1){
             const category=o.xAxis[0].data[2],p=chart.convertToPixel({xAxisIndex:0,yAxisIndex:1},[category,v]);
             return [r.x+p[0],r.y+p[1]];
           }
           if (o.yAxis[0].type==='category'){
             const category=o.yAxis[0].data[2],high=chart.convertToPixel({gridIndex:0},[v,category]),base=chart.convertToPixel({gridIndex:0},[0,category]);
             return [r.x+(high[0]+base[0])/2,r.y+high[1]];
           }
           const category=o.xAxis[0].data[2],high=chart.convertToPixel({gridIndex:0},[category,v]);
           if(o.series[0].type==='line')return [r.x+high[0],r.y+high[1]];
           const base=chart.convertToPixel({gridIndex:0},[category,0]);
           return [r.x+high[0],r.y+(high[1]+base[1])/2];}''',[module,direct_heatmap,edited_series])
        if direct_input_label:
            page.mouse.click(*coords)
            expect(preview.get_by_role('button',name='修改图中数值')).to_be_visible()
        page.mouse.dblclick(*coords)
        direct=preview.get_by_role('textbox',name='在图上编辑数值')
        expect(direct).to_be_visible()
        if direct_input_label:
            expect(direct).to_have_attribute('aria-description','数值')
        expected_value=before['data'][2][2] if direct_heatmap else before['data'][2]
        expect(direct).to_have_value(str(expected_value))
        direct.fill('999');direct.press('Escape')
        expect(direct).to_be_hidden()
        assert data()==before
        page.mouse.dblclick(*coords)
        expect(direct).to_have_value(str(expected_value))
        updated_value=expected_value-3 if direct_heatmap else expected_value+3
        direct.fill(str(updated_value))
        if direct_heatmap and os.environ.get('QY_AI_SCREENSHOTS'):
            preview.screenshot(path=Path(os.environ['QY_AI_SCREENSHOTS'])/'heatmap-inline-value.png',animations='disabled')
        direct.press('Enter')
        expect(q('[data-example-insert]')).to_be_enabled()
        chart.locator('svg').wait_for(state='visible')
        after=data()
        expected=before['data'].copy()
        if direct_heatmap:
            expected[2]=[*expected[2][:2],updated_value]
        else:
            expected[2]=updated_value
        assert after=={**before,'data':expected},(before,after)
        if preview_history:
            undo=q('#utility-modal').get_by_role('button',name='撤销图形操作')
            redo=q('#utility-modal').get_by_role('button',name='重做图形操作')
            expect(undo).to_be_enabled()
            expect(redo).to_be_disabled()
            def verify_data(points):
                page.wait_for_function('''async ([path,points])=>{const E=await import(path),canvas=document.querySelector('.studio-example-preview .qy-chart-canvas'),o=canvas&&E.getInstanceByDom(canvas)?.getOption();return o&&JSON.stringify(o.series[0].data)===JSON.stringify(points);}''',arg=[module,points])
                assert data()=={**before,'data':points}
            undo.click()
            verify_data(before['data'])
            expect(redo).to_be_enabled()
            redo.click()
            verify_data(expected)
            preview.focus()
            page.keyboard.press('Control+z')
            verify_data(before['data'])
            q('[data-example-tab="data"]').click()
            q('[data-example-tab="preview"]').click()
            expect(redo).to_be_enabled()
            redo.click()
            verify_data(expected)
            if preview_history_boundary:
                q('[data-example-tab="data"]').click()
                q('.studio-gallery-chart-form').get_by_label('图表标题').fill('设置提交标题')
                q('[data-example-refresh]').click()
                expect(chart.get_by_text('设置提交标题',exact=True)).to_be_visible()
                expect(undo).to_be_hidden();expect(redo).to_be_hidden()
                verify_data(expected)
                chart.get_by_text('设置提交标题',exact=True).dblclick()
                title_edit=preview.get_by_role('textbox',name='在图上编辑文字')
                expect(title_edit).to_have_value('设置提交标题')
                title_edit.fill('画布临时标题');title_edit.press('Enter')
                expect(chart.get_by_text('画布临时标题',exact=True)).to_be_visible()
                expect(undo).to_be_enabled()
                undo.click()
                expect(chart.get_by_text('设置提交标题',exact=True)).to_be_visible()
                verify_data(expected)
                print('PASS newly applied settings reset stale chart history; subsequent local undo starts from the settings',width,flush=True)
            if preview_history_close:
                dialogs=[]
                def dismiss_dialog(dialog):
                    dialogs.append(dialog.message);dialog.dismiss()
                page.on('dialog',dismiss_dialog)
                q('#utility-close').click()
                expect(q('#utility-modal')).to_be_visible()
                assert len(dialogs)==1
                verify_data(expected)
                undo.click()
                verify_data(before['data'])
                q('#utility-close').click()
                expect(q('#utility-modal')).to_be_hidden()
                assert len(dialogs)==1,dialogs
                expect(q('#preview')).to_contain_text('测试段落必须原样保留。')
                q('[data-studio-example="echarts-2"]').click()
                expect(q('[data-example-insert]')).to_be_enabled()
                verify_data(before['data'])
                expect(undo).to_be_hidden();expect(redo).to_be_hidden()
                print('PASS cancel keeps dirty chart draft, undo-to-original closes cleanly, reopening has empty history',width,flush=True)
            print('PASS chart draft Undo and Redo are local; buttons and keyboard do not write the document',width,flush=True)
        assert page.evaluate('chartWrites')==0 and not errors and not network,(errors,network)
        print('PASS actual double click changes exactly one value; axes, labels and colors retained',specimen,width,flush=True)
        browser.close()
        raise SystemExit(0)

    if favorites_roundtrip:
        specimen=next(x for x in examples if x['id']=='echarts-2')
        title=specimen['title']
        q('.studio-chart-catalog input[type=search]').fill(title)
        expect(q('[data-studio-example="echarts-2"]')).to_have_count(1)
        star=q('[data-chart-favorite="echarts-2"]')
        expect(star).to_have_attribute('aria-pressed','false')
        star.click();expect(star).to_have_attribute('aria-pressed','true')
        quick=q('.studio-chart-catalog').get_by_role('button',name='常用图表',exact=True)
        quick.click()
        expect(q('.studio-chart-summary')).to_have_text('已收藏 1 项 · 可直接拖入正文')
        tile=q('[data-studio-example="echarts-2"]')
        marker=q('#preview p').filter(has_text='定位段落。')
        tile.scroll_into_view_if_needed();marker.scroll_into_view_if_needed()
        src=tile.bounding_box();dst=marker.bounding_box()
        assert src and dst and dst['y']+6<page.viewport_size['height'],(src,dst)
        x,y=src['x']+min(src['width']/2,20),src['y']+min(src['height']/2,14)
        tx,ty=dst['x']+18,dst['y']+3
        page.mouse.move(x,y);page.mouse.down()
        page.mouse.move(x-12,y,steps=6)
        page.mouse.move(tx,ty,steps=18);page.mouse.move(tx+1,ty,steps=2)
        expect(q('#studio-chart-drop-marker')).to_be_visible()
        expect(q('#studio-writing-target')).to_contain_text('定位段落。')
        page.mouse.up()
        expect(q('[data-example-insert]')).to_be_enabled(timeout=15000)
        q('[data-example-insert]').click()
        expect(q('#preview .qy-chart-canvas svg')).to_have_count(1)
        assert page.evaluate('chartWrites')==0
        q('#save-button').click()
        page.wait_for_function("()=>localStorage.getItem('qy-favorite-saved')?.includes('~~~echarts')")
        saved=page.evaluate("localStorage.getItem('qy-favorite-saved')")
        assert saved.index('前文保持。')<saved.index('~~~echarts')<saved.index('定位段落。')<saved.index('后文保持。')
        assert saved.count('~~~echarts')==1 and page.evaluate('chartWrites')==1
        page.reload();expect(q('.app-shell')).to_have_attribute('data-ready','true')
        expect(q('#preview .qy-chart-canvas svg')).to_have_count(1)
        if q('[data-studio-module=charts]').get_attribute('aria-expanded')!='true':q('[data-studio-module=charts]').click()
        expect(q('[data-studio-example="echarts-2"]')).to_have_count(1)
        expect(star).to_have_attribute('aria-pressed','true')
        star.click();expect(q('[data-studio-example="echarts-2"]')).to_have_count(0)
        expect(q('#preview .qy-chart-canvas svg')).to_have_count(1)
        assert saved==page.evaluate("localStorage.getItem('qy-favorite-saved')") and page.evaluate('chartWrites')==0
        assert not errors and not network,(errors,network)
        print('PASS favorite charts: search/collection, real drag to indicated paragraph, one explicit save, reopen and removal does not change document',width,flush=True)
        browser.close()
        raise SystemExit(0)

    for item in examples:
        if catalog.get_attribute('aria-expanded') != 'true':
            catalog.click()
        tile = q('[data-studio-example="' + item['id'] + '"]')
        if not tile.count():
            all_charts.click()
        tile.click()
        expect(q('#utility-title')).to_contain_text(item['title'])
        insert = q('[data-example-insert]')
        expect(insert).to_be_enabled(timeout=18000)
        preview = q('.studio-example-preview')
        assert preview.locator('svg,canvas,input,.qy-metric-grid,.qy-calculator').count() > 0, item['id']
        expect(preview.locator('.mermaid-error,.qy-rich-error')).to_have_count(0)
        insert.scroll_into_view_if_needed()
        box = insert.bounding_box()
        assert box and box['x'] >= 0 and box['x'] + box['width'] <= width, (item['id'], box)
        assert insert.evaluate("""e=>{const r=e.getBoundingClientRect();
           return e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));}"""), item['id']
        q('#utility-close').click()
        expect(q('#utility-modal')).to_be_hidden()
        print('PASS editable preview', item['id'], flush=True)

    assert page.evaluate('chartWrites') == 0 and not network and not errors, (network, errors)
    expect(q('#preview')).to_contain_text('测试段落必须原样保留。')
    print(f'PASS {len(examples)} actual chart canvases and reachable insert controls at {width}px; no writes or external requests', flush=True)
    browser.close()
