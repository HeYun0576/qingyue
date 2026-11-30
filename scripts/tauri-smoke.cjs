// Real WebView2 renderer test using CDP exposed only in the CI process environment.
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const assert=require('node:assert/strict');const {spawn,execFileSync}=require('node:child_process');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..');const temp=fs.mkdtempSync(path.join(os.tmpdir(),'qy-tauri-ci-'));
const exe=path.resolve(process.argv[2]);const fixture=path.join(temp,'demo.md');
const runtime=process.argv[3]||'tauri';
const documentText=fs.readFileSync(path.join(root,'docs','2.0-demo.md'),'utf8');
const png=documentText.match(/data:image\/png;base64,([A-Za-z0-9+/=]+)/)?.[1];assert.ok(png);
fs.writeFileSync(path.join(temp,'relative.png'),Buffer.from(png,'base64'));
fs.writeFileSync(fixture,documentText.replace('\n\n<!-- qingyue:assets:v1 -->','\n\n![Local image](relative.png)\n\n<!-- qingyue:assets:v1 -->'));
const port=runtime==='tauri'?9447:9448;const start=Date.now();
const child=spawn(exe,runtime==='tauri'?[fixture]:['--remote-debugging-port='+port,fixture],{env:{...process.env,APPDATA:temp,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port='+port},stdio:'ignore'});
let ws;let id=0;const pending=new Map();
async function connect(){
 for(let i=0;i<180;i++){try{const list=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();const page=list.find(p=>p.type==='page'&&(runtime==='tauri'?p.url.includes('tauri.localhost'):p.url.startsWith('file:')));if(page){ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});ws.addEventListener('message',e=>{const m=JSON.parse(e.data);const p=pending.get(m.id);if(p){pending.delete(m.id);p(m);}});return}}catch{}await sleep(500)}throw Error('WebView2 CDP unavailable')
}
async function evalJS(expression){
 const n=++id;let timer;const response=await Promise.race([new Promise(resolve=>{pending.set(n,resolve);ws.send(JSON.stringify({id:n,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}))}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('CDP timeout')),20000);})]).finally(()=>clearTimeout(timer));
 if(response.error||response.result?.exceptionDetails)throw Error(JSON.stringify(response));return response.result.result.value
}
(async()=>{try{
 await connect();let state;for(let i=0;i<150;i++){state=await evalJS("(()=>{for(const image of document.images)image.loading='eager';return {ready:document.querySelector('.app-shell')?.dataset.ready==='true',charts:document.querySelectorAll('.qy-chart-canvas svg').length,metrics:document.querySelectorAll('.qy-metric').length,images:[...document.images].some(i=>i.src.startsWith('data:image/png')&&i.naturalWidth>0),relative:[...document.images].some(i=>i.alt==='Local image'&&i.naturalWidth>0),errors:[...document.querySelectorAll('.qy-rich-error')].map(e=>e.textContent)}})()");if(state.ready&&state.charts>=13&&state.metrics>=5&&state.images&&state.relative&&!state.errors.length)break;await sleep(500)}
 assert.ok(state.ready&&state.charts>=13&&state.metrics>=5&&state.images&&state.relative&&!state.errors.length,JSON.stringify(state));
 const readyMs=Date.now()-start;
 // Measure the process tree, not just the native host. WebView2 children use the isolated profile.
 await sleep(1500);
 let memory=null;try{
 const all=JSON.parse(execFileSync('powershell.exe',['-NoProfile','-Command','Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,WorkingSetSize,PrivatePageCount,CommandLine | ConvertTo-Json -Compress'],{encoding:'utf8',maxBuffer:16*1024*1024}));
 const ids=new Set([child.pid]);let changed=true;while(changed){changed=false;for(const p of all)if(ids.has(p.ParentProcessId)&&!ids.has(p.ProcessId)){ids.add(p.ProcessId);changed=true;}}
 const rows=all.filter(p=>ids.has(p.ProcessId)||runtime==='tauri'&&String(p.CommandLine||'').includes(temp)&&String(p.CommandLine||'').includes('msedgewebview2'));
 memory={processes:rows.length,workingSetBytes:rows.reduce((n,p)=>n+Number(p.WorkingSetSize||0),0),privateBytes:rows.reduce((n,p)=>n+Number(p.PrivatePageCount||0),0)};
 }catch(e){console.warn('Process tree memory unavailable:',String(e));}
 assert.ok(await evalJS("(()=>{const i=document.querySelector('.qy-calculator-input input'),r=i.closest('.qy-rich-block'),before=r.querySelector('.qy-metric-value').textContent;i.value='20';i.dispatchEvent(new Event('input',{bubbles:true}));return before!==r.querySelector('.qy-metric-value').textContent})()"));
 await evalJS("document.querySelector('[data-mode=preview]').click();document.querySelector('#document-search-button').click();const i=document.querySelector('#document-find-input');i.value='图';i.dispatchEvent(new Event('input',{bubbles:true}));true");await sleep(500);
 assert.ok(await evalJS("CSS.highlights.get('qy-search-match')?.size>0"));
 await evalJS("document.querySelector('[data-mode=edit]').click();true");await sleep(500);assert.ok(await evalJS("document.querySelectorAll('.lite-search-match,.lite-search-current').length>0"));
 const result=await evalJS("window.qingyue.readFile("+JSON.stringify(fixture)+")");assert.ok(result.content.includes('qingyue:assets:v1'));
 if(runtime==='tauri'){
  const binary=await evalJS("window.qingyue.readBinary("+JSON.stringify(path.join(temp,'relative.png'))+").then(bytes=>[...bytes.slice(0,8)])");assert.deepEqual(binary,[137,80,78,71,13,10,26,10]);
  await evalJS("window.qingyue.writeFile("+JSON.stringify({path:fixture,content:result.content,encoding:result.encoding})+")");assert.equal(fs.readFileSync(fixture,'utf8'),result.content);
  await evalJS("window.qingyue.saveHistory("+JSON.stringify({identity:fixture,name:'demo.md',content:result.content})+")");
  const history=await evalJS("window.qingyue.listHistory("+JSON.stringify(fixture)+")");assert.ok(history.length);
  const restored=await evalJS("window.qingyue.readHistory("+JSON.stringify({identity:fixture,file:history[0].file})+")");assert.equal(restored.content,result.content);
 }
 const measurement={runtime:runtime==='tauri'?'Tauri/WebView2':'Electron Lite',demoReadyMs:readyMs,exeBytes:fs.statSync(exe).size,charts:state.charts,search:true,calculator:true,memory};
 console.log(JSON.stringify(measurement));if(process.argv[4])fs.writeFileSync(process.argv[4],JSON.stringify(measurement,null,2));
 console.log(runtime+' smoke passed');
 }finally{ws?.close();try{execFileSync('taskkill',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore'});}catch{}try{fs.rmSync(temp,{recursive:true,force:true});}catch{}}})().catch(e=>{console.error(e);process.exitCode=1;});
