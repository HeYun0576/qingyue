const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const {tools,available,modelManifest}=require('../electron/studio-ai-capabilities.cjs');
const {validateContext,parseResult}=require('../electron/studio-ai.cjs');
const {intentMessages,parseIntent}=require('../electron/studio-ai-intent.cjs');
const {productOverview}=require('../electron/studio-ai-capabilities.cjs');
const fresh={scope:'document',canAppend:true,blocks:[],catalog:[],prompt:'写专题',restriction:'create-content'};
test('capability questions receive static product help, not an executable inventory or document context',()=>{
 const p='这里能画时间线吗？',m=intentMessages({prompt:p});
 assert.match(productOverview,/创建可编辑时间线/);
 assert.ok(m[0].content.includes(productOverview));assert.equal(m[1].content,p);
 assert.doesNotMatch(productOverview,/insertTimeline|\b(?:tools|catalog|blocks|canAppend|operation|target)\b/);
 assert.equal(m.length,2);assert.ok(!m.some(x=>'tools' in x));
});

test('the model manifest and local document transaction planner agree on all document tools',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../src/studio/ai-operations.mjs'),'utf8');
 const row=/const actions=new Set\(\[(.*?)\]\);/u.exec(source);assert(row);
 assert.deepEqual(new Set(Object.keys(tools)),new Set(Array.from(row[1].matchAll(/'([a-zA-Z]+)'/g),x=>x[1])));
 for(const name of Object.keys(tools))assert.doesNotThrow(()=>parseResult(JSON.stringify({kind:'edit',summary:'分类',operations:[{type:name}]})));
 assert(!available(fresh).has('editSvg'));assert.match(modelManifest(fresh),/无本轮目标 editSvg/);
 assert(available({...fresh,catalog:[{kind:'mindmap',id:'s',label:'现有布局'}]}).has('insertScene'));
});
test('long existing labels, values and quoted locators survive the transport without per-field clipping',()=>{
 const text='《一百份观察记录》：这是普通文字，不能因为超过一百六十字截断。'.repeat(12);
 const b={type:'fence',id:'b1',text:'图形',editable:false,component:{kind:'timeline',objects:[{id:'r1',label:text,fields:[{key:'text',label:'说明',value:text}]}]}};
 const ctx={scope:'current',canAppend:false,prompt:'改这个节点',catalog:[],blocks:[b],restriction:'edit-target'};
 assert.deepEqual(JSON.parse(validateContext(ctx)).blocks,[b]);
 const svg={type:'fence',id:'b1',text:'矢量图',editable:false,diagram:{box:[0,0,100,100],objects:[{id:'n1',kind:'text',labels:[text],connect:false}],links:[]}};
 assert.deepEqual(JSON.parse(validateContext({...ctx,blocks:[svg]})).blocks,[svg]);
 const prompt='把“'+text+'”改成精简版本',target={kind:'paragraph',quote:text};
 assert.deepEqual(parseIntent(JSON.stringify({kind:'edit',action:'modify',target}),prompt).target,target);
 assert.match(intentMessages({prompt:'你叫什么？'})[0].content,/轻阅studio/);
 assert.doesNotMatch(intentMessages({prompt:'你叫什么？'})[0].content,/你是轻阅的意图和目标解析器/);
 const overflow={...b,component:{...b.component,objects:[{...b.component.objects[0],label:'无'.repeat(70000)}]}};
 assert.throws(()=>validateContext({...ctx,blocks:[overflow]}),/发送限制/);
});
