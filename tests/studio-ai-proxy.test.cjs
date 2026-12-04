const test=require('node:test');
const assert=require('node:assert/strict');
const {createStudioAiProxy,createElectronAiProxy,readSystemProxy}=require('../electron/studio-ai-proxy.cjs');
const model=new URL('https://api.openai.com/v1/models');
const cloud={mode:'cloud'};
test('reads Windows/Chromium proxy choices without silently accepting a DIRECT fallback',()=>{
 assert.equal(readSystemProxy('PROXY 127.0.0.1:7897; DIRECT'),'http://127.0.0.1:7897');
 assert.equal(readSystemProxy('HTTPS proxy.example:443'),'https://proxy.example:443');
 assert.equal(readSystemProxy('SOCKS5 [::1]:1080'),'socks5://[::1]:1080');
 assert.equal(readSystemProxy('DIRECT'),null);
 assert.throws(()=>readSystemProxy('not supported'),/未切换为直连/);
});
test('legacy manual/direct settings cannot override the current OS routing',async()=>{
 const routes=[];let calls=0;
 const resolve=createStudioAiProxy({resolveProxy:async()=>{calls++;return 'PROXY 127.0.0.1:7897; DIRECT';},fetchThrough:(r,u)=>{routes.push([r,u]);return new Response('ok');}});
 const signal=new AbortController().signal;
 assert.equal(await resolve({mode:'local'},model,signal),null);
 for(const proxy of ['direct','http://127.0.0.1:8765',undefined]){
  const op=await resolve({...cloud,proxy},model,signal);
  assert.equal(await (await op({})).text(),'ok');
 }
 assert.equal(calls,3);
 assert.deepEqual(routes,Array.from({length:3},()=>['http://127.0.0.1:7897',model.href]));
 await assert.rejects(resolve(cloud,new URL('https://custom.example/v1/models'),signal),/自定义服务/);
});
test('creates an isolated Electron route, applies the effective proxy, never sends cookies or follows redirects',async()=>{
 let configured, opts, endpoint,calls=0;
 const resolve=createElectronAiProxy({
  defaultSession:{resolveProxy:async()=> 'PROXY 127.0.0.1:7897; DIRECT'},
  fromPartition(part,policy){
   calls++;assert.ok(!part.startsWith('persist:'));assert.equal(policy.cache,false);
   return {setProxy:async x=>{configured=x;},fetch:async(u,o)=>{endpoint=u;opts=o;return new Response(null,{status:401});}};
  }
 });
 const signal=new AbortController().signal;
 for(let i=0;i<2;i++)assert.equal((await (await resolve(cloud,model,signal))({signal})).status,401);
 assert.equal(calls,1);assert.equal(endpoint,model.href);assert.equal(configured.proxyRules,'http://127.0.0.1:7897');
 assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'manual');assert.equal(opts.bypassCustomProtocolHandlers,true);
});
