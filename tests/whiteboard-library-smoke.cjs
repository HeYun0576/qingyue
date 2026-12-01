// Three actual Electron processes share one isolated profile. Library changes
// are made through Excalidraw's UI; the test only reads persisted storage.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const PROFILE_ENV='QY_WHITEBOARD_LIBRARY_SMOKE_PROFILE',PHASE_ENV='QY_WHITEBOARD_LIBRARY_SMOKE_PHASE';
const storageKey='qingyue-studio-whiteboard-library-v1';

if(!process.versions.electron){
 const {spawnSync}=require('node:child_process'),profile=fs.mkdtempSync(path.join(os.tmpdir(),'qy-whiteboard-library-'));
 let passed=false;
 try{
  for(const phase of ['create','restart-delete','restart-check']){
   const result=spawnSync(require('electron'),[__filename],{
    env:{...process.env,QINGYUE_EDITION:'studio',[PROFILE_ENV]:profile,[PHASE_ENV]:phase},
    cwd:path.join(__dirname,'..'),stdio:'inherit',timeout:180000,windowsHide:true,
   });
   if(result.error)throw result.error;
   assert.equal(result.status,0,'Whiteboard library phase failed: '+phase);
  }
  passed=true;console.log('Whiteboard library smoke passed: native add, close/reopen, full restart, insert, delete and restart again');
 }catch(error){console.error(error);console.error('Isolated diagnostics profile: '+profile);process.exitCode=1;}
 finally{if(passed)fs.rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
}else{
 const {app,dialog}=require('electron'),profile=process.env[PROFILE_ENV],phase=process.env[PHASE_ENV];
 if(!profile||!phase)throw new Error('Run this regression with node tests/whiteboard-library-smoke.cjs');
 app.setPath('userData',profile);process.env.QINGYUE_EDITION='studio';
 const documentPath=path.join(profile,'library-check.md'),firstBoard=path.join(profile,'first.excalidraw'),secondBoard=path.join(profile,'second.excalidraw'),expectedPath=path.join(profile,'expected-library.json');
 const source='# Library persistence check\n\nThe Markdown document is unchanged.\n';
 const shape=(id,color)=>({id,type:'rectangle',x:60,y:60,width:180,height:90,angle:0,strokeColor:color,backgroundColor:'#ffffff',fillStyle:'solid',strokeWidth:2,strokeStyle:'solid',roughness:0,opacity:100,groupIds:[],frameId:null,index:'a0',roundness:null,seed:1234,version:1,versionNonce:12345,isDeleted:false,boundElements:[],updated:1,link:null,locked:false});
 if(phase==='create'){
  fs.writeFileSync(documentPath,source);
  for(const [file,id,color] of [[firstBoard,'first-shape','#1e40af'],[secondBoard,'second-shape','#166534']]){
   fs.writeFileSync(file,JSON.stringify({type:'excalidraw',version:2,elements:[shape(id,color)],appState:{viewBackgroundColor:'#ffffff',scrollX:30,scrollY:30,zoom:{value:1}},files:{}}));
  }
 }
 const auditDirectory=path.join(__dirname,'..','release','studio-whiteboard-library-audit');
 fs.mkdirSync(auditDirectory,{recursive:true});
 let openSelection=firstBoard,done=false,auditWindow=null;
 dialog.showOpenDialog=async()=>({canceled:false,filePaths:[openSelection]});
 process.argv.splice(1,process.argv.length-1,documentPath);
 const timer=setTimeout(()=>void finish(new Error('Whiteboard library phase timed out: '+phase),auditWindow),150000);
 async function finish(error,win){
  if(done)return;
  try{if(!error){assert.equal(fs.readFileSync(documentPath,'utf8'),source,'Library changes must not modify Markdown');win.webContents.session.flushStorageData();}}
  catch(failure){error=failure;}
  done=true;clearTimeout(timer);
  const result={phase,passed:!error,error:error?String(error):null,recordedAt:new Date().toISOString()};
  const auditFile=path.join(auditDirectory,phase+'.json');
  fs.writeFileSync(auditFile,JSON.stringify(result,null,2));
  if(error){
   console.error(error);
   try{if(win&&!win.isDestroyed()&&!win.webContents.isDestroyed()){
    const inspection=win.webContents.executeJavaScript("(()=>{const host=document.querySelector('#whiteboard-host'),library=host?.querySelector('.layer-ui__library');let storedCount=null,storedItems=[],storageError=null;try{const data=JSON.parse(localStorage.getItem("+JSON.stringify(storageKey)+")||'{\"items\":[]}');storedCount=data.items?.length;storedItems=(data.items||[]).map(item=>({id:item.id,elements:item.elements?.length,status:item.status}));}catch(error){storageError=String(error);}const visible=element=>{const r=element.getBoundingClientRect();return r.width>0&&r.height>0;};return {sceneReady:host?.dataset.sceneReady,sceneError:host?.dataset.sceneError,selection:document.querySelector('#studio-board-selection')?.textContent,sceneCount:document.querySelector('#studio-board-count')?.textContent,focus:document.activeElement?.className||document.activeElement?.tagName,storedCount,storedItems,storageError,nativeLibrary:{present:!!library,text:library?.textContent?.slice(0,2000),units:[...(library?.querySelectorAll('.library-unit')||[])].map(unit=>({className:unit.className,pending:!!unit.querySelector('.library-unit__adder'),checkbox:unit.querySelector('input')?.checked})),controls:[...(host?.querySelectorAll('button,input,[role=button]')||[])].filter(visible).slice(0,70).map(element=>({tag:element.tagName,text:element.textContent?.trim().slice(0,90),title:element.title,label:element.getAttribute('aria-label'),testId:element.getAttribute('data-testid'),className:element.className,checked:element.checked}))},dialogs:[...document.querySelectorAll('[role=dialog]')].filter(visible).map(element=>element.textContent?.slice(0,1000))};})()")
     .then(summary=>fs.writeFileSync(auditFile,JSON.stringify({...result,...summary},null,2)));
    const screenshot=win.webContents.capturePage().then(image=>{if(!image.isEmpty())fs.writeFileSync(path.join(auditDirectory,phase+'-failure.png'),image.toPNG());});
    let captureDeadline;
    await Promise.race([Promise.allSettled([inspection,screenshot]),new Promise(resolve=>{captureDeadline=setTimeout(resolve,5000);})]);
    clearTimeout(captureDeadline);
   }}catch(diagnosticError){console.error('Could not finish UI diagnostics:',diagnosticError);}
   app.exit(1);return;
  }
  console.log('WHITEBOARD_LIBRARY_PHASE_PASSED '+phase);
  // Wait for a normal application shutdown before the parent starts the next
  // process; this also releases the application's single-instance lock.
  app.quit();
 }
 app.on('browser-window-created',(_event,win)=>win.webContents.once('did-finish-load',async()=>{
  if(!win.webContents.getURL().includes('index.html'))return;
  auditWindow=win;
  const run=async js=>{try{return await win.webContents.executeJavaScript(js);}catch(error){throw new Error('Renderer operation failed: '+js+'\n'+error);}};
  const wait=async(js)=>{for(let attempt=0;attempt<200;attempt++){if(await run(js))return;await new Promise(resolve=>setTimeout(resolve,150));}throw new Error('Timed out: '+js);};
  const click=async selector=>{await wait('!!document.querySelector('+JSON.stringify(selector)+')');await run('document.querySelector('+JSON.stringify(selector)+').click()');};
  const stored=()=>run('JSON.parse(localStorage.getItem('+JSON.stringify(storageKey)+')||\'{"items":[]}\').items');
  const storedCount=count=>'JSON.parse(localStorage.getItem('+JSON.stringify(storageKey)+')||\'{"items":[]}\').items.length==='+count;
  // Excalidraw uses __active for populated cells and --selected for selection.
  // Pending add cells are populated too, so exclude their visible add affordance.
  const realUnits="[...document.querySelectorAll('#whiteboard-host .library-unit__active')].filter(unit=>!unit.querySelector('.library-unit__adder'))";
  async function openBoard(file){
   openSelection=file;
   await click('#creative-button');await click('#creative-open');
   await wait("document.querySelector('#whiteboard-host')?.dataset.sceneReady==='true'&&Number(document.querySelector('#studio-board-count')?.textContent)===1");
  }
  async function openNativeLibrary(){
   if(!await run("!!document.querySelector('#whiteboard-host .layer-ui__library')"))await click('#whiteboard-host input[aria-keyshortcuts="0"]');
   await wait("!!document.querySelector('#whiteboard-host .layer-ui__library')");
  }
  async function addSelectedShape(expectedCount){
   win.focus();win.webContents.focus();
   await run("document.querySelector('#whiteboard-host .excalidraw').focus()");
   win.webContents.sendInputEvent({type:'keyDown',keyCode:'A',modifiers:['control']});
   win.webContents.sendInputEvent({type:'keyUp',keyCode:'A',modifiers:['control']});
   await wait("document.querySelector('#studio-board-selection')?.textContent==='1 个元素'");
   await openNativeLibrary();
   await wait("!!document.querySelector('#whiteboard-host .library-unit__adder')");
   await run("document.querySelector('#whiteboard-host .library-unit__adder').closest('.library-unit').querySelector('.library-unit__dragger').click()");
   await wait(storedCount(expectedCount));
   await wait(realUnits+'.length==='+expectedCount);
  }
  try{
   await wait("document.querySelector('.app-shell')?.dataset.ready==='true'");
   win.setContentSize(1440,900);await run('window.confirm=()=>true;true');
   if(phase==='create'){
    await openBoard(firstBoard);await addSelectedShape(1);
    const first=(await stored())[0];
    assert.equal(first.elements[0].id,'first-shape');
    await click('#utility-close');await wait("document.querySelector('#utility-modal').hidden");
    await openBoard(secondBoard);await openNativeLibrary();
    await wait(realUnits+'.length===1');
    await addSelectedShape(2);
    const items=await stored();assert.ok(items.some(item=>item.id===first.id),'Adding after reopen must preserve the earlier item');
    assert.deepEqual(new Set(items.map(item=>item.elements[0].id)),new Set(['first-shape','second-shape']));
    fs.writeFileSync(expectedPath,JSON.stringify({ids:items.map(item=>item.id)}));
   }else if(phase==='restart-delete'){
    const expected=JSON.parse(fs.readFileSync(expectedPath,'utf8'));
    await openBoard(firstBoard);await openNativeLibrary();
    await wait(realUnits+'.length===2');
    assert.deepEqual((await stored()).map(item=>item.id),expected.ids,'A new Electron process must restore the same library items');
    // Inserting from the restored native library must create editable scene
    // elements, not merely leave a cached thumbnail visible.
    await run(realUnits+"[0].querySelector('.library-unit__dragger').click()");
    await wait("Number(document.querySelector('#studio-board-count')?.textContent)===2");
    await openNativeLibrary();
    await run(realUnits+"[0].querySelector('.library-unit__dragger').dispatchEvent(new MouseEvent('click',{bubbles:true,shiftKey:true}))");
    await wait("document.querySelector('#whiteboard-host .library-actions-counter')?.textContent==='1'");
    await click('#whiteboard-host .library-menu-dropdown-container--in-heading .dropdown-menu-button');
    await wait("[...document.querySelectorAll('#whiteboard-host .library-menu button')].some(button=>button.textContent.trim()==='删除')");
    await run("[...document.querySelectorAll('#whiteboard-host .library-menu button')].find(button=>button.textContent.trim()==='删除').click()");
    await click('.confirm-dialog .Dialog__action-button--danger');
    await wait(storedCount(1));
    const remaining=(await stored()).map(item=>item.id);assert.ok(expected.ids.includes(remaining[0]));
    fs.writeFileSync(expectedPath,JSON.stringify({ids:remaining}));
   }else{
    const expected=JSON.parse(fs.readFileSync(expectedPath,'utf8'));
    await openBoard(firstBoard);await openNativeLibrary();
    await wait(realUnits+'.length===1');
    assert.deepEqual((await stored()).map(item=>item.id),expected.ids,'Deletion must survive another complete restart');
   }
   await click('#utility-close');await wait("document.querySelector('#utility-modal').hidden");
   await finish(null,win);
  }catch(error){await finish(error,win);}
 }));
 require('../electron/main.cjs');
}
