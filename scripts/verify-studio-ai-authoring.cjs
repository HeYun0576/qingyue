// Run using the development Electron runtime, not node. No accounts, working
// documents, OS settings or external model endpoints are used by this test.
const { app, BrowserWindow } = require('electron');
const { mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const isolated=mkdtempSync(join(tmpdir(),'qingyue-ai-authoring-'));
process.env.QINGYUE_STUDIO_DEV_ROOT=isolated;
process.env.QINGYUE_EDITION='studio';
for(const key of ['VITE_DEV_SERVER_URL','PORTABLE_EXECUTABLE_DIR','PORTABLE_EXECUTABLE_FILE'])delete process.env[key];
const calls=[],checks=[];
const report=process.env.QINGYUE_SMOKE_REPORT||join(isolated,'result.json');
let done=false,stage='boot',run;
const base='允许修改的开头',fixed='只改了第一段',neighbor='保持不动的邻居';
const initial='创建两段文字、一个 Python 代码块、一个接单到复核的流程图和一个柱状图，销量为一月:10、二月:20';
const code='把这个代码块改成输出二十';
const prose='把这段改写得更简洁';
const chart='把这个柱状图改成折线图';
const modifyChart='把图表标题改成月度订单，把一月的数值改为15';
const modifyFlow='把流程图里复核节点的文字改成二次复核';
const stale='把这段的文字改成过期结果';let delayed;
const server=http.createServer(async(req,res)=>{
  try {
    assert.equal(req.url,'/v1/chat/completions');
    const pieces=[];for await (const piece of req)pieces.push(piece);
    const {messages}=JSON.parse(Buffer.concat(pieces));
    const user=messages.at(-1);
    assert.equal(user.role,'user');
    const respond=value=>{
      const content=JSON.stringify(value);
      res.writeHead(200,{'content-type':'text/event-stream'});
      const frame=(delta,reason)=>'data: '+JSON.stringify({choices:[{delta,finish_reason:reason}]})+'\n\n';
      res.end(frame({content},null)+frame({},'stop')+'data: [DONE]\n\n');
    };
    if(!user.content.startsWith('{')){
      // Intent gets just these two messages and exactly the current user text.
      const expected=[initial,code,prose,chart,modifyChart,modifyFlow,stale];
      assert.ok(expected.includes(user.content));
      assert.deepEqual(messages.map(m=>m.role),['system','user']);
      assert.match(messages[0].content,/这一步只看到用户本轮的话/);
      const prompt=user.content;
      calls.push({phase:'intent',prompt});
      return respond({kind:'edit',action:prompt===initial?'create':'modify',target:{kind:prompt===initial?'document':'selected'}});
    }
    const ctx=JSON.parse(user.content), {blocks,scope,prompt}=ctx;
    calls.push({phase:'context',prompt,scope,types:blocks.map(b=>b.type)});
    let operations;
    if(prompt===initial){
      assert.equal(ctx.canAppend,true);assert.equal(ctx.restriction,'create-content');assert.equal(scope,'document');assert.deepEqual(blocks,[]);
      assert.equal(calls.at(-2)?.phase,'intent');
      operations=[{type:'append',text:base+'。\n\n'+neighbor+'。'},{type:'insertCode',language:'python',text:'print(10)'},{type:'insertChartFromPrompt',chart:'bar',title:'销量',columns:['月份','销量'],rows:[['一月',10],['二月',20]]},{type:'insertFlowchart',nodes:[{id:'A',label:'接单'},{id:'B',label:'复核'}],edges:[{from:'A',to:'B'}]}];
    } else {
      assert.equal(scope,'current');assert.equal(blocks.length,1);
      const [b]=blocks;
      if(prompt===code){assert.equal(b.type,'display_code');assert.match(b.text,/print\(10\)/);operations=[{type:'replaceCode',target:b.id,language:'python',text:'print(20)'}];}
      else if(prompt===prose){assert.ok(b.text.includes(base));operations=[{type:'replace',target:b.id,text:fixed+'。'}];}
      else if(prompt===chart){assert.equal(b.chartType,'bar');assert.equal(b.component.kind,'data');operations=[{type:'changeChartType',target:b.id,chart:'line'}];}
      else if(prompt===modifyChart){
        assert.equal(b.chartType,'line');
        const title=b.component.objects.find(o=>o.fields.some(f=>f.key==='text'&&f.value==='销量'));
        const point=b.component.objects.find(o=>o.label.includes('一月')&&o.fields.some(f=>f.key==='value'&&f.value==='10'));
        assert.ok(title&&point,'no editable original chart title/value');
        operations=[{type:'editComponent',target:b.id,commands:[{type:'set',id:title.id,field:'text',value:'月度订单'},{type:'set',id:point.id,field:'value',value:'15'}]}];
      } else if(prompt===modifyFlow){
        assert.equal(b.component.kind,'flow');
        const node=b.component.objects.find(o=>o.fields.some(f=>f.key==='label'&&f.value==='复核'));
        operations=[{type:'editComponent',target:b.id,commands:[{type:'set',id:node.id,field:'label',value:'二次复核'}]}];
      } else if(prompt===stale){
        assert.ok(b.text.includes(base));await new Promise(resolve=>{delayed=resolve;});
        operations=[{type:'replace',target:b.id,text:'过期结果不应入文'}];
      }
      else throw Error('Unexpected editing request');
    }
    respond({kind:'edit',summary:'隔离回归用例',operations});
  } catch(e){calls.push({fixtureError:e.message});res.writeHead(400);res.end();}
});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){for(let i=0;i<160;i++){if(await fn())return;await wait(100);}throw Error('Timed out: '+stage);}
async function finish(ok,error){
  if(done)return;done=true;
  let ui;try{if(!ok&&run)ui=await run('document.querySelector(".studio-ai-turn:last-of-type")?.textContent?.slice(-1400)');}catch{}
  const result={ok,stage,checks,calls,...(error?{error:String(error),ui}:{}),externalModelUsed:false};
  writeFileSync(report,JSON.stringify(result,null,2));console.log(JSON.stringify(result));server.close();app.exit(ok?0:1);
}
(async()=>{
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  app.on('browser-window-created',(_e,w)=>{w.setSkipTaskbar(true);w.webContents.setBackgroundThrottling(false);w.once('ready-to-show',()=>w.hide());});
  require('../electron/main.cjs');
  await app.whenReady();
  let win;await until(()=>!!(win=BrowserWindow.getAllWindows()[0]));
  run=s=>win.webContents.executeJavaScript(s);
  await until(()=>run('document.querySelector(".app-shell")?.dataset.ready==="true"'));
  const profile={mode:'local',name:'AI authoring fixture',baseUrl:'http://127.0.0.1:'+server.address().port+'/v1',model:'fixture'};
  await run('window.qingyue.studioAiSaveProfile('+JSON.stringify(profile)+')');
  await run('document.querySelector("#empty-new").click()');
  await until(()=>run('document.querySelector("#preview")?.dataset.studioVisualReady==="true"'));
  await run('document.querySelector("[data-studio-module=ai]").click()');
  await until(()=>run('!!document.querySelector("[data-ai-prompt]")'));
  const send=async text=>{
    const count=await run('document.querySelectorAll(".studio-ai-turn").length');
    await run('(()=>{const el=document.querySelector("[data-ai-prompt]");el.value='+JSON.stringify(text)+';el.dispatchEvent(new Event("input",{bubbles:true}));})()');
    await until(()=>run('!document.querySelector("[data-ai-send]").disabled'));
    await run('document.querySelector("[data-ai-send]").click()');
    await until(async()=>{
      const result=await run('(()=>{const ts=document.querySelectorAll(".studio-ai-turn");return {count:ts.length,status:ts[ts.length-1]?.dataset.status}})()');
      if(result.count<=count)return false;
      if(result.status==='error')throw Error('Studio rejected the operation');
      return result.status==='complete';
    });
  };
  const click=async expr=>{await until(()=>run('!!('+expr+')'));await run('('+expr+').dispatchEvent(new MouseEvent("click",{bubbles:true,button:0}))');};
  const codeText=t=>'[...document.querySelectorAll("#preview pre code")].some(el=>el.textContent.trim()==='+JSON.stringify(t)+')';
  const paragraph=t=>'[...document.querySelectorAll("#preview p")].find(el=>el.textContent.includes('+JSON.stringify(t)+'))';
  stage='ordinary mixed draft';await send(initial);await until(()=>run(codeText('print(10)')+'&&!!document.querySelector("#preview .qy-chart-canvas svg")&&!!('+paragraph(neighbor)+')'));checks.push(stage);
  stage='clicked code edits in place';await click('document.querySelector("#preview pre code")');await send(code);await until(()=>run(codeText('print(20)')));checks.push(stage);
  stage='reading preview: new selection beats previous code target';await click('document.querySelector(".view-tab[data-mode=preview]")');await click(paragraph(base));await send(prose);await until(()=>run('!!('+paragraph(fixed)+')&&!!('+paragraph(neighbor)+')&&'+codeText('print(20)')));checks.push(stage);
  stage='undo only the latest turn';await click('[...document.querySelector(".studio-ai-turn:last-of-type").querySelectorAll("button")].find(b=>b.textContent==="撤销本次")');await until(()=>run('!!('+paragraph(base)+')&&!!('+paragraph(neighbor)+')&&'+codeText('print(20)')));checks.push(stage);
  stage='split preview: edit selected chart in place';await click('document.querySelector(".view-tab[data-mode=split]")');await click('document.querySelector("#preview .qy-chart-canvas svg")');await send(chart);await until(()=>run('document.querySelectorAll("#preview .qy-chart-canvas svg").length===1&&'+codeText('print(20)')));checks.push(stage);
  stage='change chart title and data';await click('document.querySelector("#preview .qy-chart-canvas svg")');await send(modifyChart);await until(()=>run('document.querySelector("#preview .qy-chart-canvas svg")?.textContent.includes("月度订单")'));checks.push(stage);
  stage='edit a node of the generated flowchart';await click('document.querySelector("#preview .mermaid-diagram svg")');await send(modifyFlow);await until(()=>run('document.querySelector("#preview .mermaid-diagram svg")?.textContent.includes("二次复核")'));checks.push(stage);
  stage='discard late result after selection changes';await click(paragraph(base));
  const late=send(stale).then(()=>false,()=>true);await until(()=>!!delayed);await click(paragraph(neighbor));delayed();
  assert.equal(await late,true);assert.ok(await run('!!('+paragraph(base)+')&&!!('+paragraph(neighbor)+')&&!document.querySelector("#preview").textContent.includes("过期结果不应入文")'));checks.push(stage);
  assert.ok(!calls.some(c=>c.fixtureError));
  assert.equal(calls.filter(c=>c.phase==='intent'&&c.prompt===initial).length,1);
  for(const required of [initial,code,prose,chart,modifyChart,stale]){
    assert.equal(calls.filter(c=>c.phase==='context'&&c.prompt===required).length,1,required);
  }
  // A deterministic flow label replacement may be completed locally.
  assert.ok(calls.filter(c=>c.phase==='context'&&c.prompt===modifyFlow).length<=1);
  await finish(true);
})().catch(e=>finish(false,e.message));
setTimeout(()=>finish(false,'Global timeout'),110000).unref();
