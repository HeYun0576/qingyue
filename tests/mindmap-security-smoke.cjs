const {app,dialog}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'qy-map-security-'));app.setPath('userData',profile);process.env.QINGYUE_EDITION='studio';
const documentFile=path.join(profile,'report.md'),legacy=path.join(profile,'legacy.mindmap'),copy=path.join(profile,'safe-copy.mindmap');
const raw=JSON.stringify({type:'qingyue-mindmap',version:1,data:{data:{text:'<p><strong>Legacy root</strong></p><img src="https://example.invalid/never.png" onerror="window.qyLegacyExecuted=true">',richText:true},children:[{data:{text:'Plain child'},children:[]}]}});fs.writeFileSync(documentFile,'# Security fixture\n');fs.writeFileSync(legacy,raw);process.argv.splice(1,process.argv.length-1,documentFile);
let target=legacy,done=false;function finish(e){if(done)return;done=true;clearTimeout(timer);if(e)console.error(e);else console.log('Safe mindmap conversion passed: plain core, legacy source unchanged, explicit separate copy');app.exit(e?1:0);}
const timer=setTimeout(()=>finish(Error('legacy map smoke timeout')),120000);
app.on('browser-window-created',(_e,win)=>win.webContents.once('did-finish-load',async()=>{
 if(!win.webContents.getURL().includes('index.html'))return;
 try{
  const run=js=>win.webContents.executeJavaScript(js);
  async function wait(js){for(let i=0;i<240;i++){if(await run(js))return;await new Promise(r=>setTimeout(r,200));}throw Error('Timed out: '+js);}
  await wait("document.querySelector('.app-shell')?.dataset.ready==='true'");
  await run("window.confirm=()=>true;document.querySelector('#creative-button').click();document.querySelector('#creative-open').click()");
  await wait("document.querySelector('#mindmap-host')?.textContent.includes('Legacy root')&&document.querySelector('#utility-title').textContent.includes('安全转换副本')");
  assert.equal(await run("!!document.querySelector('#mindmap-host .ql-editor')||!!window.qyLegacyExecuted"),false);
  await run("document.querySelector('#mindmap-save').click()");
  await wait("document.querySelector('#toast-region')?.textContent.includes('原始富文本导图不能被转换副本覆盖')");
  assert.equal(fs.readFileSync(legacy,'utf8'),raw);target=copy;
  await run("document.querySelector('#mindmap-save').click()");
  for(let i=0;i<150&&!fs.existsSync(copy);i++)await new Promise(r=>setTimeout(r,100));
  const result=JSON.parse(fs.readFileSync(copy,'utf8'));assert.equal(result.data.data.text,'Legacy root');assert.equal(result.data.children[0].data.text,'Plain child');assert.ok(!result.data.data.richText);assert.equal(fs.readFileSync(legacy,'utf8'),raw);finish();
 }catch(e){finish(e);}
}));
require('../electron/main.cjs');dialog.showOpenDialog=async()=>({canceled:false,filePaths:[legacy]});dialog.showSaveDialog=async()=>({canceled:false,filePath:target});
