import { safeSvg } from '../assets/images';
import { chartOption, parseRichJson, calculatorSpec, evaluateExpression } from './rich-spec.mjs';
import type { EChartsOption } from 'echarts';

const kinds = ['echarts','svg','graph','dashboard','qingyue-ui'];
const disposeByRoot = new WeakMap<HTMLElement, Set<() => void>>();
let echartsModule: Promise<typeof import('echarts')> | undefined;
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
  root.replaceChildren(node('p', '图表无法显示：' + (error instanceof Error ? error.message : String(error)), 'qy-rich-error'));
  const details = node('details'); details.append(node('summary','查看原始配置'),node('pre',source));
  root.append(details);
}
function renderDashboard(root: HTMLElement, source: string) {
  const data = parseRichJson(source);
  if (!Array.isArray(data.metrics) || data.metrics.length > 24 || !data.metrics.length) throw new Error('dashboard 需要 1–24 项 metrics');
  title(root,data.title);
  const grid = node('div',undefined,'qy-metric-grid');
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
  const values:Record<string,number> = Object.fromEntries(spec.inputs.map(input=>[input.id,input.value]));
  const grid=node('div',undefined,'qy-metric-grid');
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
async function saveImage(uri: string, extension: string) {
  const destination=await window.qingyue.saveAsDialog('图表.'+extension);
  if (!destination) return;
  const response=await fetch(uri);
  if (!response.ok) throw new Error('图表提取失败');
  await window.qingyue.writeBinary({path:destination,data:new Uint8Array(await response.arrayBuffer())});
}
function exportButton(root: HTMLElement, label: string, callback: () => Promise<void>) {
  const button=node('button',label,'button ghost qy-rich-export');
  button.type='button';button.addEventListener('click',()=>{button.disabled=true;void callback().catch(e=>{button.title=String(e);button.textContent='导出失败';}).finally(()=>button.disabled=false);});root.append(button);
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
  echartsModule ||= import('echarts').catch(error=>{echartsModule=undefined;throw error;});
  const echarts=await echartsModule;
  if (!host.isConnected || !root.contains(host)) return;
  const canvas=node('div',undefined,'qy-chart-canvas'); host.append(canvas);
  // A Studio workbench may explicitly provide its fixed-height preview
  // viewport. Reading and publication retain the original 360px height.
  const desiredHeight=()=>previewViewport?Math.max(148,Math.min(360,previewViewport.clientHeight-22)):360;
  let lastHeight=desiredHeight(),lastWidth=Math.max(300,host.clientWidth||width);
  if(previewViewport){canvas.style.minHeight=lastHeight+'px';canvas.style.height=lastHeight+'px';}
  const chart=echarts.init(canvas,theme==='dark'?'dark':undefined,{renderer:'svg',width:lastWidth,height:lastHeight});
  let frame=0;
  const resize=new ResizeObserver(()=>{
    if(frame)return;
    frame=requestAnimationFrame(()=>{
      frame=0;const next=canvas.clientWidth,height=desiredHeight();
      if(next>0&&(next!==lastWidth||height!==lastHeight)&&!chart.isDisposed()){
        lastWidth=next;lastHeight=height;if(previewViewport){canvas.style.minHeight=height+'px';canvas.style.height=height+'px';}
        chart.resize({width:next,height});
      }
    });
  });
  try {chart.setOption(options as EChartsOption,{notMerge:true,lazyUpdate:false});resize.observe(canvas);if(previewViewport)resize.observe(previewViewport);}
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
    const width=Math.max(320,root.clientWidth||720);
    const task=renderBlock(root,host,kind,source,theme,width,previewViewport).catch(error=>{if(root.contains(host))attachError(host,error,source);});
    pending.push(task);
  }
  await Promise.all(pending);
}
export function staticRichExport(root: HTMLElement) {
  root.querySelectorAll('.qy-rich-export,.qy-calculator-input input').forEach(el=>el.remove());
  root.querySelectorAll<HTMLElement>('.qy-rich-block').forEach(el=>{el.style.breakInside='avoid';});
}
