const {app,ipcMain}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const lite=process.env.QINGYUE_EDITION==='lite';process.env.QINGYUE_EDITION=lite?'lite':'studio';
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'qy-file-conflict-'));app.setPath('userData',profile);
const fixture=path.join(profile,'source.md'),copy=path.join(profile,'copy.md');
fs.writeFileSync(fixture,'# Original title\n\nBase text\n');process.argv.splice(1,process.argv.length-1,fixture);
let finished=false;function finish(e){if(finished)return;finished=true;clearTimeout(timer);if(e)console.error(e);else console.log((lite?'Lite':'Studio')+' file conflict smoke passed: external refresh, guarded save, copy preservation');app.exit(e?1:0);}
const timer=setTimeout(()=>finish(Error('file conflict smoke timeout')),120000);
app.on('browser-window-created',(_e,win)=>win.webContents.once('did-finish-load',async()=>{
 try{
  const run=js=>win.webContents.executeJavaScript(js);
  async function wait(js){for(let i=0;i<160;i++){if(await run(js))return;await new Promise(r=>setTimeout(r,250));}throw Error('Timed out: '+js);}
  await wait("document.querySelector('.app-shell')?.dataset.ready==='true'");
  const external='# Updated title\n\nBase text\n';
  fs.writeFileSync(fixture,external);
  await wait("document.querySelector('#preview')?.textContent.includes('Updated title')");
  assert.equal(await run("document.querySelector('#saved-state').classList.contains('unsaved')"),false);
  if(lite){
    await run("(()=>{const field=document.querySelector('.lite-input');field.value='# Local title\\n\\nUnsaved content\\n';field.dispatchEvent(new Event('input',{bubbles:true}));})()");
  }else{
    await run("document.querySelector('#studio-visual-button').click()");
    await wait("document.querySelector('#preview')?.dataset.studioVisualReady==='true'&&!!document.querySelector('[data-visual-key=\"heading:1\"]')");
    await run("document.querySelector('[data-visual-key=\"heading:1\"]').click()");
    await wait("!!document.querySelector('.studio-visual-field')");
    await run("document.querySelector('.studio-visual-field').textContent='Local title';document.querySelector('.studio-visual-apply').click()");
  }
  await wait("document.querySelector('#saved-state').classList.contains('unsaved')");
  const st=fs.statSync(fixture),changed='# Outside title\n\nBase text\n';assert.equal(Buffer.byteLength(changed),Buffer.byteLength(external));
  fs.writeFileSync(fixture,changed);fs.utimesSync(fixture,st.atime,st.mtime);
  await run("document.querySelector('#save-button').click()");
  await wait("!document.querySelector('#file-conflict-banner').hidden");
  assert.equal(fs.readFileSync(fixture,'utf8'),changed);
  await wait("document.querySelector('#preview')?.textContent.includes('Local title')");
  await run("document.querySelector('#file-conflict-copy').click()");
  for(let i=0;i<160&&!fs.existsSync(copy);i++)await new Promise(r=>setTimeout(r,250));
  assert.ok(fs.readFileSync(copy,'utf8').includes('# Local title'));
  await wait("document.querySelector('#file-conflict-banner').hidden && document.querySelector('#filename').textContent==='copy.md'");
  assert.equal(fs.readFileSync(fixture,'utf8'),changed);
  finish();
 }catch(e){finish(e);}
}));
require('../electron/main.cjs');
ipcMain.removeHandler('dialog:save-as');ipcMain.handle('dialog:save-as',()=>copy);
