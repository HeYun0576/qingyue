const test=require('node:test');
const assert=require('node:assert/strict');
const core=import('../electron/search-core.mjs');
test('literal search is case-insensitive, safe for regex characters and preserves UTF-16 offsets',async()=>{
  const {findLiteral}=await core;
  assert.deepEqual(findLiteral('甲 Alpha alpha A+B a+b','alpha').matches,[{start:2,end:7},{start:8,end:13}]);
  assert.deepEqual(findLiteral('A+B a+b','a+b',true).matches,[{start:4,end:7}]);
  assert.deepEqual(findLiteral('😀 网络网络','网络').matches,[{start:3,end:5},{start:5,end:7}]);
  assert.equal(findLiteral('abc','').matches.length,0);
  assert.equal(findLiteral('abc','[').matches.length,0);
  assert.deepEqual(findLiteral('aaaa','a',false,2),{matches:[{start:0,end:1},{start:1,end:2}],truncated:true});
});
test('navigation wraps and snippets retain distant hits',async()=>{
  const {wrapMatch,firstAtOrAfter,searchSnippet}=await core;
  assert.equal(wrapMatch(0,-1,3),2);assert.equal(wrapMatch(2,1,3),0);assert.equal(wrapMatch(-1,1,0),-1);
  assert.equal(firstAtOrAfter([{start:0,end:2},{start:4,end:6}],2),1);
  assert.match(searchSnippet('x'.repeat(1000)+'关键词',1000,1003),/关键词$/);
});
