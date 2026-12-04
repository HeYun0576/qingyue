// Launch with the project's Electron runtime. Operates only on a disposable
// meeting document, using either no profile or a loopback-only profile.
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),assert=require('node:assert/strict');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'qingyue-references-'));
const doc=path.join(tmp,'reference-case.md'),two=path.join(tmp,'ambiguous-case.md');
const report=process.env.QINGYUE_SMOKE_REPORT||path.join(tmp,'report.json'),offline=process.env.QINGYUE_SMOKE_NO_PROFILE==='1';
const baseline=process.env.QINGYUE_SMOKE_BASELINE_ROOT;
const fileBase=baseline||path.resolve(__dirname,'..');
process.env.QINGYUE_EDITION='studio';process.env.QINGYUE_STUDIO_DEV_ROOT=tmp;
for(const k of ['VITE_DEV_SERVER_URL','PORTABLE_EXECUTABLE_DIR','PORTABLE_EXECUTABLE_FILE'])delete process.env[k];
const {draft}=require('../tests/studio-meeting-fixture.cjs');
const old=['需求确认','原型设计','功能开发','测试验收','发布归档'],names=['需求确认一','原型设计一','功能开发一','测试验收二','发布归档二'];
const flow='再帮我把那个流程图改成：'+names.join('、')+'。',line='你再帮我把33行的 “后续行动” 改成 “后续计划”。';
const direction='再帮我把那个流程图的布局调整为从左到右',code='把这个代码块改成输出二十';
const checks=[],calls=[];let stage='启动',run,finished=false;
const server=http.createServer(async(req,res)=>{
 try {
  assert.equal(req.url,'/v1/chat/completions');const chunks=[];for await(const c of req)chunks.push(c);
  const {messages}=JSON.parse(Buffer.concat(chunks).toString()),user=messages.at(-1).content;
  let ctx;try{ctx=JSON.parse(user);}catch{}
  const prompt=ctx?.prompt||user;
  calls.push({kind:ctx?'edit':'chat',scope:ctx?.scope,restriction:ctx?.restriction,blocks:ctx?.blocks?.length,prompt});
  let content;
  if(baseline&&!ctx)content='我无法直接修改文档。';
  else if(prompt===code&&ctx?.blocks?.length===1&&ctx.blocks[0].type==='display_code')
   content=JSON.stringify({kind:'edit',summary:'修改代码',operations:[{type:'replaceCode',target:ctx.blocks[0].id,language:'python',text:'print(20)'}]});
  else if(prompt===direction&&ctx?.restriction==='edit-flowchart'&&ctx.scope==='current'&&ctx.blocks.length===1&&ctx.blocks[0].component?.kind==='flow'&&ctx.catalog.length===0&&!ctx.canAppend&&!ctx.data)
   content=JSON.stringify({kind:'edit',summary:'从左到右',operations:[{type:'editComponent',target:ctx.blocks[0].id,commands:[{type:'set',id:'layout',field:'direction',value:'LR'}]}]});
  else throw Error('unexpected model request or scope');
  res.writeHead(200,{'content-type':'text/event-stream'});
  const frame=(delta,finish_reason)=>'data: '+JSON.stringify({choices:[{delta,finish_reason}]})+'\n\n';
  res.end(frame({content},null)+frame({},'stop')+'data: [DONE]\n\n');
 } catch(e){calls.push({error:e.message});res.writeHead(400);res.end();}
});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn)=>{for(let i=0;i<170;i++){if(await fn())return;await wait(100);}throw Error('Timed out: '+stage);};
const turn='document.querySelector(".studio-ai-turn:last-of-type")';
async function finish(ok,error){
 if(finished)return;finished=true;let ui;
 if(!ok&&run)try{ui=await run('({turn:'+turn+'?.textContent?.slice(-850),hint:document.querySelector("[data-ai-target]")?.textContent,graphs:document.querySelectorAll("#preview .mermaid-diagram svg").length,mermaid:document.querySelectorAll("#preview .mermaid-diagram").length,sendDisabled:document.querySelector("[data-ai-send]")?.disabled,turns:document.querySelectorAll(".studio-ai-turn").length})');}catch{}
 const r={ok,baseline:!!baseline,noProfile:offline,stage,checks,calls,externalModelUsed:false,...(error?{error,ui}:{})};
 fs.writeFileSync(report,JSON.stringify(r,null,2));console.log(JSON.stringify(r));server.close();app.exit(ok?0:1);
}
(async()=>{
 const {renderDemoMeeting}=await import('../electron/ai-meeting.mjs');
 const mt=renderDemoMeeting({...draft,steps:old}),md=mt.markdown+'\n\n~~~python\nprint(10)\n~~~\n';
 const headingLine=md.split('\n').findIndex(x=>x==='## 后续行动')+1;
 assert.ok(headingLine<=33&&headingLine>0);
 const original='\n'.repeat(33-headingLine)+md;assert.equal(original.split('\n')[32],'## 后续行动');
 const crlf=s=>s.replaceAll('\n','\r\n');fs.writeFileSync(doc,crlf(original));
 const twin=original+'\n## 另一个执行流程\n\n~~~mermaid\n'+mt.flow+'\n~~~\n';fs.writeFileSync(two,crlf(twin));
 await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
 app.on('browser-window-created',(_,w)=>{w.setSkipTaskbar(true);w.webContents.setBackgroundThrottling(false);w.once('ready-to-show',()=>w.hide());});
 process.argv.splice(1,process.argv.length-1,doc);
 require(path.join(fileBase,'electron','main.cjs'));await app.whenReady();
 let win;await until(()=>!!(win=BrowserWindow.getAllWindows()[0]));run=s=>win.webContents.executeJavaScript(s);
 await until(()=>run('document.querySelector("#preview")?.textContent.includes("后续行动")'));
 const click=async expr=>{await until(()=>run('!!('+expr+')'));await run('('+expr+').click()');};
 await click('document.querySelector(".view-tab[data-mode=preview]")');
 await until(()=>run('document.querySelectorAll("#preview .qy-chart-canvas svg").length===2&&document.querySelectorAll("#preview .mermaid-diagram svg").length===1'));
 if(!offline)await run('window.qingyue.studioAiSaveProfile('+JSON.stringify({mode:'local',name:'reference-fixture',baseUrl:'http://127.0.0.1:'+server.address().port+'/v1',model:'test'})+')');
 const openAi=async()=>{if(!await run('!!document.querySelector("[data-ai-prompt]")'))await click('document.querySelector("[data-studio-module=ai]")');await until(()=>run('!!document.querySelector("[data-ai-prompt]")'));};
 await openAi();
 const send=async (command,expectUndo=true)=>{
  const count=await run('document.querySelectorAll(".studio-ai-turn").length');
  const hint=await run('(()=>{const el=document.querySelector("[data-ai-prompt]");el.value='+JSON.stringify(command)+';el.dispatchEvent(new Event("input",{bubbles:true}));return document.querySelector("[data-ai-target]").textContent;})()');
  await until(()=>run('!document.querySelector("[data-ai-send]").disabled'));
  await click('document.querySelector("[data-ai-send]")');
  await until(()=>run('document.querySelectorAll(".studio-ai-turn").length>'+count+'&&["complete","error"].includes('+turn+'?.dataset.status)'));
  const outcome=await run('('+turn+')?.textContent');
  if(expectUndo)assert.ok(outcome.includes('撤销本次'),hint+' / '+outcome.slice(-700));
  return {hint,outcome};
 };
 const save=async(expected,file=doc)=>{await click('document.querySelector("#save-button")');await until(()=>fs.readFileSync(file,'utf8')===crlf(expected));};
 const clickCode=()=>click('Array.from(document.querySelectorAll("#preview pre code")).find(e=>e.textContent.includes("print("))');
 const undo=()=>click('Array.from('+turn+'.querySelectorAll("button")).find(e=>e.textContent==="撤销本次")');
 let before=original;
 if(!offline){
  stage='preceding successful code edit';await clickCode();await send(code);before=original.replace('print(10)','print(20)');await save(before);checks.push(stage);
 } else await clickCode();
 if(baseline){
  for(const cmd of [flow,line]){stage='dev-200 reproduces plain chat';await send(cmd,false);assert.equal(calls.at(-1).kind,'chat');assert.equal(calls.at(-1).prompt,cmd);}
  await save(before);checks.push(stage);await finish(true);return;
 }
 const graphSource=old.reduce((s,n,i)=>s.replace('"'+n+'"','"'+names[i]+'"'),mt.flow);
 const afterFlow=before.replace(mt.flow,graphSource),afterBoth=afterFlow.replace('## 后续行动','## 后续计划');
 stage='five node labels edited without preselecting the flowchart';await send(flow);
 await until(()=>run(JSON.stringify(names)+'.every(n=>document.querySelector("#preview .mermaid-diagram svg")?.textContent.includes(n))'));
 await save(afterFlow);checks.push(stage);
 stage='exact line 33 title persisted; other Markdown and CRLF unchanged';await send(line);await save(afterBoth);
 await until(()=>run('Array.from(document.querySelectorAll("#preview h2")).some(e=>e.textContent.includes("后续计划"))'));checks.push(stage);
 stage='undo heading while preserving renamed flow';await undo();await save(afterFlow);checks.push(stage);
 stage='wrong original text on addressed line does not edit or call a model';
 const refused=await send(line.replace('“后续行动”','“并不存在”'),false);assert.ok(!refused.outcome.includes('撤销本次'));await save(afterFlow);checks.push(stage);
 assert.equal(calls.length,offline?0:1);
 if(!offline){stage='general graph command sends only the resolved flow to the model';await send(direction);await save(afterFlow.replace('flowchart TD','flowchart LR'));checks.push(stage);}
 stage='ambiguous reference leaves both diagrams untouched';
 app.emit('second-instance',{},[two],'',{});await until(()=>run('document.querySelector("#preview")?.textContent.includes("另一个执行流程")'));
 await click('document.querySelector(".view-tab[data-mode=preview]")');await openAi();await until(()=>run('document.querySelectorAll("#preview .mermaid-diagram").length===2&&!document.querySelector(".studio-ai-turn")'));
 const prior=calls.length,amb=await send(flow,false);assert.ok(!amb.outcome.includes('撤销本次'));assert.match(amb.outcome,/2 张流程图/);assert.match(amb.outcome,/请点击|点选|选择|点中/);await save(twin,two);assert.equal(calls.length,prior);checks.push(stage);
 stage='clicking the second flow disambiguates without changing the first';
 await run('document.querySelectorAll("#preview .mermaid-diagram")[1].scrollIntoView()');
 await until(()=>run('!!document.querySelectorAll("#preview .mermaid-diagram")[1]?.querySelector("svg")'));
 await run('document.querySelectorAll("#preview .mermaid-diagram")[1].querySelector("svg").dispatchEvent(new MouseEvent("click",{bubbles:true,button:0}))');
 await send(flow);const at=twin.lastIndexOf(mt.flow);await save(twin.slice(0,at)+graphSource+twin.slice(at+mt.flow.length),two);
 assert.equal(calls.length,prior);checks.push(stage);
 await finish(true);
})().catch(e=>finish(false,String(e.message).slice(0,1000)));
setTimeout(()=>finish(false,'Global timeout'),150000).unref();
