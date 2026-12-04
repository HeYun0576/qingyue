// Exercise the actual unpacked package, not a test-only build.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn,execFileSync}=require('node:child_process');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'qy-studio-package-')),fixture=path.join(temp,'sample.md');
fs.writeFileSync(fixture,'# Studio packaged fixture\n\nLocal content');
const exe=path.resolve(process.argv[2]||'release/studio/win-unpacked/QingYueStudio.exe');assert.ok(fs.existsSync(exe));
const port=9451,child=spawn(exe,['--remote-debugging-port='+port,fixture],{env:{...process.env,APPDATA:temp},stdio:'ignore'});
let socket,seq=0;const pending=new Map(),sleep=ms=>new Promise(r=>setTimeout(r,ms));
function evalJS(expression){return new Promise((resolve,reject)=>{const id=++seq;const timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout'));},15000);pending.set(id,m=>{clearTimeout(timer);m.error||m.result?.exceptionDetails?reject(Error(JSON.stringify(m))):resolve(m.result.result.value);});socket.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}));});}
(async()=>{try{
  for(let i=0;i<120;i++){try{const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();const p=pages.find(p=>p.type==='page'&&p.url.startsWith('file:'));if(p){socket=new WebSocket(p.webSocketDebuggerUrl);await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});break;}}catch{}await sleep(500);}
  assert.equal(socket?.readyState,WebSocket.OPEN,'packaged renderer did not start');
  socket.addEventListener('message',e=>{const m=JSON.parse(e.data);const callback=pending.get(m.id);if(callback){pending.delete(m.id);callback(m);}});
  const expectedVersion=process.argv[3]||'0.9.0-alpha.1';
  // Upgrade starts the original baseline package before installing the new one.
  const legacy=expectedVersion==='0.8.0-alpha.1';
  const controls=legacy?"!!document.querySelector('#studio-button')":"!!document.querySelector('#studio-rail [data-studio-module=charts]')&&!!document.querySelector('#studio-visual-button')";
  let ready=false;for(let i=0;i<120;i++){ready=await evalJS("document.querySelector('.app-shell')?.dataset.ready==='true' && "+controls);if(ready)break;await sleep(500);}assert.ok(ready,'packaged Studio '+expectedVersion+' renderer did not report ready with its own editing controls');
  const info=await evalJS("window.qingyue.getAppInfo()");assert.equal(info.packaged,true);assert.equal(info.version,expectedVersion);assert.equal(info.updateChannel,'studio');assert.equal(info.updateCapable,false);assert.equal(path.basename(info.userDataDirectory),'QingYueStudio-Data');
  assert.equal(await evalJS("window.qingyue.registerAssociations().then(()=>false,()=>true)"),true);
  assert.equal(await evalJS("window.qingyue.unregisterAssociations().then(()=>false,()=>true)"),true);
  assert.ok(await evalJS("document.querySelector('#preview').textContent.includes('Studio packaged fixture')"));
  const timings=await evalJS("(()=>({rendererReadyMs:Math.round(performance.now()),domNodes:document.getElementsByTagName('*').length,heap:performance.memory?.usedJSHeapSize||null}))()");
  console.log('Studio packaged runtime verified: version, renderer, independent data directory, disabled stable update and associations',JSON.stringify(timings));
}finally{socket?.close();try{execFileSync('taskkill',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore'});}catch{}try{fs.rmSync(temp,{recursive:true,force:true});}catch{}}})().catch(e=>{console.error(e);process.exitCode=1;});
