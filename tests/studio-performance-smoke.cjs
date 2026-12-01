const {app}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'qy-studio-perf-'));app.setPath('userData',profile);process.env.QINGYUE_EDITION='studio';
const fixture=path.join(profile,'performance.md'),fence=String.fromCharCode(96).repeat(3);
const chart=JSON.stringify({xAxis:{type:'category',data:['A','B','C','D']},yAxis:{type:'value'},series:[{type:'bar',data:[12,26,35,18]}]});
const blocks=['# Performance fixture',...Array.from({length:120},(_,i)=>'## Section '+i+'\n\n'+('Synthetic reading paragraph. 中文测试内容。 '.repeat(40))),...Array.from({length:16},()=>fence+'echarts\n'+chart+'\n'+fence)];
fs.writeFileSync(fixture,blocks.join('\n\n'));process.argv.splice(1,process.argv.length-1,fixture);
const started=Date.now();let done=false;
function finish(e){if(done)return;done=true;clearTimeout(timer);if(e)console.error(e);else console.log('Performance smoke passed: 16 charts, source-only edits avoid hidden preview rebuild, reading refreshes');app.exit(e?1:0);}
const timer=setTimeout(()=>finish(Error('performance smoke timeout')),150000);
app.on('browser-window-created',(_e,win)=>win.webContents.once('did-finish-load',async()=>{
 if(!win.webContents.getURL().includes('index.html'))return;
 try{
  const run=js=>win.webContents.executeJavaScript(js);
  async function wait(js){for(let i=0;i<400;i++){if(await run(js))return;await new Promise(r=>setTimeout(r,150));}throw Error('Timed out: '+js);}
  await wait("document.querySelector('.app-shell')?.dataset.ready==='true'");const firstReadyMs=Date.now()-started;
  await run("document.querySelector('[data-mode=preview]').click()");
  await wait("document.querySelectorAll('#preview .qy-chart-canvas svg').length===16");const richReadyMs=Date.now()-started;
  const before=await run("document.querySelector('#preview').innerHTML.length");
  await run("document.querySelector('[data-mode=edit]').click()");
  await wait("document.querySelector('.app-shell').dataset.view==='edit'");
  await new Promise(r=>setTimeout(r,350));
  await run("document.querySelector('.monaco-editor textarea')?.focus()");
  win.webContents.sendInputEvent({type:'keyDown',keyCode:'End',modifiers:['control']});
  win.webContents.sendInputEvent({type:'keyUp',keyCode:'End',modifiers:['control']});
  const editing=Date.now();await win.webContents.insertText('\n\n# Performance edit marker\n');
  await wait("document.querySelector('#saved-state').classList.contains('unsaved')");
  await new Promise(r=>setTimeout(r,550));
  assert.equal(await run("document.querySelector('#preview').textContent.includes('Performance edit marker')"),false);
  await run("document.querySelector('[data-mode=preview]').click()");
  await wait("document.querySelector('#preview').textContent.includes('Performance edit marker')&&document.querySelectorAll('#preview .qy-chart-canvas svg').length===16");
  const memory=app.getAppMetrics().map(p=>({type:p.type,workingSetKiB:p.memory?.workingSetSize??null}));
  const metrics={fixtureBytes:fs.statSync(fixture).size,chartCount:16,firstReadyMs,richReadyMs,editAndRefreshMs:Date.now()-editing,previousPreviewChars:before,memory};
  const out=path.join(__dirname,'..','release','studio-performance');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'metrics.json'),JSON.stringify(metrics,null,2));console.log('QY_PERFORMANCE '+JSON.stringify(metrics));
  finish();
 }catch(e){finish(e);}
}));
require('../electron/main.cjs');
