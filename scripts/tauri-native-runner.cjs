// Launch the production binary and a separate feature-enabled integration binary.
// No CDP or debugging port is required. The integration binary is never distributed.
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const assert=require('node:assert/strict');
const {spawn,execFileSync}=require('node:child_process');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..'),exe=path.resolve(process.argv[2]),mode=process.argv[3],report=path.resolve(process.argv[4]||'tauri-metrics.json');
assert.ok(['production','integration','restore'].includes(mode));assert.ok(fs.existsSync(exe));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'qy-native-'+mode+'-'));
const data=path.join(temp,'QingYueLite-Tauri-Data'),log=path.join(data,'startup.log'),resultPath=path.join(data,'ci-smoke-report.json');
const diagnostics=path.join(root,'tauri-diagnostics');fs.mkdirSync(diagnostics,{recursive:true});
const {writeFixture}=require('./tauri-smoke-fixture.cjs');
const fixtureDir=path.join(temp,'fixtures');
const fixture=writeFixture(fixtureDir,fs.readFileSync(path.join(root,'docs','2.0-demo.md'),'utf8'));
if(process.env.QY_STUDIO_SCENE_SMOKE==='1'&&mode==='integration'){
 const {splitEmbeddedAssets,serializeEmbeddedAssets}=require('../electron/embedded-assets.mjs');
 const {encodeScene}=require('../src/studio/scenes.mjs');
 const {mindMapSnapshot}=require('../src/studio/studio-spec.mjs');
 const parsed=splitEmbeddedAssets(fs.readFileSync(fixture,'utf8')),asset=parsed.assets.keys().next().value;
 assert.ok(asset,'Scene fixture requires an existing embedded PNG');
 const board={elements:[{id:'native-box',type:'rectangle',x:0,y:0,width:100,height:50,angle:0}],appState:{viewBackgroundColor:'#ffffff'},files:{}};
 const tree={data:{text:'Native scene root'},children:[{data:{text:'Native scene child'},children:[]}]};
 const a=encodeScene('whiteboard','qy-studio-scene-'+'a'.repeat(32),board,'![白板快照]['+asset+']');
 const b=encodeScene('mindmap','qy-studio-scene-'+'b'.repeat(32),tree,mindMapSnapshot(tree).markdown);
 fs.writeFileSync(fixture,serializeEmbeddedAssets(parsed.body+'\n\n'+a.snippet+'\n\n'+b.snippet+'\n',parsed.assets),'utf8');
}
fs.copyFileSync(path.join(fixtureDir,'relative.png'),path.join(temp,'blocked.png'));
fs.writeFileSync(path.join(temp,'qy-ci-fixture.marker'),'isolated synthetic fixture');
if(mode==='restore'){
 const saved=[];
 for(let i=0;i<12;i++){
  const prior=path.join(fixtureDir,'previous-'+i+'.md');fs.writeFileSync(prior,'# Previous '+i+'\n\n'+('content '.repeat(1000)));
  saved.push({id:'old-'+i,kind:'text',name:path.basename(prior),path:prior,encoding:'utf8',dirty:false,view:'preview'});
 }
 // A dirty recovery of the explicitly requested document must win over disk.
 saved.push({id:'target',kind:'text',name:'demo.md',path:fixture,encoding:'utf8',dirty:true,view:'split',content:fs.readFileSync(fixture,'utf8')});
 fs.mkdirSync(path.join(data,'recovery'),{recursive:true});
 // Use a separate unsaved marker rather than modifying the embedded-image trailer.
 saved[saved.length-1].content=saved[saved.length-1].content.replace('# 轻阅','# 已恢复 轻阅');
 fs.writeFileSync(path.join(data,'recovery','session.json'),JSON.stringify({version:2,activeTabId:'old-0',projectRoot:fixtureDir,projectOpen:false,tabs:saved}));
 fs.writeFileSync(path.join(data,'grants.json'),JSON.stringify({files:saved.map(tab=>tab.path),folders:[fixtureDir]}));
}
const env={...process.env,APPDATA:temp,QY_CI_SMOKE:mode==='integration'?'1':'0'};
delete env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS;delete env.WEBVIEW2_PIPE_FOR_SCRIPT_DEBUGGER;
const start=Date.now(),child=spawn(exe,[fixture],{env,stdio:['ignore','pipe','pipe'],windowsHide:false});
let nativeOutput='',spawnError=null;child.on('error',e=>{spawnError=e;});for(const stream of [child.stdout,child.stderr])stream?.on('data',b=>{nativeOutput=(nativeOutput+b.toString()).slice(-65536);});
const read=p=>{try{return fs.readFileSync(p,'utf8');}catch{return '';}};
function memory(){
 try{
 const all=JSON.parse(execFileSync('powershell.exe',['-NoProfile','-Command','Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,WorkingSetSize,PrivatePageCount,CommandLine | ConvertTo-Json -Compress'],{encoding:'utf8',maxBuffer:16*1024*1024}));
 const ids=new Set([child.pid]);let changed=true;while(changed){changed=false;for(const p of all)if(ids.has(p.ParentProcessId)&&!ids.has(p.ProcessId)){ids.add(p.ProcessId);changed=true;}}
 const rows=all.filter(p=>ids.has(p.ProcessId)||String(p.CommandLine||'').includes(temp)&&String(p.CommandLine||'').includes('msedgewebview2'));
 return {processes:rows.length,workingSetBytes:rows.reduce((n,p)=>n+Number(p.WorkingSetSize||0),0),privateBytes:rows.reduce((n,p)=>n+Number(p.PrivatePageCount||0),0)};
 }catch(error){console.warn('Memory diagnostic unavailable:',String(error));return null;}
}
(async()=>{try{
 const deadline=Date.now()+(mode==='production'?90000:180000);let outcome=null,readyMs=null,firstDocumentMs=null;
 while(Date.now()<deadline){
  const logText=read(log);
  if(spawnError)throw spawnError;
  if(child.exitCode!==null||child.signalCode!==null)throw Error('Native process exited before test completion: '+child.exitCode+' / '+child.signalCode);
  if(logText.includes('frontend-startup-failed')||logText.includes('native-startup-failed:')||logText.includes('native-panic:'))throw Error('Native/frontend startup failure; see startup log');
  if(firstDocumentMs===null&&logText.includes('first-document-visible'))firstDocumentMs=Date.now()-start;
  if(readyMs===null&&logText.includes('frontend-ready opened=true'))readyMs=Date.now()-start;
  if(mode!=='integration'&&readyMs!==null){outcome={ok:true,steps:['Production executable loaded a real Markdown file and initialized frontend IPC']};break;}
  if(mode==='integration'&&fs.existsSync(resultPath)){outcome=JSON.parse(read(resultPath));break;}
  await sleep(100);
 }
 assert.ok(outcome,'Native startup/integration timed out; see startup log');
 assert.ok(outcome.ok,JSON.stringify(outcome));assert.ok(readyMs!==null,'Frontend did not report opened document');
 assert.ok(firstDocumentMs!==null&&firstDocumentMs<=readyMs,'First-document paint must precede full session readiness');
 if(mode==='integration'){
  assert.ok(outcome.steps.length>=58,'Integration and UI layout assertion set incomplete');
  const pdf=fs.readFileSync(path.join(fixtureDir,'native-smoke.pdf'));assert.equal(pdf.subarray(0,4).toString(),'%PDF');assert.ok(pdf.length>1000);
  assert.ok(fs.readFileSync(path.join(fixtureDir,'native-smoke.html'),'utf8').includes('QingYue native smoke'));
  assert.equal(fs.readFileSync(path.join(fixtureDir,'native-smoke-copy.md'),'utf8'),fs.readFileSync(fixture,'utf8'));
 }
 const measurement={runtime:'Tauri/WebView2',mode,startupReadyMs:readyMs,firstDocumentMs,exeBytes:fs.statSync(exe).size,memory:memory(),...outcome};
 fs.writeFileSync(report,JSON.stringify(measurement,null,2));console.log(JSON.stringify(measurement,null,2));
 }finally{
 const logText=read(log);console.log('=== Native startup log ===\n'+logText+'\n=== Native stdout/stderr ===\n'+nativeOutput);
 fs.writeFileSync(path.join(diagnostics,mode+'-startup.log'),logText+'\n'+nativeOutput);
 if(fs.existsSync(resultPath))fs.copyFileSync(resultPath,path.join(diagnostics,mode+'-report.json'));
 if(child.pid&&child.exitCode===null)try{execFileSync('taskkill',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore'});}catch{}
 try{fs.rmSync(temp,{recursive:true,force:true});}catch{}
 }})().catch(error=>{console.error(error);process.exitCode=1;});
