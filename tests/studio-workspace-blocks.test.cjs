const test=require('node:test');
const assert=require('node:assert/strict');
const md=require('markdown-it')();
const {workspaceBlocks,changeWorkspaceBlock}=require('../src/studio/workspace-blocks.mjs');
const {sceneBindings,encodeScene}=require('../src/studio/scenes.mjs');
const {mindMapSnapshot}=require('../src/studio/studio-spec.mjs');
const parse=source=>md.parse(source,{});
const id='a'.repeat(32);
test('workspace blocks move and delete independent Markdown units without swallowing fenced content',()=>{
 const fixture='# 标题\n\n一段正文\n\n- 甲\n- 乙\n\n~~~text\n保留的代码\n~~~\n';
 const moved=changeWorkspaceBlock(fixture,parse,{type:'move',line:5,target:1,before:true});
 assert.equal(moved,'- 甲\n- 乙\n\n# 标题\n\n一段正文\n\n~~~text\n保留的代码\n~~~\n');
 const removed=changeWorkspaceBlock(moved,parse,{type:'delete',line:6});
 assert.ok(!removed.includes('一段正文')&&removed.includes('保留的代码'));
 const protectedSource='# 标题\n\n[key]: https://example.com\n\n正文\n';
 assert.throws(()=>changeWorkspaceBlock(protectedSource,parse,{type:'move',line:1,target:5,before:false}),/受保护/);
});
test('moving, styling, or deleting an editable fishbone snapshot keeps its hidden source atomic',()=>{
 const data={layout:'fishbone',data:{text:'问题'},children:[{data:{text:'原因'},children:[]}]};
 const scene=encodeScene('mindmap','qy-studio-scene-'+id,data,mindMapSnapshot(data).markdown);
 const src='# 前\n\n'+scene.snippet+'\n\n尾段\n';
 const sized=changeWorkspaceBlock(src,parse,{type:'style',line:3,id,width:62,align:'right'});
 const sizedBlock=workspaceBlocks(sized,parse).find(c=>c.line===3);
 assert.equal(sizedBlock.width,62);assert.equal(sizedBlock.align,'right');
 assert.equal(sceneBindings(sized,parse(sized)).length,1);
 const tail=workspaceBlocks(sized,parse).at(-1);
 const moved=changeWorkspaceBlock(sized,parse,{type:'move',line:3,target:tail.line,before:false});
 assert.ok(moved.startsWith('# 前\n\n尾段\n\n'));
 assert.equal(sceneBindings(moved,parse(moved))[0].source.layout,'fishbone');
 assert.equal(workspaceBlocks(moved,parse).at(-1).width,62);
 const deleted=changeWorkspaceBlock(moved,parse,{type:'delete',line:5});
 assert.doesNotMatch(deleted,/qy-studio-/);assert.match(deleted,/尾段/);
});
test('deleting a styled block cannot accidentally delete a separate ordinary reference',()=>{
 const source='![图例][figure]\n\n[figure]: https://example.com/image.png\n\n结尾\n';
 const resized=changeWorkspaceBlock(source,parse,{type:'style',line:1,id,width:38,align:'left'});
 const gone=changeWorkspaceBlock(resized,parse,{type:'delete',line:1});
 assert.match(gone,/\[figure\]: https:\/\/example.com/);assert.match(gone,/结尾/);
});
test('media drag can update order and custom horizontal position in the same transaction',()=>{
 const src='# 开头\n\n![图例](./diagram.png)\n\n尾段\n';
 const resized=changeWorkspaceBlock(src,parse,{type:'style',line:3,id,width:44,align:'center'});
 const end=workspaceBlocks(resized,parse).at(-1);
 const moved=changeWorkspaceBlock(resized,parse,{type:'move',line:3,target:end.line,before:false,position:67,id});
 assert.match(moved,/尾段\s+!\[图例\]/);
 assert.equal(workspaceBlocks(moved,parse).at(-1).align,'x67');
 assert.equal(workspaceBlocks(moved,parse).at(-1).width,44);
});

test('duplicate preserves native table rows and gives whiteboard/width records independent identifiers',()=>{
 const key='qy-image-'+'0'.repeat(64),second='b'.repeat(32);
 const scene=encodeScene('whiteboard','qy-studio-scene-'+id,{elements:[{id:'shape',type:'rectangle',x:10,y:20,width:60,height:40,angle:0}],appState:{viewBackgroundColor:'#ffffff'}},'![白板快照]['+key+']');
 const fixture='| 标题 | 数据 |\n| --- | --- |\n| [名称] | 42 |\n\n'+scene.snippet;
 const withWidth=changeWorkspaceBlock(fixture,parse,{type:'style',line:5,id,width:61,align:'right'});
 const copy=changeWorkspaceBlock(withWidth,parse,{type:'duplicate',line:5,id:second});
 const binding=sceneBindings(copy,parse(copy));
 assert.deepEqual(binding.map(s=>s.id),['qy-studio-scene-'+id,'qy-studio-scene-'+second]);
 assert.deepEqual(binding.map(s=>s.source.elements[0].type),['rectangle','rectangle']);
 const blocks=workspaceBlocks(copy,parse);
 assert.deepEqual(blocks.filter(b=>b.media).map(b=>[b.width,b.align]),[[61,'right'],[61,'right']]);
 const tables=changeWorkspaceBlock(copy,parse,{type:'duplicate',line:1});
 assert.equal(parse(tables).filter(x=>x.type==='table_open').length,2);
 assert.equal(sceneBindings(tables,parse(tables)).length,2);
});

test('everyday block controls remain available past 500 paragraphs without widening the arranger',()=>{
 const {scanDocument}=require('../src/studio/document-layout.mjs');
 const {visualTextTargets}=require('../src/studio/visual-text.mjs');
 const src=Array.from({length:510},(_,i)=>'段落 '+(i+1)).join('\n\n');
 assert.equal(workspaceBlocks(src,parse).length,510);
 assert.equal(visualTextTargets(src,parse).length,510);
 assert.throws(()=>scanDocument(src,parse),/500 个内容块/);
 const moved=changeWorkspaceBlock(src,parse,{type:'move',line:1019,target:1017,before:true});
 assert.match(moved,/段落 508\n\n段落 510\n\n段落 509$/);
 const tooMany=Array.from({length:5001},(_,i)=>'段落 '+(i+1)).join('\n\n');
 assert.throws(()=>workspaceBlocks(tooMany,parse),/超过 5000 个内容块/);
});

test('marked move maps a chart interior, crossed repeated text, and untouched suffix by provenance',()=>{
 const {planWorkspaceBlockChange}=require('../src/studio/workspace-blocks.mjs');
 const src='# 标题\n\n重复段\n\n~~~echarts\n{\n  "series": []\n}\n~~~\n\n重复段\n\n最后段\n';
 const result=planWorkspaceBlockChange(src,parse,{type:'move',line:5,target:11,before:false},[3,7,11,13,13]);
 assert.deepEqual([...result.lineMap],[[3,3],[7,9],[11,5],[13,13]]);
 assert.match(result.source,/重复段\n\n重复段\n\n~~~echarts/);
});

test('marked layout, duplication and deletion shift unaffected lines or reject lost identity',()=>{
 const {planWorkspaceBlockChange}=require('../src/studio/workspace-blocks.mjs');
 const source='前文\n\n![图例](./diagram.png)\n\n结尾\n';
 const resized=planWorkspaceBlockChange(source,parse,{type:'style',line:3,id,width:50,align:'right'},[1,3,4,5]);
 assert.deepEqual([...resized.lineMap],[[1,1],[3,3],[4,6],[5,7]]);
 const copied=planWorkspaceBlockChange(source,parse,{type:'duplicate',line:3},[3,5]);
 assert.deepEqual([...copied.lineMap],[[3,3],[5,7]]);
 const deleted=planWorkspaceBlockChange(source,parse,{type:'delete',line:3},[1,5]);
 assert.deepEqual([...deleted.lineMap],[[1,1],[5,5]]);
 assert.throws(()=>planWorkspaceBlockChange(source,parse,{type:'delete',line:3},[3]),/书签或批注/);
 assert.throws(()=>planWorkspaceBlockChange(resized.source,parse,{type:'style',line:3,id,width:100,align:'center'},[5]),/书签或批注/);
 assert.throws(()=>planWorkspaceBlockChange(source,parse,{type:'move',line:3,target:5,before:false},[4]),/书签或批注/);
});

test('identical-card mark-only swaps refuse rather than mutating outside source undo',()=>{
 const {planWorkspaceBlockChange}=require('../src/studio/workspace-blocks.mjs');
 const src='重复内容\n\n重复内容\n\n保留末段\n';
 const op={type:'move',line:1,target:3,before:false};
 assert.equal(planWorkspaceBlockChange(src,parse,op).source,src);
 assert.throws(()=>planWorkspaceBlockChange(src,parse,op,[1]),/无法安全撤销/);
 assert.deepEqual([...planWorkspaceBlockChange(src,parse,op,[5]).lineMap],[[5,5]]);
});
