import {normalizeExportPageBreaks,exportPageBreakCss} from '../renderer/export-page-breaks';
import {normalizePublication,publicationStyle,publicationGeometry,headingNumbers,PUBLICATION_PRESETS,PUBLICATION_COLORS,escapePublicationText,type PublicationSettings,type PublicationStyle} from '../../electron/studio-publication.mjs';
import {rasterizeVisual} from '../renderer/export-images';
import {prepareImage} from '../assets/images';
import {renderRichBlocks,disposeRichBlocks,staticRichExport} from '../renderer/rich-renderer';
import DOMPurify from 'dompurify';
import './studio.css';
import type {PublicationIssue} from './publication-check.mjs';

type Snapshot={root:HTMLElement;warnings:string[]};
type Delivery='pdf'|'html'|'docx';
const MAX_IMAGE_TEXT=24*1024*1024;
const node=(tag:string,text?:string,className?:string)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el;};
const notice=(message:string)=>node('span',message,'studio-publication-notice');

// Offline publication rendering is deliberately isolated from the live reading view.
// Before attaching the source DOM, remove remote image/media URLs. Only authorized
// local media and embedded image bytes can be read. Never fetch HTTP(S) resources.
export async function preparePublicationSnapshot(fragment:DocumentFragment,renderMermaid:(root:HTMLElement)=>Promise<void>,alive:()=>boolean):Promise<Snapshot>{
  const root=document.createElement('article');root.className='markdown-body studio-publication-stage';
  root.append(fragment);
  const warnings:string[]=[];
  const warn=(message:string)=>{if(warnings.length<100)warnings.push(message.slice(0,300));};
  root.querySelectorAll('audio,video,iframe,object,embed').forEach(el=>{el.replaceWith(notice('[音视频或外部对象不包含在静态出版物中]'));warn('静态出版物不包含音视频或外部对象');});
  root.querySelectorAll('source,link,script,style').forEach(el=>el.remove());
  for(const img of root.querySelectorAll<HTMLImageElement>('img')){
    const src=img.getAttribute('src')||'';
    img.removeAttribute('srcset');
    // Keep allowed URLs inert until the explicit bounded conversion below.
    img.removeAttribute('src');
    if(/^qingyue-file:/i.test(src)||/^data:image\/(?:png|jpeg|webp|gif|bmp|svg\+xml)[;,]/i.test(src))img.dataset.studioAsset=src;
    else{img.replaceWith(notice('[未内嵌图片：'+(img.alt||'外部资源')+']'));warn('未内嵌外部或不可读取图片：'+(img.alt||'图片'));}
  }
  for(const a of root.querySelectorAll<HTMLAnchorElement>('a')){
    const href=a.getAttribute('href')||'';
    if(a.hasAttribute('data-local-path')||!/^(?:#|https?:\/\/|mailto:)/i.test(href))a.removeAttribute('href');
    a.removeAttribute('data-local-path');
    if(/^(?:https?:|mailto:)/i.test(href)){a.target='_blank';a.rel='noopener noreferrer';}
  }
  // Avoid Mermaid image/icon/link directives during the disconnected export pipeline.
  for(const code of root.querySelectorAll<HTMLElement>('pre code.language-mermaid')){
    if(/https?:\/\/|file:|image:\/\/|(?:\b(?:img|image|icon|href|link)\s*:)|\bclick\b|!\[/i.test(code.textContent||'')){
      code.classList.remove('language-mermaid');warn('含外部资源或链接指令的 Mermaid 保留为源码');
    }
  }
  let imageSize=0;
  try{
    if(!alive())throw Error('文档或出版窗口已变化');
    document.body.append(root);
    for(const img of root.querySelectorAll<HTMLImageElement>('img[data-studio-asset]')){
      const src=img.dataset.studioAsset||'';delete img.dataset.studioAsset;
      // Fetch through the existing authorized local protocol, not an HTTP endpoint.
      try{
        if(!alive())throw Error('文档或出版窗口已变化');
        if(src.length>MAX_IMAGE_TEXT)throw Error('图片过大');
        const probe=document.createElement('img');probe.setAttribute('src',src);
        const png=await rasterizeVisual(probe,false);
        imageSize+=png.length;
        if(imageSize>MAX_IMAGE_TEXT)throw Error('出版图片资源总量超过 24 MiB');
        img.src='data:image/png;base64,'+png;img.loading='eager';
      }catch(error){img.replaceWith(notice('[图片未能内嵌：'+(img.alt||'图片')+']'));warn('图片未能内嵌：'+(img.alt||'图片')+' · '+String(error));}
    }
    if(!alive())throw Error('文档或出版窗口已变化');
    await Promise.all([renderRichBlocks(root,'light'),renderMermaid(root)]);
    if(!alive())throw Error('文档或出版窗口已变化');
    root.querySelectorAll<HTMLElement>('.qy-rich-error,.mermaid-error').forEach(e=>warn(e.textContent||'图表渲染失败'));
    const clone=root.cloneNode(true) as HTMLElement;
    clone.removeAttribute('class');
    normalizeExportPageBreaks(clone);
    clone.querySelectorAll('.header-anchor,.copy-code,.audio-error').forEach(e=>e.remove());
    staticRichExport(clone);
    clone.querySelectorAll('.qy-calculator-input input,button,select,textarea').forEach(e=>e.remove());
    if(clone.querySelector('.qy-calculator-input'))warn('交互计算器已按默认参数冻结为静态结果');
    // Make formulas browser-native MathML instead of requiring external KaTeX fonts.
    clone.querySelectorAll('.katex').forEach(k=>{
      const math=k.querySelector('math');
      if(math){const copy=math.cloneNode(true) as Element;if(k.closest('.katex-display'))copy.setAttribute('display','block');k.replaceWith(copy);}
    });
    // Inline SVG produced by the shared renderers is retained for vector PDF/HTML.
    // CSP in the generated document independently forbids all remote loads.
    const clean=DOMPurify.sanitize(clone.innerHTML,{
      RETURN_DOM_FRAGMENT:true,USE_PROFILES:{html:true,svg:true,svgFilters:true,mathMl:true},
      ADD_TAGS:['foreignObject'],HTML_INTEGRATION_POINTS:{foreignobject:true},
      FORBID_TAGS:['script','iframe','object','embed','audio','video','source','link','form'],
      FORBID_ATTR:['srcset','data-local-path','data-qy-native-image','data-studio-asset','contenteditable'],
    });
    clone.replaceChildren(clean);
    for(const el of clone.querySelectorAll('*')){
      for(const attr of [...el.attributes]){
        if(/^on/i.test(attr.name)||attr.name==='data-source'||attr.name==='data-qy-line')el.removeAttribute(attr.name);
        else if((attr.name==='src'||attr.name==='href'||attr.name==='xlink:href')&&!(el.tagName.toLowerCase()==='img'&&/^data:image\//i.test(attr.value))&&!attr.value.startsWith('#')&&!(el.tagName.toLowerCase()==='a'&&/^(https?:\/\/|mailto:)/i.test(attr.value)))el.removeAttribute(attr.name);
        else if(/url\s*\(/i.test(attr.value)&&!/^url\(\s*#[\w.-]+\s*\)$/i.test(attr.value)&&attr.name!=='style')el.removeAttribute(attr.name);
      }
      const style=el.getAttribute('style');if(style&&/(?:@import|url\s*\(\s*['"]?(?!#))/i.test(style))el.removeAttribute('style');
    }
    clone.querySelectorAll('style').forEach(el=>{if(/@import|url\s*\(\s*['"]?(?!#)/i.test(el.textContent||''))el.remove();});
    return {root:clone,warnings};
  }finally{disposeRichBlocks(root);root.remove();}
}
function numberContent(root:HTMLElement,p:PublicationSettings){
  const headings=[...root.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6')].filter(h=>!h.closest('.qy-rich-block,.mermaid-diagram,svg,math,table'));
  const nums=headingNumbers(headings.map(h=>Number(h.tagName.slice(1))));
  const anchors=new Set([...root.querySelectorAll('[id]')].map(el=>el.id));
  const entries=headings.map((h,i)=>{
    let id=h.id;if(!id){id='qy-publication-heading-'+(i+1);while(anchors.has(id))id+='-';anchors.add(id);h.id=id;}
    if(p.headingNumbers)h.prepend(document.createTextNode(nums[i]+'  '));
    return {id,level:Number(h.tagName.slice(1)),text:h.textContent?.trim()||''};
  });
  if(p.captions){
    let figure=0,table=0;
    for(const item of [...root.querySelectorAll<HTMLElement>('.qy-rich-block,.mermaid-diagram,table,p')]){
      if(item.parentElement?.closest('.qy-rich-block,.mermaid-diagram,table'))continue;
      const isTable=item.tagName==='TABLE',isImageParagraph=item.tagName==='P'&&!item.textContent?.trim()&&item.querySelectorAll('img').length===1;
      const visual=!isTable&&(isImageParagraph||item.matches('.qy-rich-block,.mermaid-diagram')&&!!item.querySelector('svg,img'));
      if(!isTable&&!visual)continue;
      const label=isImageParagraph?item.querySelector('img')?.alt?.trim():'';
      const caption=node('p',isTable?'表 '+(++table):'图 '+(++figure)+(label?'　'+label:''),'studio-publication-caption');
      if(isTable)item.before(caption);else item.after(caption);
    }
  }
  return entries;
}
export function buildPublication(snapshot:Snapshot,settings:PublicationSettings){
  const p=normalizePublication(settings),g=publicationGeometry(p),accent=PUBLICATION_COLORS[p.accent],esc=escapePublicationText;
  const body=snapshot.root.cloneNode(true) as HTMLElement;body.className='studio-publication-body';
  const headings=numberContent(body,p);
  const outer=node('main',undefined,'studio-publication-page');
  if(p.cover){
    const cover=node('section',undefined,'studio-publication-cover');
    if(p.logoPng){const logo=document.createElement('img');logo.src='data:image/png;base64,'+p.logoPng;logo.alt='封面标识';logo.className='studio-publication-logo';cover.append(logo);}
    if(p.organization)cover.append(node('p',p.organization,'studio-publication-organization'));
    cover.append(node('div',undefined,'studio-publication-rule'),node('h1',p.title,'studio-publication-title'));
    if(p.subtitle)cover.append(node('p',p.subtitle,'studio-publication-subtitle'));
    if(p.author)cover.append(node('p',p.author,'studio-publication-meta'));
    if(p.date)cover.append(node('p',p.date,'studio-publication-meta'));
    outer.append(cover);
  }else outer.append(node('header',p.title,'studio-publication-compact-title'));
  if(p.toc&&headings.length){
    const toc=node('nav',undefined,'studio-publication-toc');toc.append(node('h2','目录'));
    for(const h of headings){
      const entry=document.createElement('a');entry.href='#'+h.id;entry.textContent=h.text;entry.className='studio-toc-level-'+h.level;toc.append(entry);
    }
    outer.append(toc);
  }
  outer.append(body);
  if(p.watermark)outer.append(node('div',p.watermark,'studio-publication-watermark'));
  const css=':root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#edf0f4;color:#252a34;font-family:"Microsoft YaHei","Segoe UI",Arial,sans-serif;font-size:'+p.fontPt+'pt;line-height:'+p.lineHeight+'}.studio-publication-page{width:'+g.widthMm+'mm;max-width:100%;padding:'+p.marginMm+'mm;margin:0 auto;background:#fff;overflow-wrap:anywhere}h1,h2,h3,h4,h5,h6{color:'+accent+';line-height:1.3;break-after:avoid;page-break-after:avoid}h1{font-size:1.9em}h2{font-size:1.48em;border-bottom:1px solid #d7dce5;padding-bottom:.3em}h3{font-size:1.22em}p{margin:.7em 0;orphans:2;widows:2}.studio-publication-cover{min-height:'+Math.max(100,g.contentHeightMm-10)+'mm;display:flex;flex-direction:column;justify-content:center;break-after:page;page-break-after:always}.studio-publication-logo{width:auto;max-width:160px;max-height:80px;object-fit:contain;margin:0 0 1.2em!important}.studio-publication-watermark{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-28deg);font-size:44pt;font-weight:700;color:#64748b;opacity:.10;z-index:10;pointer-events:none;white-space:nowrap;max-width:90vw;overflow:hidden}.studio-publication-rule{width:52px;height:5px;background:'+accent+';margin:16px 0}.studio-publication-title{font-size:2.8em;margin:.3em 0;color:'+accent+'}.studio-publication-subtitle{font-size:1.35em;color:#475569;margin:0 0 2em}.studio-publication-organization,.studio-publication-meta{color:#64748b}.studio-publication-compact-title{font-size:1.7em;color:'+accent+';font-weight:700;border-bottom:2px solid '+accent+';padding-bottom:.6em;margin-bottom:1em}.studio-publication-toc{margin:0 0 2em;break-after:page;page-break-after:always}.studio-publication-toc a{display:block;color:#334155;text-decoration:none;padding:3px 0}.studio-toc-level-2{margin-left:1em}.studio-toc-level-3{margin-left:2em}.studio-toc-level-4,.studio-toc-level-5,.studio-toc-level-6{margin-left:3em}table{border-collapse:collapse;width:100%;table-layout:fixed;margin:1em 0}thead{display:table-header-group}tr{break-inside:avoid}th,td{border:1px solid #d6dde7;padding:.45em .6em;vertical-align:top;overflow-wrap:anywhere}th{background:#edf1f6;text-align:left}blockquote{margin:1em 0;border-left:3px solid '+accent+';padding:.4em 1em;background:#f4f6fa}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f4f6fa;border:1px solid #e1e6ed;padding:12px;border-radius:5px}code{font-family:Consolas,monospace}img,svg{max-width:100%;height:auto;display:block;margin:auto}.qy-chart-canvas{width:100%;height:auto;overflow:visible}.qy-rich-block,.mermaid-diagram{padding:12px;border:1px solid #dfe5ec;border-radius:8px;margin:1em 0;break-inside:avoid}.qy-metric-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:8px}.qy-metric{border:1px solid #e1e6ed;padding:9px;border-radius:5px}.qy-metric-label{display:block;color:#64748b;font-size:.85em}.qy-metric-value{display:block;font-size:1.35em}.qy-calculator-input{display:flex;justify-content:space-between;gap:12px}.studio-publication-caption{text-align:center;color:#475569;font-size:.9em;break-after:avoid}.studio-publication-notice,.qy-rich-error,.mermaid-error{color:#9a3412}a{color:'+accent+'}math{max-width:100%;overflow-wrap:anywhere}@page{size:'+p.paper+' '+p.orientation+';margin:'+p.marginMm+'mm}@media print{body{background:#fff}.studio-publication-page{width:auto;max-width:none;padding:0;margin:0}a{text-decoration:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}';
  const html='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; img-src data:; style-src &#39;unsafe-inline&#39;; font-src data:; base-uri &#39;none&#39;; form-action &#39;none&#39;"><title>'+esc(p.title)+'</title><style>'+css+exportPageBreakCss+'</style></head><body>'+outer.outerHTML+'</body></html>';
  if(new TextEncoder().encode(html).length>48*1024*1024)throw Error('出版 HTML 超过 48 MiB，请拆分文档');
  return {html,body,headings,settings:p};
}

type SavedStyle={name:string;style:PublicationStyle};
const STORE='qingyue-studio-publication-styles-v1';
function loadStyles():SavedStyle[]{
  try{const value:unknown=JSON.parse(localStorage.getItem(STORE)||'[]');if(!Array.isArray(value))return [];return value.slice(0,12).flatMap(v=>{try{if(typeof v?.name!=='string'||!v.name.trim()||v.name.length>50)return [];return [{name:v.name,style:publicationStyle(v.style)}];}catch{return [];}});}catch{return [];}
}
export function mountStudioPublisher(host:HTMLElement,options:{title:string;registerExit?:(guard:()=>('clean'|'dirty'|'busy'))=>void;preflight:()=>PublicationIssue[]|Promise<PublicationIssue[]>;locate:(line:number)=>void;prepare:()=>Promise<Snapshot>;deliver:(format:Delivery,output:ReturnType<typeof buildPublication>)=>Promise<boolean>}):()=>void{
  let disposed=false,revision=0,busy=false,loaded:Snapshot|null=null,pending:Promise<Snapshot>|null=null;
  let changed=false,initialized=false;options.registerExit?.(()=>busy?'busy':changed?'dirty':'clean');
  let output:ReturnType<typeof buildPublication>|null=null,styles=loadStyles(),logoPng='',logoRevision=0,issues:PublicationIssue[]=[];
  host.innerHTML='<div class="studio-publisher"><p class="studio-hint">使用原文档生成独立出版物，不改动 Markdown。HTML/PDF 为静态单文件；Word 保留可编辑正文及静态图表，复杂排版可能降级。</p><div class="studio-publish-grid"><section class="studio-controls"><h3><i class="codicon codicon-settings"></i> 出版设置</h3><div class="studio-field"><label for="studio-pub-preset">版式模板</label><select id="studio-pub-preset"></select></div><div class="studio-arrange-actions"><button class="button ghost" id="studio-pub-save-style">保存当前版式</button><button class="button ghost" id="studio-pub-delete-style" disabled>删除自定义版式</button></div><div class="studio-field"><label for="studio-pub-title">报告标题</label><input id="studio-pub-title" maxlength="160"></div><div class="studio-field"><label for="studio-pub-subtitle">副标题</label><input id="studio-pub-subtitle" maxlength="240"></div><div class="studio-input-grid"><label>作者<input id="studio-pub-author" maxlength="160"></label><label>单位<input id="studio-pub-organization" maxlength="160"></label><label>日期<input id="studio-pub-date" maxlength="160" placeholder="可留空"></label><label>主题色<select id="studio-pub-accent"><option value="blue">商务蓝</option><option value="ink">墨灰</option><option value="teal">青绿</option></select></label><label>纸型<select id="studio-pub-paper"><option>A4</option><option>Letter</option></select></label><label>方向<select id="studio-pub-orientation"><option value="portrait">纵向</option><option value="landscape">横向</option></select></label><label>页边距（毫米）<select id="studio-pub-marginMm"><option>15</option><option>20</option><option>25</option><option>30</option></select></label><label>正文字号（pt）<select id="studio-pub-fontPt"><option>10</option><option>11</option><option>12</option><option>13</option><option>14</option></select></label><label>行距<select id="studio-pub-lineHeight"><option>1.4</option><option>1.55</option><option>1.65</option><option>1.8</option><option>2</option></select></label></div><div class="studio-checks">'+[['cover','独立封面'],['toc','自动目录'],['headingNumbers','章节编号'],['captions','图表编号'],['pageNumbers','PDF / Word 页码']].map(([key,label])=>'<label><input type="checkbox" id="studio-pub-'+key+'">'+label+'</label>').join('')+'</div><div class="studio-field"><label for="studio-pub-header">页眉</label><input id="studio-pub-header" maxlength="160"></div><div class="studio-field"><label for="studio-pub-footer">页脚</label><input id="studio-pub-footer" maxlength="160"></div><div class="studio-field"><label for="studio-pub-watermark">PDF / HTML 水印</label><input id="studio-pub-watermark" maxlength="60" placeholder="可选，例如内部资料"></div><div class="studio-arrange-actions"><button class="button ghost" id="studio-pub-logo">选择封面 Logo</button><button class="button ghost" id="studio-pub-clear-logo" disabled>移除 Logo</button><span id="studio-pub-logo-status" class="studio-hint">未选择</span></div><p class="studio-hint">Logo 用于独立封面；Word 不输出水印。</p></section><section class="studio-controls studio-publish-preview"><div class="studio-panel-heading"><h3><i class="codicon codicon-book"></i> 版式预览</h3><div class="studio-fit-actions"><button class="button ghost" id="studio-pub-fit-page" disabled aria-pressed="true">适页</button><button class="button ghost" id="studio-pub-fit-width" disabled aria-pressed="false">适宽</button><span id="studio-pub-zoom">—</span></div></div><p class="studio-hint">连续版式预览；实际分页、页眉页脚以 PDF / Word 为准。</p><div class="studio-preview-placeholder" id="studio-pub-empty"><i class="codicon codicon-book" aria-hidden="true"></i><strong>预览你的出版物</strong><p>选择版式与封面信息，点击下方「生成版式预览」。</p></div><div id="studio-pub-viewport" class="studio-pub-viewport" hidden><div id="studio-pub-page-stage" class="studio-pub-page-stage"><iframe id="studio-pub-frame" sandbox="" title="静态出版物版式预览" hidden></iframe></div></div><div id="studio-pub-check" class="studio-pub-check" aria-live="polite"></div><label id="studio-pub-override-label" hidden><input id="studio-pub-override" type="checkbox"> 已确认结构或组件错误，仍导出带有可见错误提示的版本</label><div id="studio-pub-warnings" class="studio-pub-warnings"></div></section></div><p id="studio-pub-status" class="studio-status" role="status"></p><div class="modal-actions"><button class="button ghost" id="studio-pub-preview">生成版式预览</button><button class="button primary" data-pub-format="pdf" disabled>导出 PDF</button><button class="button ghost" data-pub-format="docx" disabled>导出 Word</button><button class="button ghost" data-pub-format="html" disabled>导出 HTML</button></div></div>';
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>host.querySelector<T>('#studio-pub-'+id)!;
  const field=(id:string)=>el<HTMLInputElement|HTMLSelectElement>(id);
  const value=(id:string)=>field(id).value;
  const set=(id:string,v:unknown)=>{field(id).value=String(v);};
  const buttons=[...host.querySelectorAll<HTMLButtonElement>('[data-pub-format]')];
  let fitMode:'page'|'width'='page';
  const frame=el<HTMLIFrameElement>('frame'),viewport=el('viewport'),stage=el('page-stage');
  function fitPreview(){
    if(!output||viewport.hidden)return;
    const g=publicationGeometry(output.settings),w=g.widthMm*96/25.4,h=g.heightMm*96/25.4;
    const availableW=Math.max(120,viewport.clientWidth-22),availableH=Math.max(120,viewport.clientHeight-22);
    const scale=Math.min(1,availableW/w,fitMode==='page'?availableH/h:1);
    frame.style.width=w+'px';frame.style.height=h+'px';frame.style.transform='scale('+scale+')';
    stage.style.width=Math.ceil(w*scale)+'px';stage.style.height=Math.ceil(h*scale)+'px';
    el('zoom').textContent=Math.round(scale*100)+'%';
  }
  const previewResize=new ResizeObserver(fitPreview);previewResize.observe(viewport);
  for(const mode of ['page','width'] as const)el('fit-'+mode).addEventListener('click',()=>{
    fitMode=mode;el('fit-page').setAttribute('aria-pressed',String(mode==='page'));el('fit-width').setAttribute('aria-pressed',String(mode==='width'));fitPreview();
  });
  const report=(s:string,error=false)=>{el('status').textContent=s;el('status').classList.toggle('error',error);};
  const controls=()=>{buttons.forEach(b=>b.disabled=busy||!output||(issues.some(i=>i.severity==='error')&&!el<HTMLInputElement>('override').checked));el<HTMLButtonElement>('preview').disabled=busy;for(const id of ['fit-page','fit-width'])el<HTMLButtonElement>(id).disabled=!output||busy;};
  el('override').addEventListener('change',controls);
  const invalidate=()=>{if(initialized)changed=true;revision++;output=null;el<HTMLInputElement>('override').checked=false;viewport.hidden=true;frame.hidden=true;el('empty').hidden=false;el('zoom').textContent='—';controls();report('设置已变化，请重新生成预览。');};
  const textKeys=['title','subtitle','author','organization','date','header','footer','watermark'] as const;
  const numericKeys=['marginMm','fontPt','lineHeight'] as const;
  const boolKeys=['cover','toc','headingNumbers','captions','pageNumbers'] as const;
  const enumKeys=['paper','orientation','accent'] as const;
  function read(){
    const raw:Record<string,unknown>={};
    for(const key of textKeys)raw[key]=value(key);
    for(const key of numericKeys)raw[key]=Number(value(key));
    for(const key of boolKeys)raw[key]=el<HTMLInputElement>(key).checked;
    for(const key of enumKeys)raw[key]=value(key);
    raw.logoPng=logoPng;return normalizePublication(raw);
  }
  function applyStyle(style:PublicationStyle){for(const key of [...numericKeys,...enumKeys])set(key,style[key]);for(const key of boolKeys)el<HTMLInputElement>(key).checked=style[key];invalidate();}
  const preset=el<HTMLSelectElement>('preset');
  function refreshStyles(selected='report'){
    preset.replaceChildren(...Object.entries(PUBLICATION_PRESETS).map(([id,style])=>new Option(style.name,id)),...styles.map((s,i)=>new Option('自定义 · '+s.name,'user:'+i)));
    preset.value=selected;el<HTMLButtonElement>('delete-style').disabled=!preset.value.startsWith('user:');
  }
  preset.addEventListener('change',()=>{const selected=preset.value;const style=selected.startsWith('user:')?styles[Number(selected.slice(5))]?.style:PUBLICATION_PRESETS[selected];if(style)applyStyle(style);el<HTMLButtonElement>('delete-style').disabled=!selected.startsWith('user:');});
  for(const key of [...textKeys,...numericKeys,...boolKeys,...enumKeys])field(key).addEventListener('input',invalidate);
  el('save-style').addEventListener('click',()=>{try{if(styles.length>=12)throw Error('最多保存 12 套自定义版式');const name=window.prompt('版式名称（最多 50 字符）','我的报告版式')?.trim();if(!name)return;if(name.length>50||styles.some(s=>s.name===name))throw Error('名称过长或重复');const next=[...styles,{name,style:publicationStyle(read())}];localStorage.setItem(STORE,JSON.stringify(next));styles=next;refreshStyles('user:'+(styles.length-1));report('版式已保存在 Studio 本机；不保存报告标题、作者、单位、Logo、水印和页眉页脚内容。');}catch(error){report(String(error),true);}});
  el('delete-style').addEventListener('click',()=>{if(!preset.value.startsWith('user:'))return;try{const index=Number(preset.value.slice(5));const next=styles.filter((_,i)=>i!==index);localStorage.setItem(STORE,JSON.stringify(next));styles=next;refreshStyles();applyStyle(PUBLICATION_PRESETS.report);report('已删除自定义版式');}catch(error){report(String(error),true);}});
  el('logo').addEventListener('click',async()=>{
    const started=++logoRevision,button=el<HTMLButtonElement>('logo');button.disabled=true;
    try{
      const path=await window.qingyue.openDialog();if(!path||disposed||started!==logoRevision)return;
      const stat=await window.qingyue.statFile(path);if(!stat.isFile||stat.size>6*1024*1024)throw Error('请选择 6 MiB 以内的本地图片');
      const resource=await prepareImage(await window.qingyue.readBinary(path),stat.name,'balanced');
      const image=document.createElement('img');image.src=resource.uri;
      const png=await rasterizeVisual(image,false);
      if(png.length>2*1024*1024)throw Error('Logo 编码超过 2 MiB，请使用更小的图片');
      if(disposed||started!==logoRevision)return;
      logoPng=png;el('logo-status').textContent='已选择 '+stat.name;el<HTMLButtonElement>('clear-logo').disabled=false;invalidate();
    }catch(error){if(!disposed&&started===logoRevision)report(String(error),true);}
    finally{if(!disposed)button.disabled=false;}
  });
  el('clear-logo').addEventListener('click',()=>{logoRevision++;logoPng='';el('logo-status').textContent='未选择';el<HTMLButtonElement>('clear-logo').disabled=true;invalidate();});
  el('preview').addEventListener('click',async()=>{
    if(busy)return;const started=++revision;busy=true;output=null;controls();report('正在准备本地资源和排版…');
    try{
      const settings=read();
      const checked=await options.preflight();
      if(disposed||revision!==started)return;
      issues=checked;el<HTMLInputElement>('override').checked=false;
      const check=el('check');check.replaceChildren();const errors=issues.filter(i=>i.severity==='error').length;
      check.append(node('strong',issues.length?'出版前检查：'+errors+' 项错误 · '+(issues.length-errors)+' 项提醒':'出版前检查：未发现结构或资源配置问题'));
      for(const issue of issues){const row=node('div',undefined,'studio-pub-check-row '+issue.severity);row.append(node('span',(issue.severity==='error'?'错误':'提醒')+' · 第 '+issue.line+' 行：'+issue.message));const jump=document.createElement('button');jump.type='button';jump.className='button ghost';jump.textContent='定位';jump.addEventListener('click',()=>options.locate(issue.line));row.append(jump);check.append(row);}
      el('override-label').hidden=!errors;
      if(!loaded){pending||=options.prepare().catch(error=>{pending=null;throw error;});loaded=await pending;}
      if(disposed||revision!==started)return;
      output=buildPublication(loaded,settings);
      el('empty').hidden=true;viewport.hidden=false;frame.hidden=false;frame.srcdoc=output.html;fitPreview();requestAnimationFrame(fitPreview);
      const warnings=el('warnings');warnings.replaceChildren();
      if(loaded.warnings.length){warnings.append(node('strong','出版提示（'+loaded.warnings.length+'）'));const ul=node('ul');loaded.warnings.forEach(w=>ul.append(node('li',w)));warnings.append(ul);}
      report(issues.some(i=>i.severity==='error')?'存在出版前检查错误，建议定位修复；也可明确确认后导出。':'已生成预览，可选择交付格式。');
    }catch(error){if(!disposed&&revision===started)report(String(error),true);}
    finally{busy=false;if(!disposed)controls();}
  });
  buttons.forEach(b=>b.addEventListener('click',async()=>{
    if(!output||busy||issues.some(i=>i.severity==='error')&&!el<HTMLInputElement>('override').checked)return;const snapshot=output;busy=true;controls();report('正在生成 '+b.dataset.pubFormat?.toUpperCase()+'…');
    try{const saved=await options.deliver(b.dataset.pubFormat as Delivery,snapshot);if(!disposed){if(saved)changed=false;report(saved?'出版物已保存。':'已取消导出。');}}
    catch(error){if(!disposed)report(String(error),true);}
    finally{busy=false;if(!disposed)controls();}
  }));
  refreshStyles();set('title',options.title.slice(0,160)||'未命名报告');applyStyle(PUBLICATION_PRESETS.report);report('设置报告信息并生成预览。');initialized=true;changed=false;
  return ()=>{disposed=true;revision++;loaded=null;output=null;previewResize.disconnect();frame.srcdoc='';};
}
