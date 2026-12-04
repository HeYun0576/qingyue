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

test('radial maps connect all boxes instead of stopping in the whitespace',async()=>{
 const {WHITEBOARD_ASSETS}=await import('../src/studio/whiteboard-assets.mjs');
 for(const id of ['mindmap-radial','meeting-map']){
  const scene=WHITEBOARD_ASSETS.find(x=>x.id===id).create(120,100);
  const boxes=scene.filter(x=>x.type==='rectangle');
  const lines=scene.filter(x=>x.type==='line');
  assert.equal(boxes.length,4);assert.equal(lines.length,4);
  for(const box of boxes)assert.ok(lines.some(line=>line.points.some(([x,y])=>{
   x+=line.x;y+=line.y;
   return (x===box.x||x===box.x+box.width)&&y>box.y&&y<box.y+box.height;
  })),id+': disconnected branch');
 }
});

test('whiteboard node text is owned by its shape; framing headings stay out of the content',()=>{
 const scene=id=>WHITEBOARD_ASSETS.find(x=>x.id===id).create(120,100);
 const radial=scene('mindmap-radial');
 const nodes=radial.filter(x=>['rectangle','ellipse'].includes(x.type));
 assert.equal(nodes.length,5);
 assert.equal(radial.filter(x=>x.type==='text').length,0);
 for(const node of nodes){assert.ok(node.label.text);assert.equal(node.label.textAlign,'center');assert.equal(node.label.verticalAlign,'middle');}
 for(const [id,heading] of [['swimlane-2','业务团队'],['checklist','检查清单']]){
  const elements=scene(id);
  const label=elements.find(e=>e.type==='text'&&e.text===heading);
  assert.ok(label&&label.y>100&&label.y<140);
  assert.equal(elements.find(e=>e.type==='rectangle').label,undefined);
 }
});
