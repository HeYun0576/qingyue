const {test}=require('node:test');
const assert=require('node:assert/strict');
const {MINDMAP_LAYOUTS,normalizePlainMindMap}=require('../src/creative/mindmap-data.mjs');
const {normalizeScene}=require('../src/studio/scenes.mjs');
const root={data:{text:'主题'},children:[{data:{text:'分支'}}]};
test('editing layout is allowlisted and stores the same nodes in standalone and document format',()=>{
 for(const [id] of MINDMAP_LAYOUTS){
  assert.deepEqual(normalizeScene('mindmap',{...root,layout:id}),{...root,layout:id});
  assert.deepEqual(normalizePlainMindMap({root,layout:id},true),{...root,layout:id});
 }
 assert.deepEqual(normalizePlainMindMap(root),root);
 assert.throws(()=>normalizePlainMindMap({...root,layout:'unsupported'}),/布局/);
 assert.throws(()=>normalizePlainMindMap({...root,children:[{data:{text:'错'},layout:'fishbone'}]}),/扩展/);
});

test('selected structures remain visible in the Markdown snapshot and restore from it',()=>{
 const {mindMapSnapshot}=require('../src/studio/studio-spec.mjs');
 const {encodeScene}=require('../src/studio/scenes.mjs');
 const tree={data:{text:'主题'},children:[{data:{text:'分支一'}},{data:{text:'分支二'}}]};
 const baseline=mindMapSnapshot(tree);
 assert.equal(mindMapSnapshot({...tree,layout:'mindMap'}).markdown,baseline.markdown);
 for(const [layout,label] of MINDMAP_LAYOUTS.slice(1)){
  const shaped={...tree,layout},snapshot=mindMapSnapshot(shaped);
  const config=JSON.parse(snapshot.source);
  assert.equal(config.title.subtext,label);
  assert.equal(config.series[0].layout,'none');
  assert.ok(config.series[0].data.every(n=>Number.isFinite(n.x)&&Number.isFinite(n.y)));
  assert.equal(encodeScene('mindmap','qy-studio-scene-'+('f'.repeat(32)),shaped,snapshot.markdown).source.layout,layout);
 }
 const fish=JSON.parse(mindMapSnapshot({...tree,layout:'fishbone'}).source).series[0];
 assert.ok(fish.data.find(n=>n.id==='n2').y<0&&fish.data.find(n=>n.id==='n3').y>0);
 assert.ok(fish.links.some(e=>e.source==='j0'&&e.target==='j1'));
});
