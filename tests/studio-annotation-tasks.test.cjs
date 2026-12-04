const test=require('node:test'),assert=require('node:assert/strict');
test('annotation task export includes bounded current line context and no full document',async()=>{
  const {annotationTasks}=await import('../src/studio/annotation-tasks.mjs');
  const secret='not included in the task',id='qy-image-'+'a'.repeat(64);
  const text=annotationTasks('report.md','Title\nCurrent line\n'+secret+'\n['+id+']: data:image/png;base64,abc',[{line:4,text:'检查图片'},{line:2,text:'补充说明'},{line:99,text:'核对定位'}]);
  assert.match(text,/第 2 行/);assert.match(text,/Current line/);assert.match(text,/补充说明/);assert.match(text,/行定位已失效/);assert.ok(!text.includes(secret));assert.ok(!text.includes('base64,abc'));assert.ok(text.indexOf('补充说明')<text.indexOf('检查图片'));
});
