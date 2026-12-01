const test=require('node:test'),assert=require('node:assert/strict');
const load=()=>import('../src/studio/whiteboard-library.mjs');
const box=(id='shape')=>({id,type:'rectangle',x:20,y:30,width:120,height:60,angle:0,strokeColor:'#123456',backgroundColor:'#ffffff',fillStyle:'solid',strokeWidth:2,strokeStyle:'solid',roughness:0,opacity:100,groupIds:['group-a'],frameId:null,index:'a0',roundness:{type:3},seed:1234,version:2,versionNonce:42,isDeleted:false,boundElements:[],updated:1,link:null,locked:false});
const item=(id='custom-a')=>({id,status:'unpublished',created:1700000000000,name:'我的模块',elements:[box()]});
function memoryStorage(initial=[]){
 const values=new Map(initial);
 return {values,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
}

test('custom whiteboard libraries survive new storage readers with geometry, groups and bindings intact',async()=>{
 const {WHITEBOARD_LIBRARY_KEY,loadWhiteboardLibrary,saveWhiteboardLibrary}=await load();
 const storage=memoryStorage(),original=item();
 original.elements[0].boundElements=[{id:'label',type:'text'}];
 original.elements.push({...box('label'),type:'text',index:'a1',groupIds:['group-a'],containerId:'shape',text:'本地模块',originalText:'本地模块',fontSize:20,fontFamily:1,lineHeight:1.25,textAlign:'center',verticalAlign:'middle',autoResize:true});
 assert.deepEqual(loadWhiteboardLibrary(storage),[]);
 saveWhiteboardLibrary(storage,[original]);
 assert.equal(JSON.parse(storage.getItem(WHITEBOARD_LIBRARY_KEY)).version,1);
 const restarted=memoryStorage([...storage.values]);
 assert.deepEqual(loadWhiteboardLibrary(restarted),[original]);
 const restored=loadWhiteboardLibrary(restarted);restored[0].elements[0].x=999;
 assert.equal(loadWhiteboardLibrary(restarted)[0].elements[0].x,20,'callers do not mutate persisted data by reference');
});

test('adding after reopen preserves existing items, and deletion and clearing persist',async()=>{
 const {loadWhiteboardLibrary,saveWhiteboardLibrary,clearWhiteboardLibrary}=await load();
 const storage=memoryStorage();saveWhiteboardLibrary(storage,[item('first')]);
 saveWhiteboardLibrary(storage,[item('second'),...loadWhiteboardLibrary(storage)]);
 assert.deepEqual(loadWhiteboardLibrary(storage).map(value=>value.id),['second','first']);
 saveWhiteboardLibrary(storage,loadWhiteboardLibrary(storage).filter(value=>value.id!=='first'));
 assert.deepEqual(loadWhiteboardLibrary(storage).map(value=>value.id),['second']);
 clearWhiteboardLibrary(storage);assert.deepEqual(loadWhiteboardLibrary(memoryStorage([...storage.values])),[]);
});

test('corrupt and newer-version libraries cannot be overwritten by save or clear callbacks',async()=>{
 const {WHITEBOARD_LIBRARY_KEY,loadWhiteboardLibrary,saveWhiteboardLibrary,clearWhiteboardLibrary}=await load();
 for(const raw of ['{broken',JSON.stringify({version:2,items:[]}),JSON.stringify({version:1,items:[item(),item()]}),JSON.stringify({version:1,items:[{...item(),created:-1}]})]){
  const storage=memoryStorage([[WHITEBOARD_LIBRARY_KEY,raw]]);
  assert.throws(()=>loadWhiteboardLibrary(storage),/损坏或不受支持/);
  assert.throws(()=>saveWhiteboardLibrary(storage,[item('replacement')]),/原数据未修改/);
  assert.throws(()=>clearWhiteboardLibrary(storage),/原数据未修改/);
  assert.equal(storage.getItem(WHITEBOARD_LIBRARY_KEY),raw);
 }
});

test('unsafe or unsupported library content is rejected without losing the previous library',async()=>{
 const {WHITEBOARD_LIBRARY_KEY,saveWhiteboardLibrary}=await load();
 const storage=memoryStorage();saveWhiteboardLibrary(storage,[item()]);const before=storage.getItem(WHITEBOARD_LIBRARY_KEY);
 const invalid=[
  {...item(),elements:[{...box(),link:'https://example.invalid'}]},
  {...item(),elements:[{...box(),type:'iframe'}]},
  {...item(),elements:[{...box(),type:'image',fileId:'remote'}]},
  {...item(),elements:[{...box(),strokeColor:'url(https://example.invalid)'}]},
  {...item(),elements:[{...box(),isDeleted:true}]},
  {...item(),elements:[box(),box()]},
  {...item(),elements:[{...box(),x:Infinity}]},
  {...item(),id:'__proto__'},
  {...item(),status:'unknown'},
 ];
 for(const value of invalid){assert.throws(()=>saveWhiteboardLibrary(storage,[value]));assert.equal(storage.getItem(WHITEBOARD_LIBRARY_KEY),before);}
});

test('library size, item count and geometry budgets are enforced',async()=>{
 const {WHITEBOARD_LIBRARY_KEY,MAX_WHITEBOARD_LIBRARY_BYTES,saveWhiteboardLibrary,loadWhiteboardLibrary}=await load();
 const storage=memoryStorage();
 assert.throws(()=>saveWhiteboardLibrary(storage,Array.from({length:101},(_,index)=>item('item-'+index))),/100 项/);
 assert.throws(()=>saveWhiteboardLibrary(storage,[{...item(),elements:Array.from({length:501},(_,index)=>box('shape-'+index))}]),/500/);
 assert.throws(()=>saveWhiteboardLibrary(storage,Array.from({length:11},(_,index)=>({...item('item-'+index),elements:Array.from({length:500},(_,shape)=>({id:'shape-'+shape,type:'rectangle',x:0,y:0,width:10,height:10,angle:0}))}))),/5000/);
 const manyText=Array.from({length:80},(_,index)=>({...item('item-'+index),elements:[{...box(),type:'text',text:'中'.repeat(10000)}]}));
 assert.throws(()=>saveWhiteboardLibrary(storage,manyText),/2 MiB/);
 const oversized=' '.repeat(MAX_WHITEBOARD_LIBRARY_BYTES+1);storage.setItem(WHITEBOARD_LIBRARY_KEY,oversized);
 assert.throws(()=>loadWhiteboardLibrary(storage),/损坏或不受支持/);
 assert.equal(storage.getItem(WHITEBOARD_LIBRARY_KEY),oversized);
});

test('storage permission and quota errors are visible and preserve the old value',async()=>{
 const {WHITEBOARD_LIBRARY_KEY,loadWhiteboardLibrary,saveWhiteboardLibrary,clearWhiteboardLibrary}=await load();
 const storage=memoryStorage();saveWhiteboardLibrary(storage,[item()]);const previous=storage.getItem(WHITEBOARD_LIBRARY_KEY);
 storage.setItem=()=>{throw Object.assign(new Error('quota'),{name:'QuotaExceededError'});};
 assert.throws(()=>saveWhiteboardLibrary(storage,[item('new')]),/未保存.*已有素材未修改/);
 assert.throws(()=>clearWhiteboardLibrary(storage),/未保存.*已有素材未修改/);
 assert.equal(storage.getItem(WHITEBOARD_LIBRARY_KEY),previous);
 assert.throws(()=>loadWhiteboardLibrary({getItem(){throw new Error('denied');}}),/无法读取/);
});
