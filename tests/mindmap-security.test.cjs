const test=require('node:test'),assert=require('node:assert/strict');
test('standalone plain trees retain styles while bound scenes keep smaller limits',async()=>{
 const {normalizePlainMindMap}=await import('../src/creative/mindmap-data.mjs');
 const plain={data:{text:'Root',fontSize:20,fillColor:'#ffffff'},children:[{data:{text:'Child',expand:true},children:[]}]};
 assert.deepEqual(normalizePlainMindMap(plain,true),plain);
 const larger={data:{text:'Root'},children:Array.from({length:501},(_,i)=>({data:{text:'N'+i},children:[]}))};
 assert.throws(()=>normalizePlainMindMap(larger));assert.equal(normalizePlainMindMap(larger,true).children.length,501);
 assert.throws(()=>normalizePlainMindMap({data:{text:'<img src=x>'},children:[]},true));
 assert.throws(()=>normalizePlainMindMap({data:{text:'Node',richText:true},children:[]},true));
});
test('legacy conversion preserves a new bounded tree without passing raw HTML or resource extensions',async()=>{
 const {convertLegacyMindMap}=await import('../src/creative/mindmap-data.mjs');
 const old={data:{text:'<b>Root</b>',richText:true,hyperlink:'https://example.invalid/',fontSize:20},children:[{data:{text:'Child',note:'<img src=x>'},children:[]}]};
 const converted=convertLegacyMindMap(old,html=>html.replace(/<[^>]*>/g,''));
 assert.equal(converted.source.data.text,'Root');assert.equal(converted.source.data.fontSize,20);assert.equal(converted.source.data.hyperlink,undefined);assert.equal(converted.source.children[0].data.note,undefined);assert.ok(converted.omitted.includes('富文本格式'));assert.ok(converted.omitted.includes('hyperlink'));assert.equal(old.data.richText,true);
});
