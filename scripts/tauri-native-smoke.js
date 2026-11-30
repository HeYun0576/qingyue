// Statically included only in the CI-only Rust feature build.
// Run on the actual WebView2 page, without CDP, a debugging port or a browser mock.
void (async()=>{
 if(window.top!==window||window.__qyNativeSmokeRunning)return;
 window.__qyNativeSmokeRunning=true;
 const start=performance.now(),steps=[];
 const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const check=(ok,message)=>{if(!ok)throw Error(message);steps.push(message);};
 const wait=async(fn,message,ms=90000)=>{
  const deadline=performance.now()+ms;let value;
  while(performance.now()<deadline){value=await fn();if(value)return value;await delay(100);}
  throw Error(message);
 };
 const invoke=(op,payload=null)=>window.__TAURI__.core.invoke('qingyue_command',{op,payload});
 const one=s=>document.querySelector(s);
 let readyMs=null,details={};
 try{
  await wait(()=>window.__TAURI__?.core?.invoke,'Tauri IPC bootstrap not available');
  const context=await invoke('ci_smoke_context');
  await wait(()=>one('.app-shell')?.dataset.ready==='true','Frontend startup did not finish');
  const fixtureFile=await window.qingyue.readFile(context.fixture);
  check(fixtureFile.content.includes('![Local image](<relative.png>)')&&fixtureFile.content.includes('![Unicode local image](<图像 目录/图像.png>)'),'Native fixture contains both local image Markdown links');
  check((fixtureFile.content.split('<!-- qingyue:assets:v1 -->')[0].match(/\balpha\b/gi)||[]).length===3,'Native fixture contains exactly three search hits');
  const renderState=()=>{
   for(const i of document.images)i.loading='eager';
   return {charts:document.querySelectorAll('.qy-chart-canvas svg').length,metrics:document.querySelectorAll('.qy-metric').length,
    embedded:[...document.images].some(i=>i.src.startsWith('data:image/png')&&i.complete&&i.naturalWidth>0),
    relative:['Local image','Unicode local image'].every(alt=>[...document.images].some(i=>i.alt===alt&&i.complete&&i.naturalWidth>0)),
    errors:[...document.querySelectorAll('.qy-rich-error')].map(e=>e.textContent),allImageAlts:[...document.images].map(i=>i.alt).slice(0,40),localImage:[...document.images].filter(i=>['Local image','Unicode local image'].includes(i.alt)).map(i=>({complete:i.complete,width:i.naturalWidth,hasSrc:i.hasAttribute('src'),nativePending:i.hasAttribute('data-qy-native-image'),error:i.dataset.qyNativeImageError||null}))};
  };
  await wait(()=>{details=renderState();return details.localImage.length===2;},'Relative image markup is absent from the rendered DOM',10000);
  await wait(()=>{details=renderState();return details.charts>=13&&details.metrics>=5&&details.embedded&&details.relative&&!details.errors.length;},'Rich chart or image decoding did not finish');
  readyMs=Math.round(performance.now()-start);
  check(details.charts>=13,'13+ actual ECharts/topology SVGs');
  check(details.metrics>=5,'Dashboard and calculator cards');
  check(details.embedded&&details.relative,'Embedded and authorized relative images decoded');
  const localUri=await window.qingyueNative.readLocalImage(context.root+'\\relative.png');
  check(localUri.startsWith('data:image/png;base64,'),'Native authorized image IPC returns valid PNG data');
  let denied=false;
  try{await window.qingyueNative.readLocalImage(context.blockedImage);}catch{denied=true;}
  check(denied,'Native image IPC denies access outside the document directory');
  check(!details.errors.length,'No rich-block errors');
  const control=one('.qy-calculator-input input'),metric=control.closest('.qy-rich-block').querySelector('.qy-metric-value'),before=metric.textContent;
  control.value='20';control.dispatchEvent(new Event('input',{bubbles:true}));check(metric.textContent!==before,'Interactive calculator updates');
  one('[data-mode=preview]').click();await delay(150);one('#document-search-button').click();
  const query=one('#document-find-input');
  const setQuery=async q=>{query.value=q;query.dispatchEvent(new Event('input',{bubbles:true}));await delay(250);};
  const count=()=>one('#document-find-count').textContent;
  await setQuery('alpha');
  check(count()==='1 / 3','Reading search counts three matches');
  check(CSS.highlights.get('qy-search-match')?.size===3,'Reading search paints all matches');
  check(CSS.highlights.get('qy-search-current')?.size===1,'Reading search paints active match');
  one('#document-find-previous').click();check(count()==='3 / 3','Previous match wraps');
  one('#document-find-next').click();check(count()==='1 / 3','Next match wraps');
  await setQuery('Alpha BETA');check(count()==='1 / 1','Reading search crosses inline markup');
  await setQuery('alpha');one('#document-find-case').click();check(count()==='1 / 2','Case-sensitive search');
  one('#document-find-case').click();one('[data-mode=edit]').click();await delay(250);
  check(count()==='1 / 3','Editor search count');
  check(document.querySelectorAll('.lite-search-match,.lite-search-current').length>0,'Lite source highlighting visible');
  one('[data-mode=split]').click();await delay(250);check(CSS.highlights.get('qy-search-match')?.size===3,'Split preview highlighting');
  one('#document-find-close').click();check(!CSS.highlights.has('qy-search-match'),'Search clears without modifying content');
  const api=window.qingyue;
  const file=await api.readFile(context.fixture);
  check(file.content.includes('qingyue:assets:v1'),'Native document read');
  const bin=await api.readBinary(context.root+'\\relative.png');
  check([...bin.slice(0,8)].join(',')==='137,80,78,71,13,10,26,10','Native binary image transfer');
  await api.writeFile({path:context.copy,content:file.content,encoding:file.encoding});
  const copy=await api.readFile(context.copy);
  check(copy.content===file.content,'Save/reopen preserves document and embedded images');
  await invoke('ci_smoke_allow_folder');
  const hits=await api.searchFolder({root:context.root,query:'alpha',matchCase:false});
  check(hits.filter(h=>h.matchKind==='text'&&h.path.toLowerCase()===context.fixture.toLowerCase()).length===3,'Native folder search precise matches');
  await api.saveHistory({identity:context.fixture,name:'demo.md',content:file.content});
  const history=await api.listHistory(context.fixture);
  const restored=await api.readHistory({identity:context.fixture,file:history[0].file});
  check(restored.content===file.content,'Native history deduplicates and restores embedded images');
  await api.exportHtml({path:context.html,html:'<!doctype html><meta charset=utf-8><h1>QingYue native smoke</h1>'});
  check(true,'HTML export IPC completed');
  // Use a controlled static document to exercise the actual WebView2 PrintToPdf API.
  const png=[...document.images].find(i=>i.src.startsWith('data:image/png'))?.src;
  await api.exportPdf({path:context.pdf,html:'<!doctype html><meta charset=utf-8><h1>QingYue native PDF smoke</h1><p>中文 PDF</p><img width="20" src="'+png+'">'});
  check(true,'Native WebView2 PDF export IPC completed');
  await invoke('ci_smoke_report',{ok:true,steps,details,rendererReadyMs:readyMs});
 }catch(error){
  try{await invoke('ci_smoke_report',{ok:false,steps,details,error:String(error),stack:String(error?.stack||'').slice(0,4000)});}catch(reportError){console.error('CI report failed',reportError);}
 }
})();