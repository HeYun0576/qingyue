const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createStudioAiTransport}=require('../electron/studio-ai.cjs');
const {request,draft}=require('./studio-meeting-fixture.cjs');
test('OpenAI meeting budget compatibility and sanitized upstream parameter diagnostics',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'qy-openai-contract-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const seen=[];let fault=false;
 const api=createStudioAiTransport({getDataPath:()=>dir,resolveRoute:async(_,url)=>async init=>{
  const body=JSON.parse(init.body);
  seen.push(body);
  if(fault)return Response.json({error:{code:'unsupported_parameter',param:'max_completion_tokens',message:'uncensored-echo-test-secret'}},{status:400});
  if(url.hostname==='api.openai.com'&&Object.hasOwn(body,'max_tokens'))return Response.json({error:{code:'unsupported_parameter',param:'max_tokens'}},{status:400});
  return Response.json({choices:[{message:{content:body.messages[1].content===request?JSON.stringify(draft):'你好'},finish_reason:'stop'}]});
 }});
 const opts={name:'fixture',mode:'cloud',model:'gpt-6.1-sol',apiKey:'synthetic-only'};
 const {id}=await api.saveProfile({...opts,baseUrl:'https://api.openai.com/v1'});
 const {id:compat}=await api.saveProfile({...opts,baseUrl:'https://api-inference.modelscope.cn/v1'});
 assert.equal(await api.run({profileId:id,requestId:'plain-chat-400',chat:{prompt:'你好',history:[]}}),'你好');
 const run=profileId=>api.run({profileId,requestId:'meeting-contract',meeting:{prompt:request}});
 assert.deepEqual(await run(id),draft);
 assert.deepEqual(await run(compat),draft);
 assert.deepEqual(seen.map(b=>[b.max_tokens,b.max_completion_tokens]),[[undefined,undefined],[undefined,6000],[6000,undefined]]);
 fault=true;
 await assert.rejects(run(id),e=>e.message.includes('max_completion_tokens')&&!e.message.includes('uncensored-echo-test-secret'));
 assert.equal(seen.length,4);
});