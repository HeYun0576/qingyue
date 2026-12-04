const test=require('node:test'),assert=require('node:assert/strict');
const dns=require('node:dns/promises'),https=require('node:https'),fs=require('node:fs/promises');
const os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events'),{Readable}=require('node:stream');
const {createStudioAiTransport}=require('../electron/studio-ai.cjs');
const {createStudioAiProxy}=require('../electron/studio-ai-proxy.cjs');
test('automatic cloud path: use configured proxy, OS TUN or public DNS, keep SSRF and TLS guards',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'qy-auto-network-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 let proxy='DIRECT',addresses=[],sent=[],proxyRequests=[],failProxy=false;
 const system=createStudioAiProxy({resolveProxy:async()=>proxy,fetchThrough:async(_r,url,options)=>{
  proxyRequests.push(new URL(url).pathname);
  if(failProxy)throw Error('proxy unavailable');
  return Response.json({data:[{id:'proxied-model'}]});
 }});
 const control=createStudioAiTransport({getDataPath:()=>dir,resolveRoute:system});
 t.mock.method(dns,'lookup',async()=>addresses.map(address=>({address,family:address.includes(':')?6:4})));
 t.mock.method(https,'request',(url,options,callback)=>{
  const req=new EventEmitter();
  req.destroy=()=>{};
  req.end=()=>options.lookup(url.hostname,{all:true},(error,selected)=>{
   if(error)return req.emit('error',error);
   sent.push({address:selected[0].address,host:url.hostname,auth:options.headers.Authorization,rejectUnauthorized:options.rejectUnauthorized,servername:options.servername});
   const res=Readable.from(['{"data":[{"id":"os-route-model"}]}']);res.statusCode=200;res.headers={};callback(res);
  });
  return req;
 });
 const input={mode:'cloud',baseUrl:'https://api.openai.com/v1',apiKey:'synthetic-tun-key'};
 addresses=['198.18.0.8'];
 assert.deepEqual(await control.discoverModels(input),['os-route-model']);
 assert.deepEqual(sent.at(-1),{address:'198.18.0.8',host:'api.openai.com',auth:'Bearer synthetic-tun-key',rejectUnauthorized:true,servername:'api.openai.com'});
 addresses=['1.1.1.1'];
 assert.deepEqual(await control.discoverModels(input),['os-route-model']);
 assert.equal(sent.at(-1).address,'1.1.1.1');
 for(const addrs of [['127.0.0.1'],['192.168.1.1'],['169.254.169.254'],['::ffff:198.18.0.8'],['198.18.0.8','10.0.0.3']]){
  addresses=addrs;await assert.rejects(control.discoverModels(input),/非公网/);
 }
 addresses=['198.19.22.3'];
 await assert.rejects(control.discoverModels({...input,baseUrl:'https://custom.example/v1'}),/非公网/);
 await assert.rejects(control.discoverModels({...input,baseUrl:'https://api.openai.com:8443/v1'}),/非公网/);
 assert.equal(sent.length,2);
 proxy='PROXY 127.0.0.1:7897; DIRECT';
 assert.deepEqual(await control.discoverModels(input),['proxied-model']);
 failProxy=true;
 await assert.rejects(control.discoverModels(input),/未自动切换直连/);
 assert.deepEqual(proxyRequests,['/v1/models','/v1/models']);
 assert.equal(sent.length,2);
});
