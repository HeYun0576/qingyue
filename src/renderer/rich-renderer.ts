import {inlineChartBytes} from './inline-chart-export.mjs';
import {chartHeight,fitChartOption,fitDefaultChartHeader} from './responsive-chart.mjs';
import { safeSvg } from '../assets/images';
import { chartOption, parseRichJson, calculatorSpec, evaluateExpression } from './rich-spec.mjs';
import type { EChartsOption, ECElementEvent } from 'echarts';

const kinds = ['echarts','svg','graph','dashboard','qingyue-ui'];
const disposeByRoot = new WeakMap<HTMLElement, Set<() => void>>();
let echartsModule: Promise<typeof import('echarts')> | undefined;
export type RichChartHit = {seriesIndex:number; dataIndex:number; dataType?:string; name?:string; data?:unknown; dimensionIndex?:number};
type ChartSelection=(hit:RichChartHit,element?:Element,double?:boolean,position?:{x:number;y:number})=>void;
const chartSelectors = new WeakMap<HTMLElement,ChartSelection>();
export function bindRichChartSelection(root:HTMLElement,select:ChartSelection){
  chartSelectors.set(root,select);
  return ()=>{if(chartSelectors.get(root)===select)chartSelectors.delete(root);};
}

function register(root: HTMLElement, cleanup: () => void) {
  let callbacks = disposeByRoot.get(root);
  if (!callbacks) { callbacks = new Set(); disposeByRoot.set(root, callbacks); }
  callbacks.add(cleanup);
}
export function disposeRichBlocks(root: HTMLElement) {
  for (const cleanup of disposeByRoot.get(root) || []) cleanup();
  disposeByRoot.delete(root);
}
function node<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, css?: string) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (css) element.className = css;
  return element;
}
function title(root: HTMLElement, value: unknown) {
  if (typeof value === 'string' && value) root.append(node('h4', value, 'qy-rich-title'));
}
function attachError(root: HTMLElement, error: unknown, source: string) {
  root.removeAttribute('aria-busy');
  root.replaceChildren(node('p', '图表无法显示：' + (error instanceof Error ? error.message : String(error)), 'qy-rich-error'));
  const details = node('details'); details.append(node('summary','查看原始配置'),node('pre',source));
  root.append(details);
}
function renderDashboard(root: HTMLElement, source: string) {
  const data = parseRichJson(source);
  if (!Array.isArray(data.metrics) || data.metrics.length > 24 || !data.metrics.length) throw new Error('dashboard 需要 1–24 项 metrics');
  title(root,data.title);
  if(typeof data.accent==='string'&&/^#[a-f\d]{6}$/i.test(data.accent))root.style.setProperty('--qy-chart-accent',data.accent);
  const grid = node('div',undefined,'qy-metric-grid');
  if(data.presentation==='list')grid.classList.add('qy-metric-grid-list');
  for (const m of data.metrics) {
    if (!m || typeof m.label !== 'string' || !['number','string'].includes(typeof m.value)) throw new Error('指标需要 label 和 value');
    const card = node('div',undefined,'qy-metric');
    card.append(node('span',m.label,'qy-metric-label'), node('strong',String(m.value) + (typeof m.unit==='string' ? ' '+m.unit : ''),'qy-metric-value'));
    if (typeof m.detail==='string') card.append(node('span',m.detail,'qy-metric-label'));
    if (typeof m.progress==='number') { const progress = node('progress'); progress.max=100; progress.value=Math.max(0,Math.min(100,m.progress)); card.append(progress); }
    grid.append(card);
  }
  root.append(grid);
}
function renderCalculator(root: HTMLElement, source: string) {
  const spec=calculatorSpec(source);
  title(root,spec.title);
  if(typeof spec.accent==='string'&&/^#[a-f\d]{6}$/i.test(spec.accent))root.style.setProperty('--qy-chart-accent',spec.accent);
  const values:Record<string,number> = Object.fromEntries(spec.inputs.map(input=>[input.id,input.value]));
  const grid=node('div',undefined,'qy-metric-grid');
  if(spec.presentation==='list')grid.classList.add('qy-metric-grid-list');
  const outputs=spec.outputs.map(out=>{
    const card=node('div',undefined,'qy-metric'); const result=node('strong','','qy-metric-value');
    card.append(node('span',out.label,'qy-metric-label'),result);grid.append(card);return {out,result};
  });
  const update=()=>outputs.forEach(({out,result})=>{
    try { result.textContent=evaluateExpression(out.expr,values).toFixed(out.decimals??2)+(out.unit?' '+out.unit:''); }
    catch { result.textContent='—'; }
  });
  for (const item of spec.inputs) {
    const label=node('label',undefined,'qy-calculator-input');
    const summary=node('span',item.label||item.id), display=node('strong',String(item.value)+(item.unit?' '+item.unit:''));
    const control=node('input');control.type='range';control.min=String(item.min);control.max=String(item.max);control.step=String(item.step??1);control.value=String(item.value);
    control.setAttribute('aria-label',item.label||item.id);
    control.addEventListener('input',()=>{values[item.id]=Number(control.value);display.textContent=control.value+(item.unit?' '+item.unit:'');update();});
    label.append(summary,display,control);root.append(label);
  }
  root.append(grid); update();
}
async function saveImage(uri: string, extension: 'svg'|'png') {
  const data=inlineChartBytes(uri,extension);
  const destination=await window.qingyue.saveAsDialog('图表.'+extension);
  if (!destination) return;
  await window.qingyue.writeBinary({path:destination,data});
}
function exportButton(root: HTMLElement, label: string, callback: () => Promise<void>) {
  const button=node('button',label,'button ghost qy-rich-export');
  button.type='button';button.addEventListener('click',()=>{button.disabled=true;button.textContent=label;button.removeAttribute('title');void callback().catch(e=>{button.title=String(e);button.textContent='导出失败';}).finally(()=>button.disabled=false);});root.append(button);
}
function svgUri(source: string) { return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(source); }
async function renderBlock(root: HTMLElement, host: HTMLElement, kind: string, source: string, theme: string, width: number, previewViewport?:HTMLElement) {
  if (kind==='svg') {
    if (source.length>512*1024) throw new Error('SVG 超过 512 KiB');
    const uri=svgUri(safeSvg(source)), image=node('img');image.src=uri;image.alt='SVG 矢量图';image.loading='lazy';host.append(image);
    exportButton(host,'导出 SVG',()=>saveImage(uri,'svg'));return;
  }
  if (kind==='dashboard') {renderDashboard(host,source);return;}
  if (kind==='qingyue-ui') {renderCalculator(host,source);return;}
  const options=chartOption(source,kind);
  // A private key on the renderer's transient option avoids choosing a
  // different tree branch when two visible labels are identical.
  if(__STUDIO__&&chartSelectors.has(root)){
    const all=Array.isArray(options.series)?options.series:[options.series];
    const stamp=(points:unknown,path:number[],depth:number)=>{
      if(!Array.isArray(points)||depth>12)return;
      points.forEach((p,i)=>{
        if(!p||typeof p!=='object'||Array.isArray(p))return;
        p.__qyCanvasPath=[...path,i];stamp(p.children,p.__qyCanvasPath,depth+1);
      });
    };
    for(const s of all)if(['tree','treemap','sunburst'].includes(s?.type))stamp(s.data,[],0);
  }
  const canvas=node('div',undefined,'qy-chart-canvas');
  const loading=node('span','图表加载中…','qy-chart-loading');
  loading.setAttribute('aria-hidden','true');
  canvas.append(loading);host.append(canvas);host.setAttribute('aria-busy','true');
  echartsModule ||= import('echarts').catch(error=>{echartsModule=undefined;throw error;});
  const echarts=await echartsModule.catch(()=>{throw new Error('图表组件未能加载，请重新打开应用后再试。');});
  if (!host.isConnected || !root.contains(host)) return;
  const docBlock=__STUDIO__&&root.id==='preview';
  const fitCanvas=Boolean(previewViewport?.closest('.studio-quick-chart'));
  const adaptive=docBlock||Boolean(__STUDIO__&&previewViewport);
  const desiredHeight=(w:number)=>fitCanvas?canvas.clientHeight:docBlock?chartHeight(w):(previewViewport?Math.max(148,Math.min(360,previewViewport.clientHeight-22)):360);
  const displayHeight=(h:number)=>{if(docBlock||previewViewport&&!fitCanvas){canvas.style.minHeight=h+'px';canvas.style.height=h+'px';}};
  const sizeClass=(w:number)=>w<285?'tiny':w<425?'compact':'wide';
  const heading=Array.isArray(options.title)?options.title.map((v:any)=>v?.text).filter(Boolean).join(' / '):options.title?.text;
  if(typeof heading==='string'&&heading){canvas.setAttribute('aria-label',heading);canvas.title=heading;}
  let lastWidth=canvas.clientWidth||host.clientWidth||width,lastHeight=desiredHeight(lastWidth)||148,tier=sizeClass(lastWidth),lastOptionsWidth=lastWidth,lastOptionsHeight=lastHeight;
  displayHeight(lastHeight);
  loading.remove();
  const chart=echarts.init(canvas,theme==='dark'?'dark':undefined,{renderer:'svg',width:lastWidth,height:lastHeight});
  if(chartSelectors.has(root)){
    const send=(event:ECElementEvent,double:boolean)=>{
      if(event.componentType!=='series'||!Number.isInteger(event.seriesIndex)||!Number.isInteger(event.dataIndex))return;
      const hit:RichChartHit={seriesIndex:event.seriesIndex!,dataIndex:event.dataIndex!,dataType:event.dataType,name:event.name,data:event.data};
      const native=event.event?.event as MouseEvent|undefined,target=native?.target;
      const element=target instanceof Element&&target.closest('svg')&&canvas.contains(target)?target:undefined;
      const series=Array.isArray(options.series)?options.series[hit.seriesIndex]:options.series;
      if(series?.type==='radar'&&native){
        // ECharts reports the whole radar item for a clicked marker. Resolve a
        // dimension only if the pointer clearly lands on one rendered vertex.
        try{
          const model=(chart as any).getModel().getSeriesByIndex(hit.seriesIndex);
          const data=model.getData(),at=data.indexOfRawIndex(hit.dataIndex);
          const points=data.getItemLayout(at);
          const rect=canvas.getBoundingClientRect();
          if(Array.isArray(points)&&points.length>2&&rect.width>0&&rect.height>0){
            const sx=rect.width/chart.getWidth(),sy=rect.height/chart.getHeight();
            const distances=points.slice(0,-1).flatMap((point:unknown,index:number)=>{
              if(!Array.isArray(point)||!point.slice(0,2).every(Number.isFinite))return [];
              const px=rect.x+point[0]*sx,py=rect.y+point[1]*sy;
              return [{index,d:Math.hypot(native.clientX-px,native.clientY-py)}];
            }).sort((a,b)=>a.d-b.d);
            const first=distances[0],second=distances[1];
            if(first&&first.d<=9&&(!second||second.d-first.d>1.5))hit.dimensionIndex=first.index;
          }
        }catch{/* fall back to the visible dimension property list */}
      }
      chartSelectors.get(root)?.(hit,element,double,native?{x:native.clientX,y:native.clientY}:undefined);
    };
    chart.on('click',event=>send(event,false));
    chart.on('dblclick',event=>send(event,true));
  }
  let frame=0, zoomInteracted=false;
  chart.on('datazoom',()=>{zoomInteracted=true;});
  const paint=(w:number)=>chart.setOption((adaptive?fitChartOption(options,w,lastHeight):fitDefaultChartHeader(options)) as EChartsOption,{notMerge:true,lazyUpdate:false});
  const resize=new ResizeObserver(()=>{
    if(frame)return;
    frame=requestAnimationFrame(()=>{
      frame=0;const next=canvas.clientWidth,height=desiredHeight(next);
      if(next>0&&height>0&&(next!==lastWidth||height!==lastHeight)&&!chart.isDisposed()){
        const opt=adaptive&&(sizeClass(next)!==tier||Math.abs(next-lastOptionsWidth)>=16||Math.abs(height-lastOptionsHeight)>=12);
        const shrinking=next<lastWidth||height<lastHeight;
        const updateOptions=()=>{
         const nextTier=sizeClass(next), current=chart.getOption();
         const selected=(current.legend as any[]|undefined)?.map(v=>v.selected);
         const adjusted=fitChartOption(options,next,height);
         const legends=Array.isArray(adjusted.legend)?adjusted.legend:adjusted.legend?[adjusted.legend]:[];
         legends.forEach((l:any,i:number)=>{if(selected?.[i])l.selected=selected[i];});
         if(nextTier!==tier&&zoomInteracted){
          // Preserve the effective user-selected window, not the source defaults.
          // Percentage endpoints refer to the same immutable data before and after resize.
          const sourceZoom=Array.isArray(adjusted.dataZoom)?adjusted.dataZoom:adjusted.dataZoom?[adjusted.dataZoom]:[];
          const currentZoom=current.dataZoom as Array<{start?:number;end?:number}>|undefined;
          sourceZoom.forEach((zoom,index)=>{
           const live=currentZoom?.[index];
           if(typeof live?.start!=='number'||typeof live.end!=='number'||!Number.isFinite(live.start)||!Number.isFinite(live.end))return;
           delete zoom.startValue;delete zoom.endValue;
           zoom.start=live.start;zoom.end=live.end;zoom.rangeMode=['percent','percent'];
          });
         }
         // A tier change must clear compact-only option properties; in a tier
         // merge just width-dependent labels so interactive state stays intact.
         chart.setOption((nextTier!==tier?adjusted:{title:adjusted.title,legend:adjusted.legend,series:adjusted.series,grid:adjusted.grid,xAxis:adjusted.xAxis,yAxis:adjusted.yAxis}) as EChartsOption,{notMerge:nextTier!==tier,silent:true});
         tier=nextTier;lastOptionsWidth=next;lastOptionsHeight=height;
        };
        // Adopt compact constraints before any smaller layout. A narrow
        // intermediate layout with stale fixed margins can degenerate a sankey.
        if(opt&&shrinking)updateOptions();
        lastWidth=next;lastHeight=height;displayHeight(height);
        chart.resize({width:next,height,silent:true});
        if(opt&&!shrinking)updateOptions();
      }
    });
  });
  try {paint(lastWidth);host.removeAttribute('aria-busy');resize.observe(canvas);if(previewViewport&&!fitCanvas)resize.observe(previewViewport);}
  catch(error){resize.disconnect();if(frame)cancelAnimationFrame(frame);chart.dispose();throw error;}
  register(root,()=>{resize.disconnect();if(frame)cancelAnimationFrame(frame);if(!chart.isDisposed())chart.dispose();});
  const imageUri=()=>chart.getDataURL({type:'svg',excludeComponents:['toolbox']});
  exportButton(host,'导出 SVG',()=>saveImage(imageUri(),'svg'));
  exportButton(host,'导出 PNG',async()=>{
    const image=new Image();image.src=imageUri();await image.decode();
    const bitmap=document.createElement('canvas');bitmap.width=Math.min(4096,Math.max(1,image.naturalWidth*2));bitmap.height=Math.min(4096,Math.max(1,image.naturalHeight*2));
    const ctx=bitmap.getContext('2d');if(!ctx)throw new Error('无法创建图像');ctx.drawImage(image,0,0,bitmap.width,bitmap.height);
    await saveImage(bitmap.toDataURL('image/png'),'png');
  });
}
export async function renderRichBlocks(root: HTMLElement, theme: string,previewViewport?:HTMLElement) {
  const blocks=[...root.querySelectorAll<HTMLElement>(kinds.map(k=>'pre code.language-'+k).join(','))];
  if(!blocks.length)return;
  // Read the stable container width before replacing any blocks; alternating
  // replacements and width reads forces layout once per chart in long documents.
  const width=Math.max(320,root.clientWidth||720);
  const pending: Promise<void>[]=[];
  for(const [index,code] of blocks.entries()) {
    if (!root.contains(code)) continue;
    const pre=code.closest('pre');if(!pre)continue;
    const kind=kinds.find(k=>code.classList.contains('language-'+k));if(!kind)continue;
    const source=code.textContent||'';
    const host=node('div',undefined,'qy-rich-block');
    const sourceLine=code.getAttribute('data-qy-line')||pre.getAttribute('data-qy-line');if(sourceLine)host.dataset.qyLine=sourceLine;
    if(index>=32){attachError(host,new Error('每篇文档最多渲染 32 个富图表'),source);pre.replaceWith(host);continue;}
    pre.replaceWith(host);
    const task=renderBlock(root,host,kind,source,theme,width,previewViewport).catch(error=>{if(root.contains(host))attachError(host,error,source);});
    pending.push(task);
  }
  await Promise.all(pending);
}
export function staticRichExport(root: HTMLElement) {
  root.querySelectorAll('.qy-rich-export,.qy-calculator-input input,.qy-chart-loading').forEach(el=>el.remove());
  root.querySelectorAll<HTMLElement>('.qy-rich-block').forEach(el=>{el.style.breakInside='avoid';});
}
