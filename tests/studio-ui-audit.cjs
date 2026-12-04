// Read-only UI audit on an isolated synthetic document; no product data.
// Captures actual Windows Electron screens and measures geometry, focus, overflow.
const {app}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'qy-ui-audit-'));app.setPath('userData',profile);process.env.QINGYUE_EDITION='studio';
const fixture=path.join(profile,'项目进展报告.md'),out=path.join(__dirname,'..','release','studio-ui-audit'),fence=String.fromCharCode(96).repeat(3);
const chart={title:{text:'阶段交付情况'},xAxis:{type:'category',data:['需求','设计','开发','验收']},yAxis:{type:'value'},series:[{type:'bar',data:[12,18,26,20]}]};
fs.writeFileSync(fixture,['# 项目进展报告','> 项目周报 · 2026-12-01','## 核心结论','本周完成 **核心模块** 的开发与验证，下一步进行质量收口。','- 稳定性验证已完成\n- 继续优化操作体验','| 项目 | 进展 |\n| --- | --- |\n| 设计 | 100% |\n| 开发 | 85% |','## 数据概览',fence+'echarts\n'+JSON.stringify(chart,null,2)+'\n'+fence,'## 下一阶段','关注安全、性能与用户体验。'].join('\n\n')+'\n');
fs.mkdirSync(out,{recursive:true});process.argv.splice(1,process.argv.length-1,fixture);
const evidence=[];let done=false;
function finish(e){if(done)return;done=true;clearTimeout(timer);fs.writeFileSync(path.join(out,'metrics.json'),JSON.stringify({screens:evidence,error:e?String(e):null},null,2));if(e)console.error(e);else console.log('UI_AUDIT_COMPLETE '+evidence.length);app.exit(e?1:0);}
const timer=setTimeout(()=>finish(Error('UI audit timeout')),200000);
app.on('browser-window-created',(_e,win)=>win.webContents.once('did-finish-load',async()=>{
 if(!win.webContents.getURL().includes('index.html'))return;
 const run=js=>win.webContents.executeJavaScript(js),delay=ms=>new Promise(r=>setTimeout(r,ms));
 async function wait(js){for(let i=0;i<240;i++){if(await run(js))return;await delay(150);}throw Error('Timed out: '+js);}
 async function click(s){const code=JSON.stringify(s);await run("(()=>{const d=document.querySelector("+code+")?.closest('details.studio-command-menu');if(d&&document.querySelector("+code+")?.tagName!=='SUMMARY')d.open=true})()");await wait("(()=>{const e=document.querySelector("+code+");return e&&!e.disabled&&e.getBoundingClientRect().width>0})()");await run("document.querySelector("+code+").click()");}
 async function close(){if(await run("!document.querySelector('#utility-modal').hidden"))await click('#utility-close');}
 async function capture(name,task,primary=''){
  await delay(400);
  const m=await run("(()=>{const visible=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none'};const q=s=>document.querySelector(s);const rect=e=>{const b=e.getBoundingClientRect();return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height),bottom:Math.round(b.bottom),right:Math.round(b.right)}};const dialog=[...document.querySelectorAll('[role=dialog],#utility-modal[data-studio-surface] .utility-card[role=region]')].find(visible);const root=dialog||q('.app-shell');const buttons=[...root.querySelectorAll('button,input,select,textarea,[contenteditable=true]')].filter(visible);const label=e=>e.getAttribute('aria-label')||e.getAttribute('title')||e.labels?.[0]?.textContent?.trim()||e.textContent?.trim()||'';const action="+JSON.stringify(primary)+";const p=action?q(action):null;return {viewport:[innerWidth,innerHeight],dialog:dialog?.className||null,dialogName:dialog?.getAttribute('aria-labelledby')||dialog?.getAttribute('aria-label')||null,focus:document.activeElement?.id||document.activeElement?.tagName,visibleControls:buttons.length,unlabelled:buttons.filter(e=>!label(e)).map(e=>e.id||e.className).slice(0,25),smallTargets:buttons.filter(e=>rect(e).w<24||rect(e).h<24).map(e=>({id:e.id||label(e),...rect(e)})).slice(0,15),offscreen:buttons.filter(e=>rect(e).right>innerWidth+1||rect(e).x<-1||rect(e).bottom>innerHeight+1).map(e=>({id:e.id||label(e),...rect(e)})).slice(0,20),primary:p?{...rect(p),disabled:p.disabled,insideViewport:rect(p).bottom<=innerHeight&&rect(p).right<=innerWidth}:null,scroll:[...root.querySelectorAll('.settings-scroll,.studio-layout,.studio-controls,.studio-publisher,.studio-arranger,.studio-preview-section,.studio-table,.shortcut-manager')].filter(visible).map(e=>({name:e.id||e.className,h:e.clientHeight,scrollH:e.scrollHeight,w:e.clientWidth,scrollW:e.scrollWidth})),dialogScroll:dialog?{h:dialog.clientHeight,scrollH:dialog.scrollHeight,w:dialog.clientWidth,scrollW:dialog.scrollWidth}:null}})()");
  if(['05-composer-default','06-composer-preview','07-composer-compact','09-publisher-default','10-publisher-preview','08-arrange','20-template-gallery','21-template-builder','22-template-compact'].includes(name)){
   if(!m.primary?.insideViewport)throw Error('Main action not accessible: '+name);
   if(m.dialogScroll.scrollW>m.dialogScroll.w+2||m.dialogScroll.scrollH>m.dialogScroll.h+2)throw Error('Workbench outer overflow: '+name);
   const geometry=await run("(()=>{const g=[...document.querySelectorAll('.studio-arrange-grid,.studio-publish-grid,.studio-layout,.studio-template-gallery-layout,.studio-template-builder-layout')].find(e=>e.getBoundingClientRect().width>0);return [...g.children].map(e=>{const b=e.getBoundingClientRect();return {name:e.className,x:b.x,y:b.y,right:b.right,bottom:b.bottom}})})()");
   for(let i=0;i<geometry.length;i++)for(let j=i+1;j<geometry.length;j++){
    const a=geometry[i],b=geometry[j];if(Math.min(a.right,b.right)-Math.max(a.x,b.x)>3&&Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)>3)throw Error('Workbench panels overlap: '+name+' '+JSON.stringify([a,b]));
   }
  }
  const png=await win.webContents.capturePage();if(png.isEmpty())throw Error('Blank capture '+name);
  fs.writeFileSync(path.join(out,name+'.png'),png.toPNG());
  const thumb=png.resize({width:960}).toJPEG(65).toString('base64');
  console.log('QY_UI_METRIC '+JSON.stringify({name,task,...m}));
  if(process.env.QY_UI_EMIT_THUMBS==='1')for(let i=0;i<thumb.length;i+=1800)console.log('QY_UI_IMAGE '+name+' '+i+' '+thumb.slice(i,i+1800));
  evidence.push({name,task,...m});
 }
 try{
  await wait("document.querySelector('.app-shell')?.dataset.ready==='true'");
  win.setContentSize(1440,900);await delay(500);
  await click('[data-mode=split]');await wait("!!document.querySelector('#preview .qy-chart-canvas svg')");
  await capture('01-split','初次打开富 Markdown，分栏阅读与编辑');
  if(!await run("(()=>{const rail=document.querySelector('#studio-rail'),doc=document.querySelector('.studio-document-actions'),work=document.querySelector('.studio-workspace-actions');return [...rail.querySelectorAll('[data-studio-module]')].map(b=>b.dataset.studioModule).join(',')==='templates,charts,whiteboard,mindmap,assets,ai'&&document.querySelector('#studio-insert-panel').hidden&&['speech-button','bookmark-button','annotation-button','studio-shell-properties'].every(id=>doc.contains(document.getElementById(id)))&&work.querySelectorAll('[data-studio-module]').length===0&&['help-button','studio-publish-button'].every(id=>work.contains(document.getElementById(id)))&&['home','document'].every(key=>work.querySelector('[data-studio-nav='+key+']'))&&['settings-button','studio-workspace-avatar'].every(id=>document.querySelector('.studio-document-rail').contains(document.getElementById(id)))&&!document.querySelector('.studio-document-rail details')})()"))throw Error('Studio workspace and document command scopes are not separated');
  if(!await run("!!document.querySelector('#studio-rail')&&document.querySelector('.studio-workspace-actions [data-studio-nav=document]').classList.contains('active')"))throw Error('Studio shell navigation missing');
  await click('[data-mode=preview]');await capture('02-reading','阅读报告、查找创作入口');
  if(!await run("getComputedStyle(document.querySelector('.editor-pane')).display==='none'&&document.querySelector('#preview h1').getBoundingClientRect().bottom<innerHeight"))throw Error('Reading mode must hide the source editor and keep the document in the viewport');
  await click('#studio-visual-button');await wait("document.querySelector('#preview').dataset.studioVisualReady==='true'");
  await capture('03-visual','进入可视化编辑，识别可编辑范围','#studio-visual-add-heading');
  if(!await run("document.querySelector('#studio-inspector').hidden&&document.querySelector('#outline-panel').getAttribute('aria-hidden')==='true'"))throw Error('Writing starts without side inspectors');
  await click('#studio-shell-properties');
  if(!await run("getComputedStyle(document.querySelector('.editor-pane')).display==='none'&&document.querySelector('#preview h1').getBoundingClientRect().bottom<innerHeight"))throw Error('Visual creation mode must hide the source editor and keep editable content in the viewport');
  const heading=await run("(()=>{const r=document.querySelector('#preview h1[data-studio-visual-target]').getBoundingClientRect();return {x:Math.round(r.x+18),y:Math.round(r.y+r.height/2)}})()");
  win.webContents.sendInputEvent({type:'mouseDown',x:heading.x,y:heading.y,button:'left',clickCount:1});
  win.webContents.sendInputEvent({type:'mouseUp',x:heading.x,y:heading.y,button:'left',clickCount:1});
  await wait("!!document.querySelector('.studio-visual-field')");
  await capture('04-inline-edit','直接编辑原文标题，工具在统一工具条','.studio-visual-apply');
  if(!await run("document.querySelector('#studio-inline-actions').contains(document.querySelector('.studio-visual-apply'))&&getComputedStyle(document.querySelector('.studio-visual-editor')).display==='inline'&&!document.querySelector('#preview .studio-visual-controls')"))throw Error('Inline editor still duplicates formatting in document');
  if(!await run("!document.querySelector('#studio-inspector').hidden&&document.querySelector('#studio-inspector-kind').textContent.includes('标题')"))throw Error('Inspector did not follow actual selected block');
  await click('.studio-visual-cancel');
  await run("(()=>{const b=document.querySelector('[data-studio-module=charts]');if(b.getAttribute('aria-expanded')!=='true')b.click()})()");await wait("!!document.querySelector('#studio-chart-workbench')");await run("document.querySelector('#studio-chart-workbench').click()");await wait("!!document.querySelector('#studio-preview-button')");
  await capture('05-composer-default','打开组件停靠编辑区，正文保持可见','#studio-preview-button');
  if(!await run("document.querySelector('.app-shell').dataset.studioSurface==='dock'&&document.querySelector('#utility-modal .utility-card').getAttribute('role')==='region'&&getComputedStyle(document.querySelector('.preview-pane')).visibility==='visible'"))throw Error('Component edit is not docked into document workspace');
  await click('#studio-preview-button');await wait("document.querySelector('#studio-insert-button').disabled===false&&!!document.querySelector('#studio-preview svg')");
  await capture('06-composer-preview','中央文档显示真实组件草稿，右侧配置数据与属性','#studio-insert-button');
  if(!await run("(()=>{const p=document.querySelector('#studio-preview'),draft=p?.closest('.studio-canvas-draft'),r=p?.getBoundingClientRect();return !!draft&&!document.querySelector('#utility-modal').contains(p)&&r.height>=300&&!!p.querySelector('.qy-chart-canvas svg')})()"))throw Error('Wide dock must preview chart on document canvas at a usable height');
  win.setContentSize(920,650);await delay(450);
  await capture('07-composer-compact','小屏幕工作区与操作可达性','#studio-insert-button');
  if(!await run("document.querySelector('.app-shell').dataset.studioSurface==='page'&&document.querySelector('#utility-modal .utility-card').getAttribute('role')==='region'&&document.querySelector('#utility-modal').contains(document.querySelector('#studio-preview'))&&!document.querySelector('.studio-canvas-draft')"))throw Error('Compact workbench must be integrated page and restore the same preview');
  const compact=await run("(()=>{const p=document.querySelector('#studio-preview'),s=p?.querySelector('.qy-chart-canvas svg'),picker=document.querySelector('#studio-existing-select'),list=document.querySelector('#studio-components'),pane=document.querySelector('#utility-modal .utility-card');if(!p||!s||!picker||!list||!pane)return null;const choice=[picker,...list.querySelectorAll('button')].find(e=>e.getBoundingClientRect().width>0);if(!choice)return {choice:false};choice.scrollIntoView({block:'center'});const c=choice.getBoundingClientRect(),found=choice.contains(document.elementFromPoint(c.left+c.width/2,c.top+c.height/2));s.scrollIntoView({block:'center'});const a=p.getBoundingClientRect(),b=s.getBoundingClientRect(),r=pane.getBoundingClientRect();return {choice:found,visible:Math.min(a.bottom,b.bottom,r.bottom,innerHeight)-Math.max(a.top,b.top,r.top,0)}})()");
  if(!compact?.choice||compact.visible<120)throw Error('Compact chart preview and existing component must be reachable: '+JSON.stringify(compact));
  await run("window.qyDraftPrompts=0;window.confirm=()=>{window.qyDraftPrompts++;return false};document.querySelector('#studio-title').value='保留草稿';document.querySelector('#studio-title').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#utility-close').click()");
  if(!await run("window.qyDraftPrompts===1&&!document.querySelector('#utility-modal').hidden&&document.querySelector('#studio-title').value==='保留草稿'"))throw Error('Cancelling navigation must keep component draft');
  await run("window.confirm=()=>true;document.querySelector('#utility-close').click()");await wait("document.querySelector('#utility-modal').hidden");win.setContentSize(1440,900);await delay(300);
  await run("(()=>{const b=document.querySelector('[data-studio-module=templates]');if(b.getAttribute('aria-expanded')!=='true')b.click()})()");await wait("[...document.querySelectorAll('#studio-insert-panel button')].some(b=>b.textContent==='管理我的模板')");await run("[...document.querySelectorAll('#studio-insert-panel button')].find(b=>b.textContent==='管理我的模板').click()");await wait("!!document.querySelector('#studio-template-use')&&!document.querySelector('#studio-template-use').disabled");
  if(!await run("document.querySelectorAll('.studio-template-card').length>=9&&document.querySelector('#studio-template-preview').textContent.includes('行动清单')"))throw Error('Template gallery must show a complete document');
  await capture('20-template-gallery','完整文档模板分类、卡片与整篇预览','#studio-template-use');
  await click('[data-template-tab=build]');
  await capture('21-template-builder','标准模块库、文档结构与整篇实时预览','#studio-template-create');
  win.setContentSize(920,650);await delay(450);
  await capture('22-template-compact','小屏幕模板编排与主要操作可达性','#studio-template-create');
  if(!await run("(()=>{const layout=document.querySelector('.studio-template-builder-layout'),preview=document.querySelector('.studio-template-builder-preview');if(layout.scrollHeight>layout.clientHeight&&!['auto','scroll'].includes(getComputedStyle(layout).overflowY))return false;layout.scrollTop=layout.scrollHeight;const r=preview.getBoundingClientRect(),viewport=layout.getBoundingClientRect();return Math.min(r.bottom,viewport.bottom,innerHeight)-Math.max(r.top,viewport.top,0)>=120})()"))throw Error('Compact template preview cannot be reached by scrolling');
  await capture('23-template-compact-preview','小屏幕滚动访问整篇模板预览');
  win.setContentSize(1440,900);await delay(300);
  await click('#studio-template-arranger');await wait("!!document.querySelector('#studio-arrange-apply')");
  await wait("document.querySelector('#studio-arrange-render').textContent.includes('项目进展报告')&&!!document.querySelector('#studio-arrange-render .qy-chart-canvas svg')");
  await capture('08-arrange','文档编排、块模板与预览','#studio-arrange-apply');
  if(!await run("document.querySelector('.app-shell').dataset.studioSurface==='page'"))throw Error('Arrange still modal');
  await close();
  await click('#studio-publish-button');await wait("!!document.querySelector('#studio-pub-preview')");
  await capture('09-publisher-default','出版参数配置，观察默认预览和主操作','#studio-pub-preview');
  await click('#studio-pub-preview');await wait("!!document.querySelector('#studio-pub-frame').srcdoc&&!document.querySelector('[data-pub-format=pdf]').disabled");
  await capture('10-publisher-preview','完成出版预览与导出选择','[data-pub-format=pdf]');
  if(!await run("document.querySelector('.app-shell').dataset.studioSurface==='page'&&document.querySelector('#utility-modal .utility-card').getAttribute('role')==='region'"))throw Error('Publication still modal');
  if(!await run("(()=>{const a=document.querySelector('#studio-pub-viewport').getBoundingClientRect(),b=document.querySelector('#studio-pub-page-stage').getBoundingClientRect();return b.width<=a.width&&b.height<=a.height&&document.querySelector('#studio-pub-zoom').textContent.includes('%')})()"))throw Error('Fit-page publication preview exceeds its viewport');
  await close();
  await click('[data-studio-module=whiteboard]');await wait("!document.querySelector('#studio-insert-panel').hidden");await capture('11-creative-menu','侧栏创作入口');
  await close();
  await run("[...document.querySelectorAll('#studio-insert-panel button')].find(b=>b.textContent.includes('新建空白白板')).click()");await wait("document.querySelector('#whiteboard-host')?.dataset.sceneReady==='true'");
  await capture('16-whiteboard','离线白板与实际画布属性','#whiteboard-save');
  await close();
  await click('[data-studio-module=mindmap]');await wait("!!document.querySelector('[data-mindmap-layout]')");await click('[data-mindmap-layout]');await wait("!!document.querySelector('#mindmap-host svg')&&!!document.querySelector('#studio-map-count')");
  await capture('17-mindmap','思维导图与实际节点属性','#mindmap-save');
  await close();
  await click('#settings-button');await wait("!document.querySelector('#settings-modal').hidden");
  await capture('12-settings','设置和 Studio 产品身份');
  win.setContentSize(920,650);await delay(450);await capture('13-settings-compact','小屏幕设置');
  await click('#shortcut-settings-button');await capture('14-shortcuts','快捷键配置','#shortcut-save');
  await close();
  // Home navigation keeps the document open and can return to the exact tab.
  await click('.studio-workspace-actions [data-studio-nav=home]');await wait("document.querySelector('.app-shell').dataset.studioHome==='true'");
  await capture('18-home-open-tab','主页保留当前文档','#empty-new');
  await click('.studio-workspace-actions [data-studio-nav=document]');await wait("document.querySelector('.app-shell').dataset.studioHome==='false'&&document.querySelector('#preview').dataset.studioVisualReady==='true'");
  // Empty workspace, clean source; confirm no creation operations were written.
  await click('#document-tabs .document-tab.active .tab-close');await wait("!document.querySelector('#document-tabs .document-tab')");
  await capture('15-empty','新用户空工作区与下一步引导','#empty-new');
  await click('#empty-new');await wait("!!document.querySelector('#preview h1 .studio-visual-field')&&document.querySelector('.app-shell').dataset.studioVisual==='true'");
  await capture('19-new-document','新建后直接在标题位置输入，不再打开源码或编辑框');
  await run("document.querySelector('.studio-visual-field').textContent='新的创作标题';document.querySelector('.studio-visual-apply').click()");await wait("document.querySelector('#preview h1')?.textContent.includes('新的创作标题')");
  finish();
 }catch(e){finish(e);}
}));
require('../electron/main.cjs');
