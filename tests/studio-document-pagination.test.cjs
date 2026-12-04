const test=require('node:test');
const assert=require('node:assert/strict');
const api=import('../src/studio/pagination-plan.mjs');

test('physical sheet plan preserves ordinary block order and heading affinity',async()=>{
 const {planPhysicalSheets}=await api;
 assert.deepEqual(planPhysicalSheets([{height:72},{height:15,heading:true},{height:20},{height:50}],100),[
  {entries:[{index:0}],overflow:false},{entries:[{index:1},{index:2},{index:3}],overflow:false},
 ]);
});
test('an empty document has one sheet and unbreakable content is flagged without dropping it',async()=>{
 const {planPhysicalSheets}=await api;
 assert.deepEqual(planPhysicalSheets([{height:12},{height:120},{height:14}],100),[
  {entries:[{index:0}],overflow:false},{entries:[{index:1}],overflow:true},{entries:[{index:2}],overflow:false},
 ]);
 assert.deepEqual(planPhysicalSheets([],100),[{entries:[],overflow:false}]);
});
test('paper settings are bounded and reuse the native publication geometry',async()=>{
 const {pagePreferences}=await api;
 const {PUBLICATION_PRESETS,publicationGeometry,pdfPublicationOptions}=await import('../electron/studio-publication.mjs');
 assert.deepEqual(pagePreferences({paper:'x',orientation:'x',marginMm:17}),{paper:'A4',orientation:'portrait',marginMm:20});
 const style={...PUBLICATION_PRESETS.minimal,...pagePreferences({paper:'Letter',orientation:'landscape',marginMm:25}),title:'测试',pageNumbers:false};
 const g=publicationGeometry(style),pdf=pdfPublicationOptions(style);
 assert.deepEqual([g.widthMm,g.heightMm,g.contentWidthMm,g.contentHeightMm],[279.4,215.9,229.39999999999998,165.9]);
 assert.equal(pdf.landscape,true);assert.equal(pdf.preferCSSPageSize,true);
});

test('physical pagination fills available rows and repeats overhead without duplicating row ranges',async()=>{
 const {planPhysicalSheets}=await import('../src/studio/pagination-plan.mjs');
 const plan=planPhysicalSheets([
  {height:22,heading:true},
  {height:106,table:{overhead:16,rows:[18,31,22,4,15]}},
  {height:20},
 ],70);
 assert.deepEqual(plan,[
  {entries:[{index:0},{index:1,from:0,to:1}],overflow:false},
  {entries:[{index:1,from:1,to:3}],overflow:false},
  {entries:[{index:1,from:3,to:5},{index:2}],overflow:false},
 ]);
});

test('heading moves together with the first fitting portion of a table',async()=>{
 const {planPhysicalSheets}=await import('../src/studio/pagination-plan.mjs');
 const plan=planPhysicalSheets([
  {height:40},
  {height:15,heading:true},
  {height:75,table:{overhead:15,rows:[20,20,20]}},
 ],70);
 assert.deepEqual(plan.map(p=>p.entries),[[{index:0}],[{index:1},{index:2,from:0,to:2}],[{index:2,from:2,to:3}]]);
});

test('explicit beginning, consecutive and trailing breaks each add physical pages',async()=>{
 const {planPhysicalSheets}=await import('../src/studio/pagination-plan.mjs');
 assert.deepEqual(planPhysicalSheets([{break:true,height:0},{height:20},{break:true,height:0},{break:true,height:0}],60),[
  {entries:[],overflow:false,breakAfter:0},{entries:[{index:1}],overflow:false,breakAfter:2},
  {entries:[],overflow:false,breakAfter:3},{entries:[],overflow:false},
 ]);
});

test('an oversized row stays whole and one explicit break adds only one blank final page',async()=>{
 const {planPhysicalSheets}=await import('../src/studio/pagination-plan.mjs');
 assert.deepEqual(planPhysicalSheets([{height:150,table:{overhead:10,rows:[30,110]}},{break:true,height:0}],70),[
  {entries:[{index:0,from:0,to:1}],overflow:false},{entries:[{index:0,from:1,to:2}],overflow:true,breakAfter:1},
  {entries:[],overflow:false},
 ]);
});
