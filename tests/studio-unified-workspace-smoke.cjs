// User-path smoke in a real Studio Electron window. Captures are CI artifacts.
const {app}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'qy-unified-workspace-'));
const out=path.join(__dirname,'..','release','studio-unified-workspace');
app.setPath('userData',profile);process.env.QINGYUE_EDITION='studio';fs.mkdirSync(out,{recursive:true});
const file=path.join(profile,'review.md'),fence=String.fromCharCode(96).repeat(3);
const upper='相同检索词：插入点上方。',lower='相同检索词：插入点下方。';
const text=['# 项目进度周报','','## 一、本周进展','',upper,'','## 二、下周安排','',lower,'',fence+'text','受保护代码块',fence,''].join('\r\n');
fs.writeFileSync(file,text,'utf8');process.argv.splice(1,process.argv.length-1,file);
let done=false;
const timer=setTimeout(()=>finish(new Error('Studio workspace smoke timeout')),120000);
function finish(error){if(done)return;done=true;clearTimeout(timer);if(error)console.error(error);else console.log('Studio workspace smoke: module switch, protected and valid drop, modal cancel/confirm, exact placement, undo, redo, CRLF save and bookmark persistence');app.exit(error?1:0);}
app.on('browser-window-created',(_e,win)=>win.webContents.once('did-finish-load',async()=>{
 const run=async script=>{try{return await win.webContents.executeJavaScript(script);}catch(error){throw Error('Renderer script failed: '+script+'\n'+error);}};
 const quote=JSON.stringify, delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const wait=async script=>{for(let i=0;i<150;i++){if(await run(script))return;await delay(100);}throw new Error('Timed out: '+script);};
 const click=async selector=>{await wait('!!document.querySelector('+quote(selector)+')');return run('document.querySelector('+quote(selector)+').click()');};
 const key=(key,mod={})=>run('document.activeElement.dispatchEvent(new KeyboardEvent("keydown",'+quote({key,bubbles:true,cancelable:true,...mod})+'))');
 const capture=async name=>fs.writeFileSync(path.join(out,name+'.png'),(await win.webContents.capturePage()).toPNG());
 const ui=()=>run("JSON.stringify([document.querySelector('#filename').textContent,document.querySelector('#cursor-status').textContent,document.querySelector('#preview-scroll').scrollTop])");
 const markers=()=>run("window.qingyue.loadSession().then(s=>s?.tabs.find(t=>t.path?.endsWith('review.md'))?.bookmarks||[])");
 const drag=async forbidden=>run('('+function(forbidden,upper){
  const source=document.querySelector('[data-studio-chart-insert=bar]');
  const to=forbidden?document.querySelector('#preview pre'):document.querySelector('#preview p[data-qy-line="5"]');
  if(!source||!to||(!forbidden&&![...to.childNodes].some(node=>node.nodeType===Node.TEXT_NODE&&node.textContent.trim()===upper)))throw Error('Drag fixture missing source or target paragraph');
  const r=to.getBoundingClientRect(),dt=new DataTransfer();
  const fire=(el,t)=>el.dispatchEvent(new DragEvent(t,{bubbles:true,cancelable:true,clientX:r.left+20,clientY:r.bottom-1,dataTransfer:dt}));
  fire(source,'dragstart');fire(to,'dragover');
  window.qyWorkspaceDrop=()=>{fire(to,'drop');fire(source,'dragend');};
  return !!document.querySelector('#studio-chart-drop-marker');
 }+')('+forbidden+','+quote(upper)+')');
 try{
  await wait("document.querySelector('.app-shell')?.dataset.ready==='true'");
  win.setContentSize(1440,900);
  await click('[data-mode=split]');
  await wait("document.querySelector('#preview p')!==null");
  const before=await ui();
  for(const module of ['whiteboard','mindmap','assets','templates','charts']){
    await click('[data-studio-module='+module+']');
    assert.equal(await run("document.querySelectorAll('[data-studio-module][aria-expanded=true]').length"),1);
    assert.equal(await ui(),before);
  }
  const point=await run("(()=>{const el=[...document.querySelectorAll('.editor-pane .view-line')].find(el=>el.textContent.includes('插入点下方'));const r=el.getBoundingClientRect();return {x:Math.round(r.left+40),y:Math.round(r.top+r.height/2)}})()");
  win.webContents.sendInputEvent({type:'mouseDown',...point,button:'left',clickCount:1});
  win.webContents.sendInputEvent({type:'mouseUp',...point,button:'left',clickCount:1});
  await wait("document.querySelector('#cursor-status').textContent.includes('第 9 行')");
  await key('B',{code:'KeyB',ctrlKey:true,shiftKey:true});
  await wait("window.qingyue.loadSession().then(s=>s?.tabs.find(t=>t.path?.endsWith('review.md'))?.bookmarks?.[0]===9)");
  await click('#studio-visual-button');await wait("document.querySelector('#preview').dataset.studioVisualReady==='true'");
  const beforeDialog=await ui();
  assert.equal(await drag(true),false);await run('window.qyWorkspaceDrop()');
  assert.equal(await run("document.querySelector('#utility-modal').hidden"),true);
  assert.equal(await drag(false),true);await capture('04-drop');await run('window.qyWorkspaceDrop()');
  await wait("document.querySelector('#utility-modal').dataset.studioSurface==='context'&&document.querySelector('#studio-insert-button')?.disabled===false");
  const fitQuickChart=async (narrow=false)=>wait('('+function(narrow){
   const root=document.querySelector('.studio-quick-chart'),a=root?.querySelector('.studio-controls'),b=root?.querySelector('.studio-preview-section');
   const viewport=b?.querySelector('#studio-preview'),canvas=viewport?.querySelector('.qy-chart-canvas'),svg=canvas?.querySelector('svg');
   const footer=root?.querySelector('#studio-insert-button')?.getBoundingClientRect();
   if(!svg||!canvas.clientHeight||!footer||footer.top<0||footer.bottom>innerHeight)return false;
   const r=svg.getBoundingClientRect(),vp=viewport.getBoundingClientRect(),c=canvas.getBoundingClientRect();
   if(Math.abs(r.width-canvas.clientWidth)>=2||Math.abs(r.height-canvas.clientHeight)>=2||c.bottom>vp.bottom+1||vp.bottom-c.bottom>=12)return false;
   const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();
   if(narrow)return x.height===0&&y.height>0;
   const h1=a.querySelector('.studio-quick-data-heading').getBoundingClientRect();
   const h2=b.querySelector('.studio-panel-heading h3').getBoundingClientRect();
   return Math.abs(x.top-y.top)<2&&Math.abs(x.bottom-y.bottom)<2&&Math.abs(h1.top-h2.top)<2;
  }+')('+narrow+')');
  await fitQuickChart();
  await capture('05-edit');
  await click('#studio-quick-expand');await fitQuickChart();
  win.setContentSize(920,550);await click('[data-quick-view=preview]');await fitQuickChart(true);
  win.setContentSize(1440,900);
  await click('#studio-quick-expand');await fitQuickChart();
  await key('Escape');
  await wait("document.querySelector('#utility-modal').hidden&&!document.querySelector('#preview .studio-insert-pending')");
  assert.equal(await ui(),beforeDialog);
  assert.equal(await run("document.querySelector('#preview .qy-rich-block')"),null);
  assert.equal(await drag(false),true);await run('window.qyWorkspaceDrop()');
  await wait("document.querySelector('#studio-insert-button')?.disabled===false");await click('#studio-insert-button');
  await wait("document.querySelector('#preview .qy-chart-canvas svg')!==null");
  await capture('06-insert');
  const savedTab=()=>"window.qingyue.loadSession().then(s=>s?.tabs.find(t=>t.path?.endsWith('review.md')))";
  await wait(savedTab()+".then(t=>t?.dirty===true&&typeof t.content==='string')");
  await click('#save-button');
  await wait("[...document.querySelectorAll('#toast-region .toast.normal')].some(t=>t.textContent==='文件已保存')");
  const sessionAfterSave=await require('../electron/workspace.cjs').loadSession(app.getPath('userData'));
  // The Windows picker may canonicalize the temp directory (short name,
  // junction, or case). Match the actual file, not the path spelling.
  const identity=p=>{try{const real=fs.realpathSync.native(p);return process.platform==='win32'?real.toLowerCase():real;}catch{return null;}};
  const sameFile=identity(file);assert.ok(sameFile,'fixture must remain on disk');
  const recoveryTab=sessionAfterSave?.tabs.find(t=>t.path&&identity(t.path)===sameFile);
  assert.ok(recoveryTab,'confirmed saved file must still have its own recovery entry');
  assert.equal(recoveryTab?.dirty,false,'confirmed save must retire the older draft before a restart');
  assert.equal(recoveryTab?.content,undefined,'a clean tab should reopen the file from disk');
  const saved=fs.readFileSync(file,'utf8');
  assert.ok(saved.indexOf(upper)<saved.indexOf(fence+'echarts')&&saved.indexOf(fence+'echarts')<saved.indexOf(lower));
  assert.ok(!/(^|[^\r])\n/.test(saved),'existing CRLF style must survive');
  await delay(850);const [insertedMarker]=await markers();assert.equal(saved.split('\r\n')[insertedMarker-1],lower);
  await key('z',{ctrlKey:true});await wait("!document.querySelector('#preview .qy-rich-block')");
  await click('#save-button');await wait("document.querySelector('#saved-state').textContent.includes('已保存')");
  assert.equal(fs.readFileSync(file,'utf8'),text,'one undo restores all original bytes');
  await delay(850); assert.deepEqual(await markers(),[9]);
  await key('z',{ctrlKey:true,shiftKey:true});await wait("document.querySelector('#preview .qy-chart-canvas svg')!==null");
  await click('#save-button');await wait("document.querySelector('#saved-state').textContent.includes('已保存')");
  assert.equal(fs.readFileSync(file,'utf8'),saved);
  fs.writeFileSync(path.join(out,'from-studio.md'),saved);
  finish();
 }catch(error){try{await capture('failure');}catch{}finish(error);}
}));
require('../electron/main.cjs');

