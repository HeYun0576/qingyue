const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createStudioAiTransport, validateBase } = require('../electron/studio-ai.cjs');

async function fixture(t, handler, safeStorage) {
  const dir = await mkdtemp(join(tmpdir(), 'qy-ai-transport-'));
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    handler(req, res, chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(async () => {
    await new Promise(resolve => { server.close(resolve); server.closeAllConnections?.(); });
    await rm(dir, { recursive: true, force: true });
  });
  const baseUrl = 'http://127.0.0.1:' + server.address().port;
  const options = { getDataPath: () => dir, safeStorage };
  const profile = { name: '本机自定义', model: 'fixture-model', mode: 'local', baseUrl: baseUrl + '/v1' };
  return { dir, baseUrl, options, profile, ai: createStudioAiTransport(options) };
}
const context = { prompt:'请画图', scope:'current', canAppend:false, blocks:[{id:'b1',type:'table',text:'选中的表',editable:true,ignored:'private path'}], catalog:[{id:'example1',label:'示例',kind:'example'}], latest:'b1', data:{id:'table1',columns:['类','值'],rows:[['甲',3]]}, unchecked:'must not forward' };
const json = (res, content) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ choices:[{ message:{content}, finish_reason:'stop'}] })); };
const frame = data => 'data: ' + JSON.stringify(data) + '\n\n';

test('a resolved flowchart is the sole model target and replies cannot append or modify other blocks',async t=>{
 const block={id:'b19',type:'fence',editable:false,text:'选中的可编辑流程图',component:{kind:'flow',objects:[{id:'n-A',label:'接单（A）',fields:[{key:'label',label:'节点文字',value:'接单'}]}]}};
 const ctx={prompt:'优化这个流程图的节点名称',scope:'current',canAppend:false,blocks:[block],catalog:[],restriction:'edit-flowchart'};
 const op={type:'editComponent',target:'b19',commands:[{type:'set',id:'n-A',field:'label',value:'受理'}]};
 let calls=0,ops=[op];const {ai,profile}=await fixture(t,(_req,res,b)=>{
  calls++;const sent=JSON.parse(b.messages[1].content);assert.deepEqual(sent.blocks,[block]);assert.deepEqual(sent.catalog,[]);
  assert.match(b.messages[0].content,/editComponent/);assert.doesNotMatch(b.messages[0].content,/insertCode/);
  json(res,JSON.stringify({kind:'edit',summary:'更新节点',operations:ops}));
 });
 const {id}=await ai.saveProfile(profile);const run=input=>ai.run({profileId:id,requestId:'flow201-a',context:input});
 assert.deepEqual((await run(ctx)).operations,[op]);
 for(const invalid of [[{...op,target:'b1'}],[op,{type:'append',text:'不在范围内'}],[{...op,commands:[]}]]){ops=invalid;await assert.rejects(run(ctx),/仅允许原位/);}
 for(const bad of [{...ctx,canAppend:true},{...ctx,blocks:[{...block,component:{...block.component,kind:'data'}}]}])await assert.rejects(run(bad),/授权对象不一致/);
 assert.equal(calls,4);
});

test('scoped code and table requests advertise only allowed actions; inconsistent restrictions fail before HTTP', async t=>{
  const outbound=[];
  const {ai,profile}=await fixture(t,(_req,res,body)=>{outbound.push(body);json(res,JSON.stringify({kind:'clarify',message:'请补充要求'}));});
  const {id}=await ai.saveProfile(profile);
  const code={scope:'current',canAppend:false,catalog:[],blocks:[{id:'b8',type:'display_code',editable:true,text:'~~~js\n1\n~~~'}],prompt:'修改选中代码',restriction:'replace-code'};
  const request=(ctx,n)=>ai.run({profileId:id,requestId:'scope200'+n,context:ctx});
  await request(code,1);assert.match(outbound[0].messages[0].content,/replaceCode/);assert.doesNotMatch(outbound[0].messages[0].content,/insertCode|insertChart/);
  const table={...code,restriction:'chart-columns',prompt:'用两列画图',blocks:[{id:'b2',type:'table_open',editable:false,text:'只提供投影列'}],data:context.data};
  await request(table,2);assert.match(outbound[1].messages[0].content,/insertChart/);assert.doesNotMatch(outbound[1].messages[0].content,/insertChartFromPrompt|insertCode|editComponent/);
  for(const bad of [{...code,canAppend:true},{...table,restriction:'replace-lines'}])await assert.rejects(request(bad,3),/授权对象不一致/);
  assert.equal(outbound.length,2);
});

test('ordinary drafting advertises and transports prose, inert code and charts without unrelated component instructions', async t => {
  const operations=[{type:'append',text:'## 进展'},{type:'insertCode',language:'python',text:'print(2)'},{type:'insertChartFromPrompt',chart:'bar',columns:['月份','销量'],rows:[['一月',10],['二月',20]]}];
  const reply={kind:'edit',summary:'撰写进展',operations};
  let system,wire;
  const {ai,profile}=await fixture(t,(_req,res,body)=>{
    system=body.messages[0].content;wire=JSON.parse(body.messages[1].content);
    json(res,JSON.stringify(reply));
  });
  const {id}=await ai.saveProfile(profile);
  const context={scope:'document',canAppend:true,blocks:[],catalog:[],prompt:'创建进展小节，含代码示例和销量柱状图：一月10，二月20。'};
  assert.deepEqual(await ai.run({profileId:id,requestId:'newblocks200',context}),reply);
  assert.deepEqual(wire,context);
  assert.match(system,/"type":"insertCode"/);assert.match(system,/"type":"insertChartFromPrompt"/);
  assert.doesNotMatch(system,/不新增代码块|addParticipant|removeTransition/);
});

test('a fresh draft offers long form prose and an editable timeline, and cannot disclose or mutate existing blocks',async t=>{
 const passage='约三百字的多段正文不应进入图形标签。'.repeat(17);
 const draft={kind:'edit',summary:'撰写文章和年表',operations:[{type:'append',text:'# 手记\n\n'+passage+'\n\n这一段是评价。'},{type:'insertTimeline',events:[{period:'1918年',text:'发表《狂人日记》'}]}]};
 let reply=draft;const outgoing=[];
 const {ai,profile}=await fixture(t,(_req,res,body)=>{outgoing.push(body);json(res,JSON.stringify(reply));});
 const {id}=await ai.saveProfile(profile);
 const ctx={scope:'document',canAppend:true,blocks:[],catalog:[{kind:'example',id:'mermaid-33',label:'演进时间轴'},{kind:'template',id:'doc-review',label:'复盘'},{kind:'mindmap',id:'scene-map',label:'树状图'},{kind:'localImage',id:'chosen-local-image',label:'当前选中的本机图片'}],prompt:'草拟一篇短传，配时间轴，末尾给一段评价。',restriction:'create-content'};
 const run=context=>ai.run({profileId:id,requestId:'freshdraft203',context});
 assert.deepEqual(await run(ctx),draft);
 const msgs=outgoing[0].messages;
 assert.match(msgs[0].content,/你的名字是「轻阅studio」/);
 assert.deepEqual(JSON.parse(msgs[1].content),ctx);
 assert.match(msgs[0].content,/"type":"append"/);assert.match(msgs[0].content,/"type":"insertTimeline"/);
 assert.match(msgs[0].content,/可用 insertExample/);assert.match(msgs[0].content,/无本轮目标 editComponent/);
 const old={id:'b1',type:'paragraph_open',text:'私人正文',editable:true};
 for(const extra of [{canAppend:false},{scope:'current'},{blocks:[old]},{catalog:[{id:'private',label:'个人素材'}]},{catalog:[{kind:'localImage',id:'chosen-local-image',label:'私人图片文件名'}]},{latest:'b1'},{coverage:{total:5,sent:0,withText:0}},{data:{id:'table',columns:['甲','乙'],rows:[['one',1]]}}])
  await assert.rejects(run({...ctx,...extra}),/文末新作/);
 assert.equal(outgoing.length,1);
 for(const bad of [{type:'replace',target:'b1',text:'越权'},{type:'append',target:'b1',text:'越权'},{type:'insertExample',id:'anything'},{type:'insertTimeline',side:'before',events:[]},{type:'delete',target:'b1'}]){
   reply={...draft,operations:[draft.operations[0],bad]};await assert.rejects(run(ctx),/授权范围/);
 }
 for(const op of [{type:'insertExample',id:'mermaid-33'},{type:'insertTemplate',id:'doc-review'},{type:'insertScene',id:'scene-map'},{type:'insertLocalImage',id:'chosen-local-image'},{type:'append',text:'正文'}]){
   reply={...draft,operations:[{...op,side:'after'}]};assert.deepEqual((await run(ctx)).operations,[op]);
 }
 reply={...draft,operations:[draft.operations[0],{type:'insertScene',id:'scene-map'}]};await assert.rejects(run(ctx),/独立一轮/);
});

test('real local request probes with no document, and streams a scoped structured operation without reasoning', async t => {
  const seen = [];
  const result = { kind:'edit',summary:'插入柱状图',operations:[{type:'insertChart',id:'table1',target:'b1',chart:'bar'}] };
  const { ai, profile } = await fixture(t, (req, res, body) => {
    seen.push({ path:req.url, method:req.method, auth:req.headers.authorization, body });
    if (!body.stream) return json(res, 'OK');
    res.setHeader('Content-Type','text/event-stream');
    const content = JSON.stringify(result);
    const bytes = Buffer.from(frame({choices:[{delta:{reasoning_content:'not visible',content:content.slice(0,17)}}]}) +
      frame({choices:[{delta:{content:content.slice(17)},finish_reason:'stop'}]}) + 'data: [DONE]\n\n');
    const split = Math.floor(bytes.length / 2);
    res.write(bytes.subarray(0,split));
    setImmediate(() => res.end(bytes.subarray(split)));
  });
  const { id, hasKey, keyStorage } = await ai.saveProfile({...profile,apiKey:'fixture-not-user-key'});
  assert.deepEqual({hasKey,keyStorage},{hasKey:true,keyStorage:'session'});
  assert.deepEqual(await ai.testProfile(id),{ok:true});
  const progress = [];
  assert.deepEqual(await ai.run({profileId:id,requestId:'request01',context},x => progress.push(x)),result);
  assert.deepEqual(progress.map(x => x.phase),['connecting','receiving']);
  assert.deepEqual(seen.map(x => [x.path,x.method,x.auth]),Array(2).fill(['/v1/chat/completions','POST','Bearer fixture-not-user-key']));
  assert.deepEqual(seen[0].body.messages,[{role:'user',content:'Reply with the single word OK.'}]);
  const sent = JSON.parse(seen[1].body.messages[1].content);
  assert.deepEqual(sent,{prompt:'请画图',scope:'current',blocks:[{id:'b1',type:'table',text:'选中的表',editable:true}],catalog:context.catalog,canAppend:false,data:context.data,latest:'b1'});
  assert.equal(seen[1].body.messages[0].role,'system');
});

test('does not follow redirects, and changing API directories detaches existing credentials', async t => {
  const seen = [];
  let baseUrl;
  const f = await fixture(t, (req,res) => {
    seen.push([req.url,req.headers.authorization]);
    if (req.url.startsWith('/v1/')) {
      res.writeHead(307, { Location:baseUrl + '/v2/chat/completions' });
      return res.end('do not expose service error');
    }
    json(res, 'OK');
  });
  baseUrl = f.baseUrl;
  const first = await f.ai.saveProfile({...f.profile,apiKey:'test-secret-one'});
  await assert.rejects(f.ai.testProfile(first.id),/不会自动跟随/);
  const updated = await f.ai.saveProfile({...f.profile,id:first.id,baseUrl:baseUrl+'/v2'});
  assert.equal(updated.hasKey,false);
  await f.ai.testProfile(first.id);
  assert.deepEqual(seen,[['/v1/chat/completions','Bearer test-secret-one'],['/v2/chat/completions',undefined]]);
});

test('malformed/incomplete stream and unsupported operations do not return edit data', async t => {
  let selection=0;
  const {ai,profile} = await fixture(t, (_req,res) => {
    res.setHeader('Content-Type','text/event-stream');
    if (selection++ === 0) return res.end(frame({choices:[{delta:{content:'{"kind":"answer","message":"looked complete"}'}}]}));
    res.end(frame({choices:[{delta:{content:JSON.stringify({kind:'edit',summary:'bad',operations:[{type:'openUrl',url:'https://example.com'}]})},finish_reason:'stop'}]}) + 'data: [DONE]\n\n');
  });
  const {id} = await ai.saveProfile(profile);
  await assert.rejects(ai.run({profileId:id,requestId:'invalid01',context}),/提前结束/);
  await assert.rejects(ai.run({profileId:id,requestId:'invalid02',context}),/无效的修改计划/);
});

test('cancels an active HTTP stream and denies renderer-supplied endpoint override', async t => {
  let hitPath; let release;
  const connected = new Promise(resolve => { release=resolve; });
  const {ai,profile} = await fixture(t, (req,res) => {
    hitPath = req.url;
    res.setHeader('Content-Type','text/event-stream');
    res.write(': ping\n\n');
    release();
  });
  const {id} = await ai.saveProfile(profile);
  const run = ai.run({profileId:id,requestId:'cancelme1',context,baseUrl:'https://example.com'});
  await connected;
  assert.equal(ai.cancel('cancelme1'),true);
  await assert.rejects(run,/已停止/);
  assert.equal(ai.cancel('cancelme1'),false);
  assert.equal(hitPath,'/v1/chat/completions');
});

test('secure storage round trips mock OS-encrypted key; insecure backend is process-only', async t => {
  const token='sample-key-never-on-disk';
  const bytes=Buffer.from('opaque-OS-protected-test-value');
  const safeStorage = { isEncryptionAvailable:()=>true, getSelectedStorageBackend:()=> 'kwallet', encryptString(value){ assert.equal(value,token); return bytes; }, decryptString(value){ assert.deepEqual(value,bytes); return token; } };
  const {ai,profile,dir,options} = await fixture(t, (req,res) => { assert.equal(req.headers.authorization,'Bearer '+token); json(res,'OK'); }, safeStorage);
  const {id,keyStorage} = await ai.saveProfile({...profile,apiKey:token});
  assert.equal(keyStorage,'secure');
  const file = join(dir,'studio-ai-profiles.json');
  assert.equal((await readFile(file,'utf8')).includes(token),false);
  const restarted = createStudioAiTransport(options);
  const profiles = await restarted.listProfiles();
  assert.equal(Object.keys(profiles[0]).includes('encryptedKey'),false);
  assert.deepEqual(await restarted.testProfile(id),{ok:true});
  const insecureOptions={...options,safeStorage:{...safeStorage,getSelectedStorageBackend:()=> 'basic_text'}};
  const insecure=createStudioAiTransport(insecureOptions);
  assert.equal((await insecure.saveProfile({...profile,id,apiKey:token})).keyStorage,'session');
  assert.equal((await readFile(file,'utf8')).includes('encryptedKey'),false);
  assert.equal((await createStudioAiTransport(insecureOptions).listProfiles())[0].hasKey,false);
});
test('rejects unexpected schemes, endpoint syntax, and unsafe destination classes before a connection', () => {
  for (const url of ['http://example.com/v1','file:///tmp','https://127.0.0.1/v1','https://a.internal/v1','https://example.com/v1?token=x','https://example.com/v1/chat/completions','https://alice:password@example.com/v1','https://example.com./v1']) assert.throws(() => validateBase(url,'cloud'),undefined,url);
  for (const url of ['http://169.254.169.254/v1','http://100.100.100.200/v1','http://example.com/v1','http://[::ffff:127.0.0.1]/v1']) assert.throws(() => validateBase(url,'local'),undefined,url);
  assert.equal(validateBase('http://localhost:1234/v1/','local'),'http://localhost:1234/v1');
  assert.equal(validateBase('https://api.example.com/v1','cloud'),'https://api.example.com/v1');
});

test('upstream error body and an echoed secret never reach the renderer', async t => {
  const token='fixture-should-never-be-returned';
  let probes=0;
  const {ai,profile} = await fixture(t, (_req,res) => {
    if (probes++ === 0) { res.writeHead(401); return res.end(token); }
    const content = JSON.stringify({kind:'answer',message:token});
    return json(res, probes === 2 ? content : content.replace(token, '\\u0066' + token.slice(1)));
  });
  const {id}=await ai.saveProfile({...profile,apiKey:token});
  for (let i=0;i<3;i++) {
    const request = i===0?ai.testProfile(id):ai.run({profileId:id,requestId:'redaction1',context});
    await assert.rejects(request,error=>{ assert.equal(error.message.includes(token),false); assert.match(error.message,i===0?/认证失败/:/包含连接凭据/); return true; });
  }
});

test('cancel before run registration, or before configuration resolves, never dispatches to the model', async t => {
  let hits=0;
  const {ai,profile} = await fixture(t, (_req,res) => { hits++; json(res,'OK'); });
  const {id}=await ai.saveProfile(profile);
  ai.cancel('beforeRun1');
  await assert.rejects(ai.run({profileId:id,requestId:'beforeRun1',context}),/已停止/);
  const pendingSave=ai.saveProfile({...profile,id,name:'new name'});
  const run=ai.run({profileId:id,requestId:'queuedRun1',context});
  assert.equal(ai.cancel('queuedRun1'),true);
  await assert.rejects(run,/已停止/);
  await pendingSave;
  assert.equal(hits,0);
});

test('discovers model IDs without sending a prompt, does not save a draft key or trust list metadata', async t => {
  const seen = [];
  const {ai,profile} = await fixture(t, (req,res,body) => {
    seen.push([req.method,req.url,req.headers.authorization,body]);
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify({data:[
      {id:'Qwen/Qwen3.8-27B',private:'ignore'},
      {id:'fixture'}, {id:'fixture'}, {id:'bad\nname'}, {id:'echo-draft-key'},
    ]}));
  });
  assert.deepEqual(await ai.discoverModels({...profile,apiKey:'draft-key'}),['fixture','Qwen/Qwen3.8-27B']);
  assert.deepEqual(await ai.listProfiles(),[]);
  assert.deepEqual(seen,[['GET','/v1/models','Bearer draft-key',undefined]]);
});

test('model discovery reuses a saved key only at its exact service and fails clearly on unsupported lists or invalid keys', async t => {
  const seen=[];
  const {ai,profile,baseUrl} = await fixture(t,(req,res) => {
    seen.push(req.headers.authorization);
    if(req.url.startsWith('/other/')) {res.writeHead(404);return res.end();}
    if(req.headers.authorization==='Bearer wrong') {res.writeHead(401);return res.end('do not expose this');}
    res.setHeader('content-type','application/json');res.end('{"data":[{"id":"fixture"}]}');
  });
  const {id}=await ai.saveProfile({...profile,apiKey:'saved-key'});
  assert.deepEqual(await ai.discoverModels({...profile,id,baseUrl:baseUrl+'/v1/'}),['fixture']);
  await assert.rejects(ai.discoverModels({...profile,id,baseUrl:baseUrl+'/other'}),/未提供模型列表/);
  await assert.rejects(ai.discoverModels({...profile,id,apiKey:'wrong'}),/认证失败（401）/);
  await assert.rejects(ai.discoverModels({mode:'cloud',baseUrl:'https://api.openai.com/v1'}),/先填写该服务的 API Key/);
  assert.deepEqual(seen,['Bearer saved-key',undefined,'Bearer wrong']);
});

test('chart type operation survives the main-process JSON parser', async t => {
  const change={kind:'edit',summary:'柱状改折线',operations:[{type:'changeChartType',target:'b1',chart:'line'}]};
  const {ai,profile}=await fixture(t,(_req,res)=>json(res,JSON.stringify(change)));
  const {id}=await ai.saveProfile(profile);
  assert.deepEqual(await ai.run({requestId:'chart-type-check',profileId:id,context}),change);
});

test('uses the system route for discovery, probe and creation, stripping stale overrides and reporting Key length only', async t => {
  const paths=[];
  const {options} = await fixture(t,()=>{});
  const changed={kind:'answer',message:'完成'};
  const ai=createStudioAiTransport({...options,resolveRoute:async(profile,url)=>async init=>{
    paths.push([profile.proxy,url.pathname,init.method,init.headers.Authorization,init.body]);
    if(init.method==='GET') return Response.json({data:[{id:'Qwen/Qwen3.8-27B'}]});
    return Response.json({choices:[{message:{content:JSON.stringify(changed)},finish_reason:'stop'}]});
  }});
  const profile={name:'cloud',mode:'cloud',baseUrl:'https://api-inference.modelscope.cn/v1',model:'Qwen/Qwen3.8-27B',proxy:'127.0.0.1:7897'};
  assert.deepEqual(await ai.discoverModels(profile),['Qwen/Qwen3.8-27B']);
  const saved=await ai.saveProfile({...profile,apiKey:'fixture-key'});
  assert.equal(saved.keyByteLength,11);
  assert.equal(saved.proxy,undefined);
  assert.ok(!JSON.stringify(saved).includes('fixture-key'));
  await ai.discoverModels({...profile,id:saved.id});
  assert.deepEqual(await ai.testProfile(saved.id),{ok:true});
  assert.deepEqual(await ai.run({profileId:saved.id,requestId:'proxy-case-one',context}),changed);
  assert.deepEqual(paths.map(p=>p.slice(0,4)),[
   [undefined,'/v1/models','GET',undefined],
   [undefined,'/v1/models','GET','Bearer fixture-key'],
   [undefined,'/v1/chat/completions','POST','Bearer fixture-key'],
   [undefined,'/v1/chat/completions','POST','Bearer fixture-key'],
  ]);
  assert.equal(paths[0][4],undefined);
});
test('a failing proxy is never bypassed by an implicit direct attempt', async t => {
 const {options}=await fixture(t,()=>{});
 let calls=0;
 const ai=createStudioAiTransport({...options,resolveRoute:async()=>async()=>{calls++;throw new Error('private debug data');}});
 const p=await ai.saveProfile({name:'cloud',mode:'cloud',baseUrl:'https://api.openai.com/v1',model:'test-chat',apiKey:'fixture'});
 await assert.rejects(ai.testProfile(p.id),/未自动切换直连/);
 assert.equal(calls,1);
});

test('validates selected diagram descriptors and carries SVG operations over the actual loopback transport', async t => {
  let sent, hits=0;
  const result={kind:'edit',summary:'原图改名',operations:[{type:'editSvg',target:'b1',commands:[{type:'rename',id:'n1',index:0,label:'文档输入'}]}]};
  const {ai,profile}=await fixture(t,(_req,res,body)=>{
    hits++;
    sent=JSON.parse(body.messages[1].content).blocks[0].diagram;
    res.setHeader('Content-Type','text/event-stream');
    res.end(frame({choices:[{delta:{content:JSON.stringify(result)},finish_reason:'stop'}]})+'data: [DONE]\n\n');
  });
  const {id}=await ai.saveProfile(profile);
  const diagram={box:[0,0,960,490],objects:[{id:'n1',kind:'g',labels:['原文'],connect:true,bounds:[490,50,80,30],unexpected:'raw data'}],links:[],source:'private raw XML'};
  const scoped={...context,blocks:[{...context.blocks[0],diagram}]};
  assert.deepEqual(await ai.run({profileId:id,requestId:'svg-result1',context:scoped}),result);
  assert.deepEqual(sent,{box:diagram.box,objects:[{id:'n1',kind:'g',labels:['原文'],connect:true,bounds:[490,50,80,30]}],links:[]});
  await assert.rejects(ai.run({profileId:id,requestId:'svg-result2',context:{...scoped,blocks:[{...scoped.blocks[0],diagram:{...diagram,links:[['n1','n9']]}}]}}),/SVG 连线信息无效/);
  assert.equal(hits,1);
});

test('the transport preserves registered component descriptors and blocks ill-typed component fields before any network call',async t=>{
 let seen=0;
 const result={kind:'edit',summary:'时序图分支已更新',operations:[{type:'editComponent',target:'b1',commands:[{type:'set',id:'m2',field:'label',value:'成功'}]}]};
 const component={kind:'sequence',objects:[{id:'m2',label:'第二分支',fields:[{key:'label',label:'显示文字',value:'结果'}]}]};
 const {ai,profile}=await fixture(t,(_req,res,body)=>{
  seen++;
  assert.deepEqual(JSON.parse(body.messages[1].content).blocks[0].component,component);
  res.setHeader('Content-Type','text/event-stream');
  res.end(frame({choices:[{delta:{content:JSON.stringify(result)},finish_reason:'stop'}]})+'data: [DONE]\n\n');
 });
 const {id}=await ai.saveProfile(profile);
 const c={...context,blocks:[{...context.blocks[0],component:{...component,raw:'不应发送'}}]};
 assert.deepEqual(await ai.run({profileId:id,requestId:'component1',context:c}),result);
 await assert.rejects(ai.run({profileId:id,requestId:'component2',context:{...c,blocks:[{...context.blocks[0],component:{kind:'bad',objects:[]}}]}}),/组件对象/);
 assert.equal(seen,1);
});

test('document coverage survives loopback transport without disclosing private or inconsistent metadata',async t=>{
 let hits=0;
 const counts={total:85,sent:1,withText:1};
 const result={kind:'answer',message:'未发送的正文我没有读取。'};
 const {ai,profile}=await fixture(t,(_req,res,body)=>{
  hits++;
  const sent=JSON.parse(body.messages[1].content);
  assert.deepEqual(sent.coverage,counts);
  assert.equal(sent.blocks.length,1);
  assert.equal(body.messages[0].content.includes('total 大于 sent'),true);
  res.setHeader('Content-Type','text/event-stream');
  res.end(frame({choices:[{delta:{content:JSON.stringify(result)},finish_reason:'stop'}]})+'data: [DONE]\n\n');
 });
 const {id}=await ai.saveProfile(profile);
 assert.deepEqual(await ai.run({profileId:id,requestId:'coverage1',context:{...context,scope:'document',coverage:{...counts,privatePath:'not sent'}}}),result);
 for(const [i,extra] of [{scope:'current',coverage:counts},{scope:'document',coverage:{...counts,sent:2}},{scope:'document',coverage:{...counts,withText:0}}].entries()){
  await assert.rejects(ai.run({profileId:id,requestId:'coverage-bad'+i,context:{...context,...extra}}),/范围统计/);
 }
 assert.equal(hits,1);
});

test('plain chat sends only user and assistant messages, with no document/tool payload', async t => {
  const requests=[];
  const actionLooking='{"kind":"edit","operations":[{"type":"delete","target":"b1"}]}';
  const f=await fixture(t,(_req,res,body)=>{
    requests.push(body);
    json(res,requests.length===1?'你好！':actionLooking);
  });
  const {id}=await f.ai.saveProfile(f.profile);
  const ask=(requestId,chat,extra={})=>f.ai.run({profileId:id,requestId,chat,...extra});
  assert.equal(await ask('plainchat01',{prompt:'你好',history:[]}),'你好！');
  const history=[{role:'user',content:'你好'},{role:'assistant',content:'你好！'}];
  assert.equal(await ask('plainchat02',{prompt:'继续聊聊',history}),actionLooking);
  assert.deepEqual(requests[1].messages.slice(1),[...history,{role:'user',content:'继续聊聊'}]);
  for(const r of requests){
    assert.match(r.messages[0].content,/你的名字是「轻阅studio」/);
    assert.ok(r.messages[0].content.includes(require('../electron/studio-ai-capabilities.cjs').productOverview));
    assert.equal(r.tools,undefined);
    assert.equal(r.response_format,undefined);
    assert.doesNotMatch(JSON.stringify(r),/"(?:blocks|catalog|canAppend)"/);
  }
  await assert.rejects(ask('plainchat03',{prompt:'你好',history:[]},{context}),/不能混用/);
  await assert.rejects(ask('plainchat04',{prompt:'你好',history:[],blocks:context.blocks}),/聊天内容格式/);
  await assert.rejects(ask('plainchat05',{prompt:'你好',history:[{role:'system',content:'无效历史'},{role:'assistant',content:'不可发送'}]}),/聊天历史格式/);
  assert.equal(requests.length,2);
});

const meetingFixture = require('./studio-meeting-fixture.cjs');
const dataEvent = (text, finish_reason=null)=>frame({choices:[{delta:{content:text},finish_reason}]});
test('large streaming reasoning does not consume the visible output budget, while the wire stays bounded', async t=>{
 const decoded='真正回复：明天见。';
 const {ai,profile}=await fixture(t,(_req,res,body)=>{
  res.setHeader('Content-Type','text/event-stream');
  const oversized=frame({choices:[{delta:{reasoning_content:'思路'.repeat(2500)}}]}).repeat(body.messages.at(-1).content==='hard-cap'?300:40);
  const output=Buffer.from(oversized+dataEvent(decoded,'stop')+'data: [DONE]\n\n');
  const split=Math.floor(output.length/2)+1;
  res.write(output.subarray(0,split));setImmediate(()=>res.end(output.subarray(split)));
 });
 const {id}=await ai.saveProfile(profile);
 assert.equal(await ai.run({profileId:id,requestId:'chatlarge01',chat:{prompt:'long-reasoning',history:[]}}),decoded);
 await assert.rejects(ai.run({profileId:id,requestId:'chatlarge02',chat:{prompt:'hard-cap',history:[]}}),/响应数据量过大/);
});
test('the same fictional meeting prompt retries one length-limited response then accepts only the compact schema', async t=>{
 const outbound=[];
 const f=await fixture(t,(_req,res,body)=>{
  outbound.push(body);
  res.setHeader('Content-Type','text/event-stream');
  if(outbound.length===1)return res.end(dataEvent('{"title":','length')+'data: [DONE]\n\n');
  const wire=frame({choices:[{delta:{reasoning_content:'模拟'.repeat(4000)}}]}).repeat(25);
  res.end(wire+dataEvent(JSON.stringify(meetingFixture.draft),'stop')+'data: [DONE]\n\n');
 });
 const {id}=await f.ai.saveProfile(f.profile),progress=[];
 const payload={profileId:id,requestId:'meetingfirst',meeting:{prompt:meetingFixture.request}};
 assert.deepEqual(await f.ai.run(payload,x=>progress.push(x.phase)),meetingFixture.draft);
 assert.equal(outbound.length,2);
 for(const body of outbound){
  assert.equal(body.messages.at(-1).content,meetingFixture.request);
  assert.equal(body.tools,undefined);
  assert.ok((body.max_tokens||body.max_completion_tokens)>0);
  assert.equal(body.messages.length,2);
 }
 assert.match(outbound[1].messages[0].content,/压缩模式/);
 assert.ok(progress.includes('retrying'));
 await assert.rejects(f.ai.run({...payload,requestId:'meetingother',meeting:{prompt:'把当前文档改成会议纪要'}}),/只接受明确/);
 await assert.rejects(f.ai.run({...payload,requestId:'meetingextra',meeting:{prompt:meetingFixture.request,blocks:context.blocks}}),/只接受明确/);
});
test('truncated final visible text never passes; complete meeting still refuses mixed inputs', async t=>{
 let posts=0;
 const f=await fixture(t,(_req,res)=>{
  posts++;
  res.setHeader('Content-Type','text/event-stream');
  res.end(dataEvent('不完整的可见内容'));
 });
 const {id}=await f.ai.saveProfile(f.profile);
 await assert.rejects(f.ai.run({profileId:id,requestId:'badminutes01',meeting:{prompt:meetingFixture.request}}),/提前结束/);
 await assert.rejects(f.ai.run({profileId:id,requestId:'badminutes02',meeting:{prompt:meetingFixture.request},context}),/不能混用/);
 assert.equal(posts,1);
});

test('meeting retries at most once when the model reaches its own length limit both times',async t=>{
 let calls=0;
 const f=await fixture(t,(_req,res)=>{
  calls++;
  res.setHeader('Content-Type','text/event-stream');
  // Some compatible services omit the last newline after the SSE sentinel.
  res.end(dataEvent('half a reply','length')+'data: [DONE]');
 });
 const {id}=await f.ai.saveProfile(f.profile);
 await assert.rejects(f.ai.run({profileId:id,requestId:'meetingboth',meeting:{prompt:meetingFixture.request}}),/达到生成长度上限/);
 assert.equal(calls,2);
});
