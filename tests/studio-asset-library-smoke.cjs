// Real Studio renderer + IPC + storage. Only native file-picker responses and
// IPC response timing are controlled; the product's authorization stays active.
const {app,dialog,ipcMain}=require('electron');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {splitEmbeddedAssets}=require('../electron/embedded-assets.mjs');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'qy-studio-assets-'));
app.setPath('userData',profile);process.env.QINGYUE_EDITION='studio';
const fixture=path.join(profile,'asset-document.md'),source=path.join(profile,'local-gradient.svg');
const evidence=path.join(__dirname,'..','release','studio-asset-library-audit');
fs.mkdirSync(evidence,{recursive:true});
fs.writeFileSync(fixture,'# Asset library roundtrip\n\nOriginal document text retained.\n');
fs.writeFileSync(source,'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100" viewBox="0 0 160 100"><defs><linearGradient id="paint"><stop offset="0" stop-color="#2563eb"/><stop offset="1" stop-color="#22c55e"/></linearGradient></defs><rect width="160" height="100" rx="12" fill="url(#paint)"/></svg>');
process.argv.splice(1,process.argv.length-1,fixture);
let openSelection=source,holdAssetReads=false,readGeneration=0,heldReads=[],done=false,auditWindow=null,stage='startup';
const rendererMessages=[];
dialog.showOpenDialog=async()=>({canceled:false,filePaths:[openSelection]});
const originalHandle=ipcMain.handle.bind(ipcMain);
ipcMain.handle=(channel,handler)=>originalHandle(channel,(...args)=>{
  const hold=channel==='studio-assets:read'&&holdAssetReads,generation=readGeneration;
  const result=handler(...args);
  return hold?Promise.resolve(result).then(value=>!holdAssetReads||generation!==readGeneration?value:new Promise(resolve=>heldReads.push(()=>resolve(value)))):result;
});
const releaseReads=()=>{holdAssetReads=false;readGeneration+=1;for(const resolve of heldReads.splice(0))resolve();};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function finish(error){
  if(done)return;done=true;releaseReads();clearTimeout(timer);
  const result={passed:!error,stage,error:error?String(error):null,rendererMessages};
  if(error&&auditWindow&&!auditWindow.isDestroyed()){
    const capture=async()=>{
      const captures=await Promise.allSettled([
        auditWindow.webContents.executeJavaScript(`(()=>{const q=selector=>document.querySelector(selector),utility=q('#utility-modal'),button=q('[data-studio-module=assets]');return {url:location.href,readyState:document.readyState,app:q('.app-shell')?.dataset,utilityHidden:utility?.hidden,utilityHtml:utility?.outerHTML.slice(0,16000),assetsButton:button?{disabled:button.disabled,parent:button.parentElement?.id,html:button.outerHTML}:null,gridCount:document.querySelectorAll('#studio-asset-grid').length,previewImages:[...document.querySelectorAll('#preview img')].map(image=>({alt:image.alt,complete:image.complete,naturalWidth:image.naturalWidth})),toasts:window.qyAssetToasts||[],pageErrors:window.qyAssetErrors||[],visibleText:document.body.innerText.slice(-10000)}})()`),
        auditWindow.webContents.capturePage(),
      ]);
      if(captures[0].status==='fulfilled'){result.page=captures[0].value;console.error('ASSET_SMOKE_PAGE '+JSON.stringify(result.page));}
      else result.pageError=String(captures[0].reason);
      if(captures[1].status==='fulfilled'&&!captures[1].value.isEmpty())fs.writeFileSync(path.join(evidence,'failure.png'),captures[1].value.toPNG());
      else result.screenshotError=captures[1].status==='rejected'?String(captures[1].reason):'empty screenshot';
    };
    await Promise.race([capture().catch(captureError=>{result.captureError=String(captureError);}),pause(5000).then(()=>{result.captureTimedOut=true;})]);
  }
  fs.writeFileSync(path.join(evidence,'result.json'),JSON.stringify(result,null,2));
  if(error)console.error(error);
  else console.log('Studio asset library smoke passed: built-in SVG insertion, imported local gradient, delayed preview navigation and cleanup, embedded save, global deletion and portable document reopen');
  app.exit(error?1:0);
}
const timer=setTimeout(()=>void finish(Error('Studio asset library smoke timeout')),180000);
app.on('browser-window-created',(_event,win)=>{
  auditWindow=win;
  win.webContents.on('console-message',details=>{rendererMessages.push({level:details.level,message:details.message,source:details.sourceId,line:details.lineNumber});if(rendererMessages.length>100)rendererMessages.shift();});
  win.webContents.on('render-process-gone',(_event,details)=>rendererMessages.push({level:'error',message:'render-process-gone',details}));
  win.webContents.once('did-finish-load',async()=>{
  if(!win.webContents.getURL().includes('index.html'))return;
  try{
    const run=async js=>{try{return await win.webContents.executeJavaScript(js);}catch(error){throw Error('Renderer script failed: '+js+'\n'+error);}};
    async function wait(js){for(let i=0;i<200;i++){if(await run(js))return;const failure=await run('window.qyAssetErrors?.at(-1)||window.qyAssetToasts?.findLast(toast=>toast.error)?.message||""');if(failure)throw Error('Asset UI failed during '+stage+': '+failure);await pause(150);}throw Error('Timed out during '+stage+': '+js);}
    async function waitMain(check,label){for(let i=0;i<200;i++){if(check())return;await pause(100);}throw Error('Timed out: '+label);}
    async function click(selector){await wait('!!document.querySelector('+JSON.stringify(selector)+')&&!document.querySelector('+JSON.stringify(selector)+').disabled');await run('document.querySelector('+JSON.stringify(selector)+').click()');}
    async function openLibrary(){await click('[data-studio-module=assets]');await wait('!!document.querySelector("#studio-asset-grid")&&!document.querySelector("#studio-insert-panel").hidden');}
    async function closeLibrary(){await click('[data-studio-module=assets]');await wait('document.querySelector("#studio-insert-panel").hidden');}
    async function verifyImages(){await wait('document.querySelectorAll("#preview img").length===2&&[...document.querySelectorAll("#preview img")].every(image=>image.complete&&image.naturalWidth>0)');}
    await wait('document.querySelector(".app-shell")?.dataset.ready==="true"');
    await run('window.qyAssetErrors=[];window.qyAssetToasts=[];window.addEventListener("error",event=>window.qyAssetErrors.push(event.message));window.addEventListener("unhandledrejection",event=>window.qyAssetErrors.push(String(event.reason)));new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node.nodeType===1&&node.matches(".toast")){window.qyAssetToasts.push({message:node.textContent,error:node.classList.contains("error")});if(window.qyAssetToasts.length>50)window.qyAssetToasts.shift();}}).observe(document.querySelector("#toast-region"),{childList:true});window.confirm=()=>true;document.querySelector("[data-mode=split]").click()');

    // Built-in names are labels, not filenames: insertion must still detect SVG.
    stage='builtin-insert';
    await openLibrary();await click('.studio-asset-card');
    await click('#studio-asset-detail .primary');
    await wait('document.querySelector("#studio-asset-status")?.textContent.includes("已插入当前文档")');
    await closeLibrary();
    await wait('document.querySelectorAll("#preview img").length===1&&document.querySelector("#preview img").naturalWidth>0');

    // Import through the actual picker grant and the actual Studio store.
    stage='user-import';
    await openLibrary();await click('#studio-asset-import');
    await wait('document.querySelector("#studio-asset-detail h3")?.textContent==="local-gradient.svg"&&document.querySelector(".studio-asset-detail-image")?.naturalWidth>0');
    await wait('document.querySelector("#studio-asset-status")?.textContent.includes("已导入")');
    const indexPath=path.join(app.getPath('userData'),'studio-assets','index.json');
    const records=JSON.parse(fs.readFileSync(indexPath,'utf8'));assert.equal(records.length,1);
    const imported=records[0],storedFile=path.join(app.getPath('userData'),'studio-assets',imported.id.slice(0,2),imported.id+imported.extension);
    assert.ok(fs.existsSync(storedFile));
    fs.writeFileSync(path.join(evidence,'01-imported-gradient.png'),(await win.webContents.capturePage()).toPNG());
    await click('#studio-asset-detail .primary');
    await wait('document.querySelector("#studio-asset-status")?.textContent.includes("已插入当前文档")');
    await closeLibrary();await verifyImages();stage='embedded-save';await click('#save-button');
    await waitMain(()=>splitEmbeddedAssets(fs.readFileSync(fixture,'utf8')).assets.size===2,'embedded asset save');
    const saved=fs.readFileSync(fixture,'utf8'),parsed=splitEmbeddedAssets(saved);
    assert.ok(parsed.body.includes('Original document text retained.'));
    assert.ok([...parsed.assets.keys()].every(id=>parsed.body.includes(']['+id+']')));
    const svgSources=[...parsed.assets.values()].map(uri=>Buffer.from(uri.split(',')[1],'base64').toString('utf8'));
    assert.ok(svgSources.some(svg=>svg.includes('linearGradient')&&svg.includes('url(#paint)')),'gradient geometry and local paint reference survive embedding');

    // Delay real IPC responses while navigating. A stale selection must not add
    // a delete button or error message to the next selection or to a closed view.
    stage='delayed-preview-navigation';
    await openLibrary();holdAssetReads=true;
    await click('[data-asset-tab=mine]');await wait('document.querySelectorAll(".studio-asset-card").length===1');
    const beforeSelection=heldReads.length;await click('.studio-asset-card');
    await waitMain(()=>heldReads.length>beforeSelection,'held user-asset preview');
    await click('[data-asset-tab=builtin]');await click('.studio-asset-card');
    const builtinName=await run('document.querySelector("#studio-asset-detail h3").textContent');
    releaseReads();await pause(250);
    assert.equal(await run('document.querySelector("#studio-asset-detail h3").textContent'),builtinName);
    assert.equal(await run('document.querySelectorAll("#studio-asset-detail .danger").length'),0,'stale user preview cannot append a delete action to a built-in asset');
    await closeLibrary();
    stage='late-preview-cleanup';await openLibrary();holdAssetReads=true;
    await click('[data-asset-tab=mine]');await wait('document.querySelectorAll(".studio-asset-card").length===1');
    const beforeClose=heldReads.length;await click('.studio-asset-card');
    await waitMain(()=>heldReads.length>beforeClose,'held preview before view cleanup');
    await closeLibrary();releaseReads();await pause(250);
    assert.deepEqual(await run('window.qyAssetErrors'),[],'late responses after cleanup must not touch removed UI');

    // Remove the reusable original, then reopen only the copied Markdown file.
    stage='global-delete';
    await openLibrary();await click('[data-asset-tab=mine]');
    await wait('document.querySelectorAll(".studio-asset-card").length===1');await click('.studio-asset-card');
    await click('#studio-asset-detail .danger');
    await waitMain(()=>JSON.parse(fs.readFileSync(indexPath,'utf8')).length===0,'global asset removal');
    assert.equal(fs.existsSync(storedFile),false);
    await closeLibrary();await verifyImages();
    fs.unlinkSync(source);
    const moved=path.join(profile,'moved-document','portable.md');fs.mkdirSync(path.dirname(moved),{recursive:true});fs.copyFileSync(fixture,moved);
    await click('#document-tabs .document-tab.active .tab-close');
    await wait('!document.querySelector("#document-tabs .document-tab")');
    stage='portable-reopen';openSelection=moved;await click('#open-button');
    await wait('!!document.querySelector("#document-tabs .document-tab")');
    await click('[data-mode=preview]');await verifyImages();
    assert.ok(await run('document.querySelector("#preview").textContent.includes("Original document text retained.")'));
    assert.deepEqual(await run('window.qyAssetErrors'),[]);
    assert.equal(fs.readFileSync(moved,'utf8'),saved);
    fs.writeFileSync(path.join(evidence,'02-portable-after-deletion.png'),(await win.webContents.capturePage()).toPNG());
    fs.writeFileSync(path.join(evidence,'portable.md'),saved);
    await finish();
  }catch(error){await finish(error);}
  });
});
require('../electron/main.cjs');
