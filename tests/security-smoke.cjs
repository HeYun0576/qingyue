const {app,dialog}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'qy-security-'));app.setPath('userData',profile);process.env.QINGYUE_EDITION='studio';
const doc=path.join(profile,'source.md'),fixture='# Original\n\nProtected source.\n';fs.writeFileSync(doc,fixture);process.argv.splice(1,process.argv.length-1,doc);
let saveSelection=doc;const secret=path.join(profile,'unselected.md');fs.writeFileSync(secret,'private fixture');
const project=path.join(profile,'project'),projectDoc=path.join(project,'read-only.md');fs.mkdirSync(project);fs.writeFileSync(projectDoc,'project fixture');
const linkedDir=path.join(profile,'linked-target'),linkedDoc=path.join(linkedDir,'linked.md'),linkedAlias=path.join(project,'friendly-folder');
fs.mkdirSync(linkedDir);fs.writeFileSync(linkedDoc,'linked fixture');fs.symlinkSync(linkedDir,linkedAlias,process.platform==='win32'?'junction':'dir');
let confirmLink=()=>{throw Error('Unexpected linked-file confirmation');};
let done=false;function finish(e){if(done)return;done=true;clearTimeout(timer);if(e)console.error(e);else console.log('Security smoke passed: trusted IPC, blocked top-level navigation, source export guard, static PDF');app.exit(e?1:0);}
const timer=setTimeout(()=>finish(Error('security smoke timeout')),120000);
app.on('browser-window-created',(_e,win)=>win.webContents.once('did-finish-load',async()=>{
 if(!win.webContents.getURL().includes('index.html'))return;
 try{
  const run=js=>win.webContents.executeJavaScript(js);
  async function wait(js){for(let i=0;i<160;i++){if(await run(js))return;await new Promise(r=>setTimeout(r,200));}throw Error('Timed out: '+js);}
  await wait("document.querySelector('.app-shell')?.dataset.ready==='true'");
  assert.ok(await run("window.qingyue.getAppInfo().then(x=>!!x.version)"));
  for(const method of ['readFile','readBinary','statFile']){
    assert.equal(await run("window.qingyue["+JSON.stringify(method)+"]("+JSON.stringify(secret)+").then(()=>false,()=>true)"),true,'Unselected file must be rejected: '+method);
  }
  assert.equal(await run("window.qingyue.writeFile({path:"+JSON.stringify(secret)+",content:'changed',encoding:'utf8'}).then(()=>false,()=>true)"),true);
  assert.equal(fs.readFileSync(secret,'utf8'),'private fixture');
  await run("window.qingyue.openFolderDialog()");
  assert.equal(await run("window.qingyue.readFile("+JSON.stringify(projectDoc)+").then(file=>file.content)"),'project fixture');
  assert.equal(await run("window.qingyue.writeFile({path:"+JSON.stringify(projectDoc)+",content:'changed',encoding:'utf8'}).then(()=>false,()=>true)"),true,'Reading through a folder grant must not authorize writes');
  assert.equal(fs.readFileSync(projectDoc,'utf8'),'project fixture');
  const [canonical,canonicalProject]=await Promise.all([fs.promises.realpath(linkedDoc),fs.promises.realpath(projectDoc)]);
  const grants=JSON.parse(fs.readFileSync(path.join(app.getPath('userData'),'file-grants.json'),'utf8'));
  assert.ok(!grants.files.some(file=>file.path===canonicalProject&&file.writable),'Project read must not persist a write grant');
  const linkedPayload={documentPath:doc,path:path.join(linkedAlias,'linked.md')};
  let linkPrompts=0;
  confirmLink=options=>{linkPrompts++;assert.equal(options.detail,canonical,'Linked-file confirmation must display the real destination');return {response:1};};
  assert.equal(await run('window.qingyue.openLinkedFile('+JSON.stringify(linkedPayload)+')'),null);
  assert.equal(await run('window.qingyue.readFile('+JSON.stringify(linkedDoc)+').then(()=>false,()=>true)'),true,'Cancelled link must remain unauthorized');
  confirmLink=options=>{linkPrompts++;assert.equal(options.detail,canonical);return {response:0};};
  assert.equal(await run('window.qingyue.openLinkedFile('+JSON.stringify(linkedPayload)+')'),canonical);
  assert.equal(linkPrompts,2);
  confirmLink=()=>{throw Error('Already authorized destinations must not prompt again');};
  assert.equal(await run('window.qingyue.openLinkedFile('+JSON.stringify(linkedPayload)+')'),canonical);
  assert.equal(await run('window.qingyue.openLinkedFile('+JSON.stringify({documentPath:doc,path:projectDoc})+')'),canonicalProject);
  assert.equal(await run('window.qingyue.readFile('+JSON.stringify(projectDoc)+').then(file=>file.content)'),'project fixture');
  assert.equal(await run('window.qingyue.writeFile({path:'+JSON.stringify(projectDoc)+',content:"changed",encoding:"utf8"}).then(()=>false,()=>true)'),true,'Following an authorized project link must not upgrade folder authority');
  const originalUrl=win.webContents.getURL();
  const destination=path.join(profile,'blocked-navigation.html');fs.writeFileSync(destination,'<!doctype html><h1>Blocked navigation</h1>');
  const localUrl=require('node:url').pathToFileURL(destination).href;
  await run("(()=>{const a=document.createElement('a');a.href="+JSON.stringify(localUrl)+";document.body.append(a);a.click();a.remove();})()");
  await new Promise(r=>setTimeout(r,350));assert.equal(win.webContents.getURL(),originalUrl);
  await run("document.querySelector('#export-button').click()");
  await wait("!document.querySelector('#utility-modal').hidden");
  const clicked=await run("(()=>{const b=[...document.querySelectorAll('#export-grid button')].find(x=>x.textContent.includes('Markdown'));if(!b)return false;b.click();return true;})()");
  assert.ok(clicked);await wait("document.querySelector('#toast-region')?.textContent.includes('不能覆盖')");
  assert.equal(fs.readFileSync(doc,'utf8'),fixture);
  const pdf=path.join(profile,'safe.pdf');saveSelection=pdf;await run("window.qingyue.saveAsDialog('safe.pdf')");
  await run("window.qingyue.exportPdf({path:"+JSON.stringify(pdf)+",html:'<!doctype html><h1>Static print</h1><script>document.body.innerHTML=\\\"Changed\\\"</script>'})");
  assert.equal(fs.readFileSync(pdf).subarray(0,4).toString(),'%PDF');
  finish();
 }catch(e){finish(e);}
}));
require('../electron/main.cjs');dialog.showSaveDialog=async()=>({canceled:false,filePath:saveSelection});
dialog.showOpenDialog=async()=>({canceled:false,filePaths:[project]});
dialog.showMessageBox=async(_window,options)=>confirmLink(options);
