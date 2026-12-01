const test=require('node:test'),assert=require('node:assert/strict'),MarkdownIt=require('markdown-it');
const md=new MarkdownIt({html:false}),id='qy-studio-scene-'+'a'.repeat(32),second='qy-studio-scene-'+'b'.repeat(32);
const parse=s=>md.parse(s,{}),load=()=>import('../src/studio/scenes.mjs');
const mindmap={data:{text:'Root',fontSize:18,fillColor:'#ffffff'},children:[{data:{text:'Child'},children:[]}]};
const board={elements:[{id:'one',type:'rectangle',x:10,y:20,width:100,height:50,angle:0,isDeleted:false,strokeColor:'#222',backgroundColor:'#fff',link:null,groupIds:[],customData:null}],appState:{viewBackgroundColor:'#fff',collaborators:new Map()},files:{}};
const asset='qy-image-'+'1'.repeat(64),whiteboard='![白板快照]['+asset+']';
test('scene references are standard hidden Markdown definitions and roundtrip editable source',async()=>{
  const {encodeScene,sceneBindings,verifySceneWrite}=await load();
  const {mindMapSnapshot}=await import('../src/studio/studio-spec.mjs');
  const snapshot=mindMapSnapshot(mindmap).markdown,record=encodeScene('mindmap',id,mindmap,snapshot);
  const before='# Report\n\nOriginal text.',after=before+'\n\n'+record.snippet+'\n';
  const bindings=sceneBindings(after,parse(after));
  assert.equal(bindings.length,1);assert.deepEqual(bindings[0].source,mindmap);assert.equal(bindings[0].snapshot,snapshot);
  assert.equal(md.render(after),md.render(before+'\n\n'+snapshot+'\n'));
  assert.equal(verifySceneWrite(before,after,parse,id).id,id);
  const changed={...mindmap,children:[...mindmap.children,{data:{text:'New child'},children:[]}]};
  const revised=encodeScene('mindmap',id,changed,mindMapSnapshot(changed).markdown);
  const next=after.replace(record.snippet,revised.snippet);
  assert.deepEqual(verifySceneWrite(after,next,parse,id,bindings[0]).source,changed);
  assert.ok(next.startsWith(before));
});
test('stale, duplicate, tampered or fenced scene records do not open',async()=>{
  const {encodeScene,sceneBindings}=await load(),{mindMapSnapshot}=await import('../src/studio/studio-spec.mjs');
  const snapshot=mindMapSnapshot(mindmap).markdown,r=encodeScene('mindmap',id,mindmap,snapshot);
  for(const source of [r.snippet.replace('Root','Changed'),r.snippet+'\n\n'+r.snippet,'~~~text\n'+r.snippet+'\n~~~',r.snippet.replace(r.definition,r.definition.slice(0,-12)+'broken'),r.definition+'\n\n'+r.snapshot])assert.equal(sceneBindings(source,parse(source)).length,0);
});
test('whiteboard source keeps safe shapes and strips live app state',async()=>{
  const {encodeScene,sceneBindings,normalizeScene}=await load();
  const record=encodeScene('whiteboard',id,board,whiteboard);
  const env={references:{[asset.toUpperCase()]:{href:'data:image/png;base64,AAAA',title:''}}};
  const bindings=sceneBindings(record.snippet,md.parse(record.snippet,env));
  assert.equal(bindings.length,1);assert.equal(bindings[0].source.elements[0].strokeColor,'#222');assert.equal(bindings[0].source.appState.collaborators,undefined);
  assert.equal(md.render(record.snippet,env),md.render(whiteboard,env));
  assert.throws(()=>normalizeScene('whiteboard',{...board,elements:[{...board.elements[0],type:'embeddable'}]}));
  assert.throws(()=>normalizeScene('whiteboard',{...board,elements:[{...board.elements[0],link:'https://example.invalid/'}]}));
  assert.throws(()=>normalizeScene('whiteboard',{...board,elements:[{...board.elements[0],type:'image',fileId:'missing'}]}));
  assert.throws(()=>normalizeScene('mindmap',{data:{text:'<img src=x onerror=alert(1)>'},children:[]}));
  assert.throws(()=>normalizeScene('mindmap',{data:{text:'Root',hyperlink:'https://example.invalid'},children:[]}));
  assert.throws(()=>normalizeScene('mindmap',{data:{text:'Root',richText:true},children:[]}));
});
test('offline whiteboard normalization budgets remain bounded and retain content validation',async()=>{
  const {normalizeScene}=await load(),maxWhiteboardBytes=2*1024*1024;
  for(const limit of [0,-1,1.5,NaN,Infinity,maxWhiteboardBytes+1])assert.throws(()=>normalizeScene('whiteboard',board,{maxWhiteboardBytes:limit}),/大小预算/);
  assert.throws(()=>normalizeScene('mindmap',mindmap,{maxWhiteboardBytes}),/仅适用于白板/);
  assert.throws(()=>normalizeScene('whiteboard',{...board,elements:[{...board.elements[0],link:'https://example.invalid/'}]},{maxWhiteboardBytes}),/外链|外部资源/);
});
test('document arranger locks bound snapshots and allows ordinary content after them',async()=>{
  const {encodeScene}=await load(),{mindMapSnapshot}=await import('../src/studio/studio-spec.mjs'),{scanDocument,arrangeDocument}=await import('../src/studio/document-layout.mjs');
  const source='# Report\n\n'+encodeScene('mindmap',id,mindmap,mindMapSnapshot(mindmap).markdown).snippet+'\n';
  const cards=scanDocument(source,parse);const index=cards.findIndex(c=>c.kind==='fence');assert.ok(index>=0);assert.equal(cards[index].movable,false);
  assert.throws(()=>arrangeDocument(source,parse,{type:'delete',index}));
  const added=arrangeDocument(source,parse,{type:'insert',index:null,snippet:'## Next'});assert.ok(added.source.startsWith(source));
});
test('unrelated bound scenes are protected by transaction verification',async()=>{
  const {encodeScene,verifySceneWrite,sceneBindings}=await load(),{mindMapSnapshot}=await import('../src/studio/studio-spec.mjs');
  const snapshot=mindMapSnapshot(mindmap).markdown,a=encodeScene('mindmap',id,mindmap,snapshot),b=encodeScene('mindmap',second,mindmap,snapshot);
  const before=a.snippet+'\n\n'+b.snippet;
  assert.equal(sceneBindings(before,parse(before)).length,2);
  assert.throws(()=>verifySceneWrite(before,a.snippet,parse,id,sceneBindings(before,parse(before))[0]));
});

test('mind map refuses unknown active fields and CSS-like resource values',async()=>{
  const {normalizeScene}=await load();
  for(const bad of [{backgroundImage:'//example.invalid/a'},{fontFamily:'x; background: url(//example.invalid/a)'},{fillColor:'url(//example.invalid/a)'},{hyperlink:'//example.invalid'}]){
    assert.throws(()=>normalizeScene('mindmap',{data:{text:'Node',...bad},children:[]}));
  }
  const data={data:{text:'Node',fontSize:20,fontFamily:'Microsoft YaHei',fillColor:'rgba(1, 2, 3, 0.5)',uid:'uid-1',expand:true,isActive:false},children:[]};
  assert.deepEqual(normalizeScene('mindmap',data),data);
});

test('real mind-map engine metadata is accepted without enabling rich text',async()=>{
  const {normalizeScene,createPlainMindMap}=await load();
  const actual={smmVersion:'0.14.0-fix.3',data:{text:'Root',uid:'node-1',expand:true,isActive:false},children:[{inserting:false,data:{text:'Child',uid:'node-2',richText:false,dir:'left',expand:true,isActive:false},children:[]}]};
  const normalized=normalizeScene('mindmap',actual);assert.equal(normalized.smmVersion,undefined);assert.equal(normalized.children[0].inserting,undefined);assert.equal(normalized.children[0].data.dir,'left');
  assert.throws(()=>normalizeScene('mindmap',{...actual,data:{...actual.data,richText:true}}));
  assert.throws(()=>normalizeScene('mindmap',{...actual,smmVersion:'url(https://example.invalid)'}));
  class Engine{constructor(){this.plugins=Engine.pluginList.map(p=>p.instanceName);}}
  const full=['drag','richText','select','formula','keyboardNavigation','nodeBase64ImageStorage'].map(instanceName=>({instanceName}));Engine.pluginList=full;
  const instance=createPlainMindMap(Engine,{});assert.deepEqual(instance.plugins,['drag','select','keyboardNavigation']);assert.equal(Engine.pluginList,full);
  class Broken{constructor(){throw Error('constructor failure');}}Broken.pluginList=full;
  assert.throws(()=>createPlainMindMap(Broken,{}));assert.equal(Broken.pluginList,full);
});
