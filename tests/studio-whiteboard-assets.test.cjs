const test=require('node:test');
const assert=require('node:assert/strict');
const {WHITEBOARD_ASSETS,createWhiteboardAssetElements}=require('../src/studio/whiteboard-assets.mjs');

test('whiteboard module library contains a broad set of editable local vector templates',()=>{
 assert.ok(WHITEBOARD_ASSETS.length>=20);
 assert.equal(new Set(WHITEBOARD_ASSETS.map(item=>item.id)).size,WHITEBOARD_ASSETS.length);
 const types=new Set(['rectangle','ellipse','diamond','arrow','line','text']);
 for(const asset of WHITEBOARD_ASSETS){
  assert.ok(asset.name&&asset.category&&asset.description);
  const elements=asset.create(120,80);
  assert.ok(elements.length>=2&&elements.length<=100,asset.id);
  for(const element of elements){
   assert.ok(types.has(element.type),asset.id+': '+element.type);
   assert.ok(Number.isFinite(element.x)&&Number.isFinite(element.y),asset.id);
   if(element.width!==undefined)assert.ok(element.width>=0,asset.id);
   if(element.height!==undefined)assert.ok(element.height>=0,asset.id);
  }
 }
});

test('whiteboard module helper converts a selected template at the requested canvas position',()=>{
 const asset=WHITEBOARD_ASSETS[0];
 const result=createWhiteboardAssetElements(asset.id,elements=>elements,240,180);
 assert.ok(result.length>0);
 assert.ok(result.every(element=>element.x>=240&&element.y>=180));
 assert.throws(()=>createWhiteboardAssetElements('missing',elements=>elements),/找不到白板素材/);
});
