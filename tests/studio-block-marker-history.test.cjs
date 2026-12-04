const test=require('node:test'),assert=require('node:assert/strict');
test('uses same Monaco edit edge to preserve bookmark and annotation through undo and redo',async()=>{
 const {BlockMarkerHistory}=await import('../src/studio/block-marker-history.mjs');
 const marks={bookmarks:[3,9],annotations:[{id:'a',line:5,text:'保留'}]},history=new BlockMarkerHistory();
 history.version=1;
 history.prepare(1,marks,new Map([[3,5],[5,3],[9,9]]));
 assert.equal(history.onChange(2,false,false,1,marks,()=>undefined),true);
 assert.deepEqual(marks,{bookmarks:[5,9],annotations:[{id:'a',line:3,text:'保留'}]});
 assert.equal(history.onChange(1,true,false,2,marks,()=>undefined),true);
 assert.deepEqual(marks.bookmarks,[3,9]);assert.equal(marks.annotations[0].line,5);
 assert.equal(history.onChange(2,false,true,1,marks,()=>undefined),true);
 assert.deepEqual(marks.bookmarks,[5,9]);assert.equal(marks.annotations[0].line,3);
});
test('a newly added bookmark at the same line is not the previous moved bookmark',async()=>{
 const {BlockMarkerHistory}=await import('../src/studio/block-marker-history.mjs');
 const marks={bookmarks:[3],annotations:[]},history=new BlockMarkerHistory();
 history.version=1;history.prepare(1,marks,new Map([[3,5]]));history.onChange(2,false,false,1,marks,()=>undefined);
 marks.bookmarks=[];history.sync(marks.bookmarks);
 marks.bookmarks=[5];history.sync(marks.bookmarks);
 history.onChange(1,true,false,2,marks,()=>7);
 assert.deepEqual(marks.bookmarks,[7]);
});
test('an insertion before a marked line moves its identity; append keeps the original line',async()=>{
 const {insertedLineMap}=await import('../src/studio/block-marker-history.mjs');
 assert.deepEqual([...insertedLineMap([2,4,8],4,1,9,'新增\n\n')],[[2,2],[4,6],[8,10]]);
 assert.deepEqual([...insertedLineMap([2,4,8],4,9,9,'\n\n新增\n')],[[2,2],[4,4],[8,11]]);
 assert.deepEqual([...insertedLineMap([1,2],1,1,4,'首段\r\n\r\n')],[[1,3],[2,4]]);
 assert.throws(()=>insertedLineMap([4],4,5,9,'\n新增\n'),/拆开/);
 assert.throws(()=>insertedLineMap([4],4,1,9,'黏到原行'),/拆开/);
});

test('a verified fence replacement retains its block mark and shifts untouched later marks',async()=>{
 const {BlockMarkerHistory,replacedVerifiedBlockLineMap}=await import('../src/studio/block-marker-history.mjs');
 const tab={bookmarks:[2,4,8],annotations:[{id:'after',line:10,text:'不动'}]};
 const map=replacedVerifiedBlockLineMap([2,4,8,10],4,6,'~~~echarts\n{\n "series": []\n}\n~~~');
 assert.deepEqual([...map],[[2,2],[4,4],[8,10],[10,12]]);
 assert.throws(()=>replacedVerifiedBlockLineMap([5],4,6,'~~~echarts\n{}\n~~~'),/无法安全定位/);
 assert.throws(()=>replacedVerifiedBlockLineMap([6],4,6,'~~~echarts\n{}\n~~~'),/无法安全定位/);
 const history=new BlockMarkerHistory();history.version=1;history.prepare(1,tab,map);
 const wrongAnchor=()=>999;
 history.onChange(2,false,false,1,tab,wrongAnchor);
 assert.deepEqual(tab.bookmarks,[2,4,10]);assert.equal(tab.annotations[0].line,12);
 history.onChange(1,true,false,2,tab,wrongAnchor);
 assert.deepEqual(tab.bookmarks,[2,4,8]);assert.equal(tab.annotations[0].line,10);
 history.onChange(2,false,true,1,tab,wrongAnchor);
 assert.deepEqual(tab.bookmarks,[2,4,10]);assert.equal(tab.annotations[0].line,12);
});
