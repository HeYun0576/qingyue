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
  if(fixtureFile.content.includes('#qy-studio-scene-v1-')){
    await wait(()=>{const image=one('#preview img[alt="白板快照"]');return image?.complete&&image.naturalWidth>0&&one('#preview')?.textContent.includes('Native scene child');},'Native Lite did not render editable-scene snapshots',20000);
    check(!one('#preview').textContent.includes('#qy-studio-scene-v1-'),'Native Lite hides editable source definitions');
    check(!one('#preview .studio-scene-edit'),'Native Lite does not load Studio edit controls');
  }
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
  check(/^[a-f0-9]{64}$/.test(copy.revision||''),'Native read returns raw byte revision');
  await api.writeFile({path:context.copy,content:copy.content+'\nExternal edit',encoding:copy.encoding});
  let conflict=false;
  try{await api.writeFile({path:context.copy,content:copy.content,encoding:copy.encoding,expectedRevision:copy.revision});}catch(error){conflict=String(error).includes('QY_FILE_CONFLICT');}
  check(conflict,'Native guarded save refuses stale revision');
  const externalCopy=await api.readFile(context.copy);
  check(externalCopy.content===copy.content+'\nExternal edit','Native conflict preserves external bytes');
  await api.writeFile({path:context.copy,content:copy.content,encoding:copy.encoding,expectedRevision:externalCopy.revision});
  check((await api.readFile(context.copy)).content===copy.content,'Native fresh revision save succeeds');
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

  // Actual WebView2 layout regression against the approved application chrome.
  const box=element=>element.getBoundingClientRect();
  const mid=r=>(r.top+r.bottom)/2;
  const visible=element=>element&&!element.hidden&&box(element).width>0&&box(element).height>0;
  const checkChrome=label=>{
    const top=box(one('.topbar')),strip=box(one('.tab-strip')),view=box(one('.viewbar')),menu=box(one('#tab-menu-button')),plus=box(one('#new-tab')),track=box(one('#document-tabs'));
    const actions=[...document.querySelectorAll('.top-actions .icon-button')].map(box);
    check(top.bottom<=strip.top+1&&strip.bottom<=view.top+1,'Independent header, tabs and reading toolbar: '+label);
    check(actions.every(r=>Math.abs(mid(r)-mid(top))<=2&&r.left>=top.left&&r.right<=top.right+1),'Top tool icons share a row: '+label);
    check(actions.every((r,i)=>i===0||r.left>=actions[i-1].right-.5),'Top tool icons do not overlap: '+label);
    check(Math.abs(mid(menu)-mid(strip))<=2&&Math.abs(mid(plus)-mid(strip))<=2,'Plus and overflow menu share tab centerline: '+label);
    check(Math.abs(plus.left-track.right)<=2&&plus.right<=menu.left+1&&Math.abs(menu.right-strip.right)<=2,'Plus follows tabs; overflow anchored right: '+label);
    check([...document.querySelectorAll('.document-tab')].every(e=>Math.abs(mid(box(e))-mid(strip))<=2),'All tabs use same centerline: '+label);
    check(box(one('.viewbar-left')).right<=box(one('.viewbar-right')).left+1,'Reading toolbar groups do not overlap: '+label);
  };
  const wide=await invoke('ci_smoke_window',{width:1360,height:860});
  await wait(()=>Math.abs(window.innerWidth-1360)<40,'Wide window resize not applied',10000);
  await delay(180);check(wide.title==='轻阅 Lite','Native window title has no runtime suffix');
  checkChrome('wide / single tab');
  one('#new-tab').click();await delay(100);
  check(document.querySelectorAll('.document-tab').length===2,'New tab action opens a second document');
  checkChrome('wide / two tabs');
  for(let i=0;i<10;i++)one('#new-tab').click();
  await delay(150);check(document.querySelectorAll('.document-tab').length===12,'Multiple tabs created');
  await invoke('ci_smoke_window',{width:920,height:650});
  await wait(()=>Math.abs(window.innerWidth-920)<40,'Narrow window resize not applied',10000);
  await delay(180);checkChrome('narrow / overflowing tabs');
  check(one('#document-tabs').scrollWidth>one('#document-tabs').clientWidth,'Overflowing tabs scroll horizontally');
  one('#tab-menu-button').click();await delay(70);
  check(visible(one('#tab-menu'))&&box(one('#tab-menu')).top>=box(one('.tab-strip')).bottom-1,'Tab menu opens below its own row');
  check(document.querySelectorAll('#tab-menu-list [data-open-tab-id]').length===12,'Tab manager lists all documents including overflowed tabs');
  one('#tab-menu-list [data-open-tab-id]').click();await delay(100);
  one('#tab-menu-button').click();one('#tab-menu [data-tab-action="close-right"]').click();
  await wait(()=>document.querySelectorAll('.document-tab').length===1,'Close-right did not preserve first document',10000);
  checkChrome('narrow / single tab');
  one('#settings-button').click();
  await wait(()=>one('#app-version').textContent.includes('0.3.0-alpha.3'),'Settings version did not initialize',10000);
  const header=one('.settings-heading'),scroll=one('#settings-scroll'),update=one('#settings-update-toggle'),close=one('#settings-close');
  check(!one('#app-version').textContent.includes('Tauri')&&!one('.settings-card').innerText.includes('Tauri'),'Settings uses public Lite name only');
  check(document.querySelectorAll('.settings-scroll > .settings-section').length===4,'Settings contains four clearly separated sections');
  check(one('#settings-update-popover').hidden&&!update.textContent.trim(),'Update is an icon-only entry, hidden detail by default');
  check(Math.abs(mid(box(update))-mid(box(close)))<=1.5&&box(update).right<box(close).left,'Update and close icons aligned');
  const external=window.qingyue.openExternal;let openedUrl='';
  try{window.qingyue.openExternal=async url=>{openedUrl=url;};update.click();await delay(80);
    check(openedUrl==='https://github.com/HeYun0576/qingyue/releases','Update icon opens exact public Releases URL');
  }finally{window.qingyue.openExternal=external;}
  check(one('#settings-update-popover').hidden,'Native update does not open redundant popover');
  check(scroll.scrollHeight<=scroll.clientHeight+2&&scroll.scrollWidth<=scroll.clientWidth+2,'Settings fits on one page without scrollbars at 920x650');
  check(box(one('#shortcut-settings-button')).bottom<=box(scroll).bottom+1,'Every settings action is visible');
  one('#shortcut-settings-button').click();await delay(100);
  const shortcuts=one('.shortcut-card'),grid=one('.shortcut-manager');
  check(visible(shortcuts)&&shortcuts.scrollHeight<=shortcuts.clientHeight+2&&grid.scrollHeight<=grid.clientHeight+2,'All shortcuts fit on one page without scrolling');
  check(document.querySelectorAll('.shortcut-capture').length===19,'All 19 Lite shortcuts remain available');
  check(box(one('#shortcut-save')).bottom<=box(shortcuts).bottom,'Shortcut save remains visible');
  one('#utility-close').click();one('#settings-button').click();
  await wait(()=>!one('#settings-modal').hidden,'Settings reopened',3000);
  const theme=one('#theme-select'),prior=theme.value;theme.value='dark';theme.dispatchEvent(new Event('change',{bubbles:true}));
  check(one('.app-shell').dataset.theme==='dark','Settings supports dark theme');
  theme.value=prior;theme.dispatchEvent(new Event('change',{bubbles:true}));
  close.click();check(one('#settings-modal').hidden,'Settings closes correctly');
  await invoke('ci_smoke_report',{ok:true,steps,details,rendererReadyMs:readyMs});
 }catch(error){
  try{await invoke('ci_smoke_report',{ok:false,steps,details,error:String(error),stack:String(error?.stack||'').slice(0,4000)});}catch(reportError){console.error('CI report failed',reportError);}
 }
})();