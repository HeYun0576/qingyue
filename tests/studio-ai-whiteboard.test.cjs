const test=require('node:test');
const assert=require('node:assert/strict');
const MarkdownIt=require('markdown-it');
const md=new MarkdownIt();
const modules=Promise.all(['ai-whiteboard','ai-operations','scenes'].map(s=>import('../src/studio/'+s+'.mjs')));
const fixture={elements:[
 {id:'shapeA',type:'rectangle',x:40,y:32,width:140,height:60,angle:0,groupIds:[],strokeColor:'#4678d3',backgroundColor:'#e7effb',boundElements:[{id:'titleA',type:'text'}]},
 {id:'titleA',type:'text',x:58,y:52,width:100,height:20,angle:0,groupIds:[],containerId:'shapeA',text:'启动',originalText:'启动',strokeColor:'#4678d3'},
 {id:'shapeB',type:'ellipse',x:315,y:40,width:124,height:65,angle:0,groupIds:[],strokeColor:'#4678d3',backgroundColor:'#e7effb'},
],appState:{viewBackgroundColor:'#ffffff'},files:{}};
const convert=items=>items.map((e,i)=>({...e,id:'generated'+i,angle:0}));
const command=(name,fields)=>({type:name,...fields});
test('whiteboard uses stored object refs, updates bound label and arrow geometry, preserves neighbors, refuses locks',async()=>{
 const [{applyAiWhiteboard,describeAiWhiteboard}]=await modules;
 assert.equal(describeAiWhiteboard(fixture).kind,'whiteboard');
 const {data,dirtyText}=applyAiWhiteboard(fixture,[
  command('set',{id:'w2',field:'label',value:'改写'}),
  command('connect',{id:'new1',from:'w1',to:'w3'}),
  command('set',{id:'w3',field:'y',value:130}),
 ],convert);
 const a=data.elements.at(-1);
 assert.equal(a.startBinding.elementId,'shapeA');assert.equal(a.endBinding.elementId,'shapeB');
 assert.ok(a.points[1][1]>0);
 assert.equal(data.elements[0].boundElements.at(-1).id,a.id);
 assert.equal(data.elements[1].text,'改写');assert(dirtyText.has('titleA'));assert.equal(fixture.elements[2].y,40);
 assert.throws(()=>applyAiWhiteboard(fixture,[command('removeElement',{id:'w1'})],convert),/不能直接删除/);
 const copy=structuredClone(fixture);copy.elements[2].locked=true;
 assert.throws(()=>applyAiWhiteboard(copy,[command('set',{id:'w3',field:'y',value:130})],convert),/已锁定/);
});
test('whiteboard plan requires a matching prepared snapshot and cannot attach it to a different model reply',async()=>{
 const [board,ops,scenes]=await modules;
 const aid='qy-image-'+'a'.repeat(64),bid='qy-image-'+'b'.repeat(64),id='qy-studio-scene-'+'c'.repeat(32);
 const snapshot='![白板快照]['+aid+']',original='前文\n\n'+scenes.encodeScene('whiteboard',id,fixture,snapshot).snippet+'\n\n尾段';
 const parse=v=>md.parse(v,{references:{[aid.toUpperCase()]:{href:'asset-a'},[bid.toUpperCase()]:{href:'asset-b'}}});
 const state=ops.buildStudioAiContext(original,parse,{scope:'current',line:3});
 const block=state.provider.blocks[0];assert.equal(block.component.kind,'whiteboard');
 assert(!JSON.stringify(block).includes('qy-image-'));
 const commands=[command('set',{id:'canvas',field:'background',value:'#fff1ba'})];
 const raw={kind:'edit',summary:'变更',operations:[command('editComponent',{target:block.id,commands})]};
 assert.throws(()=>ops.applyStudioAiPlan(original,parse,state,raw,[]),/快照未完成/);
 const prep=await ops.prepareStudioAiWhiteboard(original,state,raw,async(b,ops)=>{
  const result=board.applyAiWhiteboard(b.source,ops,convert);
  return {...result,source:board.encodeAiWhiteboard(b,result.data,bid),asset:{id:bid,uri:'demo'}};
 });
 assert.throws(()=>ops.applyStudioAiPlan(original,parse,state,structuredClone(raw),[],prep.token),/快照未完成/);
 const final=ops.applyStudioAiPlan(original,parse,state,raw,[1],prep.token);
 const [binding]=scenes.sceneBindings(final.source,parse(final.source));
 assert.equal(binding.id,id);assert.equal(binding.source.appState.viewBackgroundColor,'#fff1ba');assert.match(binding.snapshot,/bbbb/);
 assert.throws(()=>ops.applyStudioAiPlan(original,parse,state,raw,[3],prep.token),/书签|批注/);
});

test('native groups include bound labels, keep internal arrows rigid, and update an outside straight connection on movement and ungroup',async()=>{
 const [{applyAiWhiteboard,describeAiWhiteboard}]=await modules;
 const input=structuredClone(fixture);
 const external={id:'outside',type:'diamond',x:270,y:290,width:120,height:70,angle:0,groupIds:[]};
 input.elements.push(external);
 let ix=0;
 const native=items=>items.map(e=>({...e,id:'new-native-'+(++ix),angle:0,groupIds:[]}));
 const adds=[
  command('connect',{id:'new1',from:'w1',to:'w3'}),
  command('group',{id:'newgroup1',ids:['w1','w3']}),
  command('connect',{id:'new2',from:'w3',to:'w4'}),
 ];
 const first=applyAiWhiteboard(input,adds,native).data;
 const g=first.elements[0].groupIds[0],before=first.elements.at(-1);
 assert.ok(g);assert.deepEqual(first.elements.slice(0,3).map(e=>e.groupIds[0]),[g,g,g]);
 assert.equal(first.elements[4].groupIds[0],g);assert.deepEqual(first.elements[5].groupIds,[]);
 assert.ok(describeAiWhiteboard(first).objects.some(x=>x.id==='group-1'));
 const moved=applyAiWhiteboard(first,[command('moveGroup',{id:'group-1',dx:18,dy:75})],native).data;
 assert.equal(moved.elements[0].y,107);assert.equal(moved.elements[1].y,127);assert.equal(moved.elements[3].y,290);
 assert.equal(moved.elements[4].y,first.elements[4].y+75);
 assert.deepEqual(moved.elements[4].points,first.elements[4].points);
 assert.notDeepEqual(moved.elements.at(-1).points,before.points);
 assert.deepEqual(moved.elements.at(-1).endBinding,before.endBinding);
 const separate=applyAiWhiteboard(moved,[command('ungroup',{id:'group-1'})],native).data;
 assert.ok(separate.elements.every(e=>!e.groupIds?.length));
 assert.deepEqual(separate.elements.at(-1).points,moved.elements.at(-1).points);
 assert.deepEqual(separate.elements.at(-1).endBinding,moved.elements.at(-1).endBinding);
});
test('nested groups and complex crossing arrows decline unsupported moves without altering any object',async()=>{
 const [{applyAiWhiteboard,describeAiWhiteboard}]=await modules;
 const input=structuredClone(fixture);
 input.elements[0].groupIds=['a','parent'];
 input.elements[1].groupIds=['a','parent'];
 input.elements[2].groupIds=['parent'];
 assert.ok(!describeAiWhiteboard(input).objects.some(o=>o.id.startsWith('group-')));
 assert.throws(()=>applyAiWhiteboard(input,[command('moveGroup',{id:'group-1',dx:5,dy:5})],convert),/找不到可整体编辑/);
 const safe=structuredClone(fixture);
 safe.elements.push({type:'rectangle',id:'outside',x:300,y:320,width:140,height:70,angle:0,groupIds:[]});
 const d=applyAiWhiteboard(safe,[command('group',{id:'newgroup1',ids:['w1','w3']}),command('connect',{id:'new1',from:'w3',to:'w4'})],convert).data;
 d.elements.at(-1).elbowed=true;
 const old=structuredClone(d);
 assert.throws(()=>applyAiWhiteboard(d,[command('moveGroup',{id:'group-1',dx:5,dy:5})],convert),/复杂箭头/);
 assert.deepEqual(d,old);
});
