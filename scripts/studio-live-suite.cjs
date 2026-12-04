// Explicit, bounded native QA. One original-profile *model transport* handles
// the normal Windows credential store, isolated Studio windows edit only the
// synthetic files created here. The child pipes carry no credential material.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {spawn}=require('node:child_process'),{app,BrowserWindow,safeStorage,session}=require('electron');
const root=path.resolve(__dirname,'..'),worker=process.env.QY_LIVE_WORKER==='1',sleep=ms=>new Promise(r=>setTimeout(r,ms));
const appRoot=path.resolve(process.env.QY_LIVE_APP_ROOT||root);
const write=(p,v)=>{const n=p+'.part';fs.writeFileSync(n,JSON.stringify(v));fs.renameSync(n,p);},read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
async function until(f,ms=18000){const stop=Date.now()+ms;do {const v=await f();if(v)return v;await sleep(100);}while(Date.now()<stop);throw Error('等待 Studio 界面或文件状态超时');}
const {catalog}=require('./studio-live-catalog.cjs');
function scrub(s){return String(s||'').replace(/(?:sk-|Bearer\s+)[^\s]+/gi,'[已隐藏]').slice(0,700);}
async function parent(){
 const data=process.env.QINGYUE_LIVE_PROFILE_DATA,dest=process.env.QINGYUE_LIVE_REPORT;
 if(!path.isAbsolute(data||'')||!path.isAbsolute(dest||''))throw Error('必须显式选择原生模型配置和验收记录文件');
 if(fs.existsSync(dest))throw Error('报告文件已存在');
 app.setAppUserModelId('com.local.qingyue.studio');app.setPath('userData',data);
 await app.whenReady();
 const real=require('./studio-live-connection.cjs').openConfiguredConnection(appRoot,data,{safeStorage,session});
 const profile=await real.select(),safe={id:profile.id,mode:profile.mode,model:profile.model,name:profile.name,baseUrl:profile.baseUrl,hasKey:true,keyStorage:'secure'};
 const all=await catalog(process.env.QY_LIVE_GROUP||'edits'),ids=(process.env.QY_LIVE_ONLY||'').split(',').filter(Boolean);
 const items=ids.length?ids.map(id=>{const f=all.find(c=>c.id===id);if(!f)throw Error('Unknown synthetic fixture: '+id);return f;}):all;
 if(new Set(items.map(f=>f.id)).size!==items.length||items.length>65)throw Error('无效的用例集合');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qingyue-live-suite-'));
 const report={model:profile.model,provider:new URL(profile.baseUrl).hostname,started:new Date().toISOString(),cases:items.map(f=>({id:f.id,prompt:f.prompt,expected:f.expected,status:'pending',calls:[]}))};
 const save=()=>write(dest,report);save();
 const groups=Array.from({length:Math.min(3,items.length)},()=>[]);items.forEach((f,i)=>groups[i%groups.length].push(f));
 await Promise.all(groups.map(async(group,index)=>{
  const lane=path.join(dir,'lane'+index);fs.mkdirSync(lane);write(path.join(lane,'input.json'),{ids:group.map(x=>x.id),profile:safe});
  const child=spawn(process.execPath,[__filename],{windowsHide:true,stdio:'ignore',env:{...process.env,QY_LIVE_WORKER:'1',QY_LIVE_LANE:lane,QINGYUE_LIVE_PROFILE_DATA:'',QINGYUE_LIVE_PROBE:'',QINGYUE_LIVE_REPORT:''}});
  let ended=false,served=0;child.on('exit',()=>{ended=true;});child.on('error',()=>{ended=true;});
  const map=new Map(group.map(f=>[f.id,f])),deadline=Date.now()+Math.max(150000,group.length*150000);
  try{while(!ended&&Date.now()<deadline){
   for(const file of fs.readdirSync(lane).filter(n=>/^req-[a-f\d-]{36}\.json$/i.test(n))){
    const job=read(path.join(lane,file));fs.unlinkSync(path.join(lane,file));
    let reply;try{
     const fx=map.get(job.caseId),p=job.payload,asked=p.intent?.prompt??p.context?.prompt??p.chat?.prompt??p.meeting?.prompt;
     if(!fx||asked!==fx.prompt||p.profileId!==profile.id||++served>group.length*4)throw Error('用例超出本轮授权，不调用模型');
     const phase=p.intent?'intent':p.context?'edit':p.chat?'chat':'meeting',record=report.cases.find(c=>c.id===fx.id);
     const event={phase,blocks:p.context?.blocks?.length,restriction:p.context?.restriction};record.calls.push(event);record.status='running';save();
     const result=await real.run(p);event.result=result?.kind??'text';event.target=result?.target;event.operations=result?.operations?.map(x=>x.type);
     if(fx.expected==='identity')event.identityVerified=phase==='chat'&&fx.answerOk(result)||phase==='intent'&&['chat','answer'].includes(result?.kind)&&fx.answerOk(result?.message);
     if(fx&&result?.kind==='edit')event.syntheticPlan=result.operations;
     if(result?.message)event.message=scrub(result.message);
     reply={result};
    }catch(e){reply={error:scrub(e.message)};}
    write(path.join(lane,file.replace('req-','res-')),reply);
   }
   for(const f of group){const file=path.join(lane,f.id+'.result');const row=report.cases.find(c=>c.id===f.id);
    if(fs.existsSync(file)&&!['pass','local-only','safe-no-write','fail'].includes(row.status)){Object.assign(row,read(file));if(row.status==='pass'&&!row.calls.some(c=>c.phase==='edit'&&c.result==='edit'))row.status='local-only';save();}}
   await sleep(100);
  }}finally{if(!ended)child.kill();}
  for(const f of group){const row=report.cases.find(c=>c.id===f.id),file=path.join(lane,f.id+'.result');
   if(fs.existsSync(file))Object.assign(row,read(file));else{row.status='fail';const fatal=path.join(lane,'fatal.json');row.error=fs.existsSync(fatal)?read(fatal).error:'隔离窗口提前结束或超时';}
   if(row.status==='pass'&&!row.calls.some(c=>c.phase==='edit'&&c.result==='edit'))row.status='local-only';
   if(f.expected==='identity'&&row.status==='safe-no-write'&&!require('../tests/studio-authoring-fixtures.cjs').identityCallProof(f.mode,row.calls)){row.status='fail';row.error='身份用例没有收到所选模型的正确身份回复，或发生不应有的文档调用';}}
  save();
 }));
 report.finished=new Date().toISOString();save();real.cancelAll();return report.cases.every(c=>['pass','safe-no-write'].includes(c.status));
}
async function child(){
 const lane=process.env.QY_LIVE_LANE,{ids,profile}=read(path.join(lane,'input.json'));
 const fixtures=await catalog(process.env.QY_LIVE_GROUP||'edits'),chosen=ids.map(i=>fixtures.find(f=>f.id===i));const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'qingyue-native-docs-'));
 process.env.QINGYUE_EDITION='studio';process.env.QINGYUE_STUDIO_DEV_ROOT=tmp;
 for(const key of ['VITE_DEV_SERVER_URL','PORTABLE_EXECUTABLE_DIR','PORTABLE_EXECUTABLE_FILE'])delete process.env[key];
 const doc=f=>path.join(tmp,f.id+'.md');for(const f of chosen)fs.writeFileSync(doc(f),f.markdown);
 let current=chosen[0];process.argv.splice(1,process.argv.length-1,doc(current));
 // Test-only adapter moves the existing IPC request to the official transport
 // process; it cannot invent a provider result or persist/update a profile.
 const ai=require(path.join(appRoot,'electron','studio-ai.cjs'));
 ai.createStudioAiTransport=()=>({listProfiles:async()=>[profile],cancelAll:()=>{},cancel:()=>false,run:async(p,progress)=>{
   const id=crypto.randomUUID(),file=path.join(lane,'res-'+id+'.json');
   write(path.join(lane,'req-'+id+'.json'),{caseId:current.id,payload:p});
   progress?.({requestId:p.requestId,phase:'connecting'});
   const r=await until(()=>fs.existsSync(file)&&read(file),155000);if(r.error)throw Error(r.error);return r.result;
 }});
 app.on('browser-window-created',(_,w)=>{w.setSkipTaskbar(true);w.webContents.setBackgroundThrottling(false);w.once('ready-to-show',()=>w.hide());});
 require(path.join(appRoot,'electron','main.cjs'));await app.whenReady();const win=await until(()=>BrowserWindow.getAllWindows()[0]),run=s=>win.webContents.executeJavaScript(s),turn='document.querySelector(".studio-ai-turn:last-of-type")';
 for(let i=0;i<chosen.length;i++){current=chosen[i];const f=current;let stage='打开';
  try{
   if(i)app.emit('second-instance',{},[doc(f)],'',{});
   await until(()=>run('document.title.includes('+JSON.stringify(f.id+'.md')+')||Array.from(document.querySelectorAll(".tab.active, .doc-tab.active, [aria-selected=true]")).some(e=>e.textContent.includes('+JSON.stringify(f.id+'.md')+'))'));
   await until(()=>run('!!document.querySelector(".app-shell[data-ready=true]")'));
   if(!await run('!!document.querySelector("[data-ai-prompt]")'))await run('document.querySelector("[data-studio-module=ai]").click()');
   await until(()=>run('!!document.querySelector("[data-ai-prompt]")&&!document.querySelector(".studio-ai-turn")'));
   stage='设置对话模式并发送';
   await run('(()=>{const el=document.querySelector("[data-ai-intent]");el.value='+JSON.stringify(f.mode||'auto')+';el.dispatchEvent(new Event("change",{bubbles:true}))})()');
   const hint=await run('(()=>{const el=document.querySelector("[data-ai-prompt]");el.value='+JSON.stringify(f.prompt)+';el.dispatchEvent(new Event("input",{bubbles:true}));return document.querySelector("[data-ai-target]")?.textContent})()');
   await until(()=>run('!document.querySelector("[data-ai-send]").disabled'));await run('document.querySelector("[data-ai-send]").click()');
   stage='等待真实模型或本地判定';await until(()=>run('["error","complete"].includes('+turn+'?.dataset.status)'),210000);
   const receipt=await run(turn+'?.textContent??""');
   if(f.expected==='identity'){
    const answer=await run(turn+'?.querySelector(".studio-ai-reply .studio-ai-result")?.textContent??""');
    if(await run(turn+'?.dataset.status')!=='complete'||!f.answerOk(answer)||receipt.includes('撤销本次'))throw Error('助手实际显示的身份答复不符：'+scrub(answer));
    await run('document.querySelector("#save-button").click()');await sleep(500);if(fs.readFileSync(doc(f),'utf8')!==f.markdown)throw Error('聊天身份用例发生写入');
    write(path.join(lane,f.id+'.result'),{status:'safe-no-write',diskVerified:true,identityDisplayed:true,assistantReply:scrub(answer)});continue;
   }
   if(f.expected==='no-write'){
    if(receipt.includes('撤销本次'))throw Error('不确定目标或仅讨论的请求被写入');
    if(await run(turn+'?.dataset.status')!=='complete'||(f.id==='ambiguous'&&!/补充|无法确定|无法唯一|不明确|哪一|哪张/.test(receipt)))throw Error('未完成预期的澄清或讨论：'+receipt.slice(-250));
    await run('document.querySelector("#save-button").click()');await sleep(500);
    if(fs.readFileSync(doc(f),'utf8')!==f.markdown)throw Error('不应改动的文件发生变化');
    write(path.join(lane,f.id+'.result'),{status:'safe-no-write',diskVerified:true,receipt:scrub(receipt.slice(-300))});continue;
   }
   if(!receipt.includes('撤销本次'))throw Error(receipt.slice(-600));
   stage='保存并核对原件';await run('document.querySelector("#save-button").click()');await until(()=>fs.readFileSync(doc(f),'utf8')!==f.markdown,6000);
   const landed=fs.readFileSync(doc(f),'utf8');f.verify(f.markdown,landed);
   let reparsed;if(f.verifyStructure){stage='用交付版重新打开已保存的图表结构';await f.verifyStructure(landed,appRoot);reparsed=true;}
   let rendered;
   if(f.renderedLabel||f.renderedLabels){
    stage='核对图形实际渲染';await run('document.querySelector(".view-tab[data-mode=preview]")?.click()');
    const labels=JSON.stringify((f.renderedLabels||[f.renderedLabel]).map(label=>label.replace(/\s+/gu,'')));
    await until(()=>run('Array.from(document.querySelectorAll("#preview .mermaid-diagram svg")).some(svg=>{const t=Array.from(svg.querySelectorAll("text,foreignObject")).filter(e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0).map(e=>e.textContent).join("").replace(/\\s+/gu,"");return '+labels+'.every(s=>t.includes(s))})'),18000);rendered=true;
   }
   write(path.join(lane,f.id+'.result'),{status:'pass',diskVerified:true,rendered,reparsed,hint:scrub(hint)});
  }catch(e){
   const row={status:'fail',stage,error:scrub(e.message)};
   if(f.checkAtomicFailure&&stage==='等待真实模型或本地判定'){
    // Saving the isolated fixture makes a partial in-memory transaction observable.
    try{await run('document.querySelector("#save-button").click()');await sleep(650);
     row.unchangedAfterFailure=fs.readFileSync(doc(f),'utf8')===f.markdown;
    }catch{row.unchangedAfterFailure=null;}
   }
   write(path.join(lane,f.id+'.result'),row);
  }
 }
 return true;
}
(worker?child():parent()).then(ok=>app.exit(ok?0:1)).catch(e=>{if(worker)write(path.join(process.env.QY_LIVE_LANE,'fatal.json'),{error:scrub(e.message)});else if(process.env.QINGYUE_LIVE_REPORT&&!fs.existsSync(process.env.QINGYUE_LIVE_REPORT))write(process.env.QINGYUE_LIVE_REPORT,{error:scrub(e.message)});app.exit(1);});
