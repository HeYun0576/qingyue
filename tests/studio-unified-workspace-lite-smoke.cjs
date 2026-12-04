// Reopen the exact on-disk file that the Studio workflow produced.
const {app}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'qy-unified-lite-'));
app.setPath('userData',profile);process.env.QINGYUE_EDITION='lite';
const file=path.join(profile,'from-studio.md');
const original=fs.readFileSync(path.join(__dirname,'..','release','studio-unified-workspace','from-studio.md'));
fs.writeFileSync(file,original);process.argv.splice(1,process.argv.length-1,file);
let done=false;
const timer=setTimeout(()=>finish(Error('Exact Studio-to-Lite smoke timeout')),60000);
function finish(error){if(done)return;done=true;clearTimeout(timer);if(error)console.error(error);else console.log('Exact Studio-to-Lite smoke: chart renders, Ctrl+F navigates both sides, Escape clears, bytes unchanged');app.exit(error?1:0);}
app.on('browser-window-created',(_e,win)=>win.webContents.once('did-finish-load',async()=>{
 const run=js=>win.webContents.executeJavaScript(js),delay=ms=>new Promise(r=>setTimeout(r,ms));
 const wait=async js=>{for(let i=0;i<120;i++){if(await run(js))return;await delay(100);}throw Error('Timed out: '+js);};
 try{
  await wait("document.querySelector('.app-shell')?.dataset.ready==='true'");
  await run("document.querySelector('[data-mode=preview]').click();");
  await wait("document.querySelector('#preview .qy-chart-canvas svg')!==null");
  await run("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'f',code:'KeyF',ctrlKey:true,bubbles:true,cancelable:true})); const input=document.querySelector('#document-find-input');input.value='相同检索词';input.dispatchEvent(new Event('input',{bubbles:true}));");
  await wait("document.querySelector('#document-find-count').textContent==='1 / 2'");
  assert.equal(await run("CSS.highlights.get('qy-search-current').size"),1);
  await run("document.querySelector('#document-find-next').click();");
  await wait("document.querySelector('#document-find-count').textContent==='2 / 2'");
  assert.equal(await run("CSS.highlights.get('qy-search-current').size"),1);
  assert.equal(await run("document.querySelectorAll('#preview .qy-chart-canvas svg').length"),1);
  assert.equal(await run("document.querySelectorAll('[data-studio-module]').length"),0);
  await run("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));");
  await wait("document.querySelector('#document-find').hidden");
  assert.deepEqual(fs.readFileSync(file),original);
  finish();
 }catch(error){finish(error);}
}));
require('../electron/main.cjs');

