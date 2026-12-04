const { createServer }=require('node:http');
const { createInterface }=require('node:readline');
const { resolve }=require('node:path');
const { mkdir, readFile, readdir }=require('node:fs/promises');
const { createStudioAiTransport }=require(resolve(process.argv[2],'electron/studio-ai.cjs'));
const dataDir=resolve(process.argv[3]);
const largeCatalog=process.env.QY_LOOPBACK_LARGE_CATALOG==='1';
const model=largeCatalog?'sample-org/fixture-chat:free@rev-2':'sample-org/fixture-chat';
const seen=[];
const reply=(data)=>process.stdout.write(JSON.stringify(data)+'\n');
const event=payload=>'data: '+JSON.stringify(payload)+'\n\n';
const provider=createServer(async(req,res)=>{
 try{
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const body=chunks.length?JSON.parse(Buffer.concat(chunks)):null;
  const auth=req.headers.authorization==='Bearer fixture-key-do-not-persist';
  if(req.url==='/v1/models'&&req.method==='GET'){
    seen.push({path:req.url,method:req.method,auth,hasBody:!!body});
    res.setHeader('content-type','application/json');
    const extras=largeCatalog?Array.from({length:1200},(_,i)=>({id:'catalog/sample-'+String(i+1)})):[];
    return res.end(JSON.stringify({data:[...extras,{id:'sample-org/other'},{id:model},{id:model},{id:'bad id'}]}));
  }
  if(req.url!=='/v1/chat/completions'||req.method!=='POST'||body?.model!==model||!auth){
    res.writeHead(400,{'content-type':'application/json'});return res.end('{}');
  }
  if(!body.stream){
    seen.push({path:req.url,method:req.method,auth,probe:body.messages});
    res.setHeader('content-type','application/json');
    return res.end(JSON.stringify({choices:[{message:{content:'OK'},finish_reason:'stop'}]}));
  }
  if(body.messages[0]?.content.includes('聊天助手')){
    seen.push({path:req.url,method:req.method,auth,chat:body.messages.slice(1),tools:body.tools||null});
    res.writeHead(200,{'content-type':'text/event-stream'});
    return res.end(event({choices:[{delta:{content:'你好，普通聊天正常。'},finish_reason:'stop'}]})+'data: [DONE]\n\n');
  }
  const context=JSON.parse(body.messages[1].content);
  seen.push({path:req.url,method:req.method,auth,scope:context.scope,blocks:context.blocks,prompt:context.prompt,data:context.data,messages:body.messages.length});
  if(context.prompt==='修改当前段落，验证停止'){
    const report=seen.at(-1);report.connectionClosed=false;
    res.writeHead(200,{'content-type':'text/event-stream'});
    res.write(event({choices:[{delta:{content:'{"kind":"edit",'}}]}));
    const timer=setTimeout(()=>res.end(),15000);
    res.once('close',()=>{clearTimeout(timer);report.connectionClosed=true;});
    return;
  }
  const target=context.blocks[0].id;
  const change=context.data?{kind:'edit',summary:'已按原表绘图',operations:[{type:'insertChart',id:context.data.id,target,chart:'bar'}]}
    :{kind:'edit',summary:'已核对原稿',operations:[{type:'replace',target,text:'当前段落已完成回环验收。'}]};
  const content=JSON.stringify(change);
  res.writeHead(200,{'content-type':'text/event-stream'});
  const stream=Buffer.from(event({choices:[{delta:{content:content.slice(0,40)}}]})+
   event({choices:[{delta:{content:content.slice(40)},finish_reason:'stop'}]})+'data: [DONE]\n\n');
  const split=stream.indexOf(Buffer.from(context.data?'已按':'已核'));
  res.write(stream.subarray(0,split+1));setTimeout(()=>res.end(stream.subarray(split+1)),30);
 }catch(err){
  if(!res.headersSent)res.writeHead(500);res.end();
 }
});
(async()=>{
 await mkdir(dataDir,{recursive:true});
 const ai=createStudioAiTransport({getDataPath:()=>dataDir});
 await new Promise((ok,bad)=>{provider.once('error',bad);provider.listen(0,'127.0.0.1',ok);});
 reply({ready:true,url:'http://127.0.0.1:'+provider.address().port+'/v1'});
 const runs=new Map();
 const actions={
   list:()=>ai.listProfiles(),
   save:x=>ai.saveProfile(x),
   discover:x=>ai.discoverModels(x),
   test:x=>ai.testProfile(x),
   start:x=>{
     const state={phases:[],done:false};runs.set(x.requestId,state);
     void ai.run(x,d=>state.phases.push(d.phase)).then(result=>{state.result=result;},err=>{state.error=err.message;}).finally(()=>{state.done=true;});
     return x.requestId;
   },
   poll:id=>{const state=runs.get(id);if(!state)throw Error('unknown fixture request');if(state.done)runs.delete(id);return state;},
   cancel:x=>ai.cancel(x),
   seen:async()=>({requests:seen,persistedKey:(await Promise.all((await readdir(dataDir)).map(name=>readFile(resolve(dataDir,name),'utf8')))).some(x=>x.includes('fixture-key-do-not-persist'))})
 };
 const pipe=createInterface({input:process.stdin});
 for await(const line of pipe){
   try{const m=JSON.parse(line); if(!Object.hasOwn(actions,m.op))throw Error('unknown fixture operation');
     reply({ok:true,value:await actions[m.op](m.arg)});
   }catch(e){reply({ok:false,message:e.message});}
 }
 provider.close();provider.closeAllConnections?.();
})().catch(error=>{console.error(error);process.exitCode=1;});
