// Real WebView2 renderer test using CDP exposed only in the CI process environment.
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const assert=require('node:assert/strict');const {spawn,execFileSync}=require('node:child_process');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..');const temp=fs.mkdtempSync(path.join(os.tmpdir(),'qy-tauri-ci-'));
const exe=path.resolve(process.argv[2]);const fixture=path.join(temp,'demo.md');
fs.copyFileSync(path.join(root,'docs','2.0-demo.md'),fixture);
const port=9447;const start=Date.now();
const child=spawn(exe,[fixture],{env:{...process.env,APPDATA:temp,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port='+port},stdio:'ignore'});
let ws;let id=0;const pending=new Map();
async function connect(){
 for(let i=0;i<180;i++){try{const list=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();const page=list.find(p=>p.type==='page'&&p.url.includes('tauri.localhost'));if(page){ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});ws.addEventListener('message',e=>{const m=JSON.parse(e.data);const p=pending.get(m.id);if(p){pending.delete(m.id);p(m);}});return}}catch{}await sleep(500)}throw Error('WebView2 CDP unavailable')
}
async function evalJS(expression){
 const n=++id;const response=await Promise.race([new Promise(resolve=>{pending.set(n,resolve);ws.send(JSON.stringify({id:n,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}))}),sleep(20000).then(()=>{throw Error('CDP timeout')})]);
 if(response.error||response.result?.exceptionDetails)throw Error(JSON.stringify(response));return response.result.result.value
}
(async()=>{try{
 await connect();let state;for(let i=0;i<150;i++){state=await evalJS("(()=>{for(const image of document.images)image.loading='eager';return {ready:document.querySelector('.app-shell')?.dataset.ready==='true',charts:document.querySelectorAll('.qy-chart-canvas svg').length,metrics:document.querySelectorAll('.qy-metric').length,images:[...document.images].some(i=>i.src.startsWith('data:image/png')&&i.naturalWidth>0),errors:[...document.querySelectorAll('.qy-rich-error')].map(e=>e.textContent)}})()");if(state.ready&&state.charts>=13&&state.metrics>=5&&state.images&&!state.errors.length)break;await sleep(500)}
 assert.ok(state.ready&&state.charts>=13&&state.metrics>=5&&state.images&&!state.errors.length,JSON.stringify(state));
 const readyMs=Date.now()-start;
 assert.ok(await evalJS("(()=>{const i=document.querySelector('.qy-calculator-input input'),r=i.closest('.qy-rich-block'),before=r.querySelector('.qy-metric-value').textContent;i.value='20';i.dispatchEvent(new Event('input',{bubbles:true}));return before!==r.querySelector('.qy-metric-value').textContent})()"));
 await evalJS("document.querySelector('[data-mode=preview]').click();document.querySelector('#document-search-button').click();const i=document.querySelector('#document-find-input');i.value='图';i.dispatchEvent(new Event('input',{bubbles:true}));true");await sleep(500);
 assert.ok(await evalJS("CSS.highlights.get('qy-search-match')?.size>0"));
 await evalJS("document.querySelector('[data-mode=edit]').click();true");await sleep(500);assert.ok(await evalJS("document.querySelectorAll('.lite-search-match,.lite-search-current').length>0"));
 const result=await evalJS("window.qingyue.readFile("+JSON.stringify(fixture)+")");assert.ok(result.content.includes('qingyue:assets:v1'));
 console.log(JSON.stringify({runtime:'Tauri/WebView2',demoReadyMs:readyMs,exeBytes:fs.statSync(exe).size,charts:state.charts,search:true,calculator:true}));
 console.log('Tauri smoke passed');
 }finally{ws?.close();try{execFileSync('taskkill',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore'});}catch{}try{fs.rmSync(temp,{recursive:true,force:true});}catch{}}})().catch(e=>{console.error(e);process.exitCode=1;});
