const test=require('node:test');const assert=require('node:assert/strict');const MarkdownIt=require('markdown-it');
const md=new MarkdownIt(),parse=s=>md.parse(s,{});
const {newCanvasPage,newPageCanvas,serializePageCanvas,splitPageCanvas}=require('../src/studio/page-canvas-model.mjs');
const {projectPageFlow,applyPageFlow,pageFlowLayout,migrateLegacyPageFlow}=require('../src/studio/shared-page-flow.mjs');
const base=(id,more={})=>({id,kind:'text',x:20,y:30,width:250,height:80,text:'新增文字',fill:'#55aaff',...more});
const members=d=>d.pages.flatMap(p=>p.items);
const sample='{"series":[{"type":"bar","data":[1,2]}]}';
test('project native Markdown heading/table/list/text/chart without copying into layout; free movement keeps body byte-optimal',()=>{
 const source='# 项目\r\n\r\n开场段\r\n\r\n|甲|乙|\r\n|---|---|\r\n|1|2|\r\n\r\n- one\r\n- two\r\n\r\n~~~echarts\r\n'+sample+'\r\n~~~\r\n';
 const previous=projectPageFlow(source,parse);
 const items=members(previous);
 assert.deepEqual(items.map(i=>i.kind),['text','text','markdown','markdown','chart']);
 assert.match(items[2].markdownSource,/\|甲\|乙/);
 const draft=structuredClone(previous),moved=draft.pages[0].items.shift(),page=newCanvasPage('自定义页');
 page.items.push({...moved,x:480,y:150});draft.pages.push(page);
 const result=applyPageFlow(source,parse,previous,draft);
 assert.equal(result.source,source);
 assert.equal(members(result.canvas).find(i=>i.id===moved.id).x,480);
 for(const item of members(result.layout)){assert.equal(item.text,'');assert.ok(item.ref);assert.ok(!item.chartSource&&!item.markdownSource);}
 const wire=splitPageCanvas(serializePageCanvas(source,result.layout));
 assert.equal(wire.body,source);
 assert.deepEqual(pageFlowLayout(projectPageFlow(wire.body,parse,wire.canvas)),result.layout);
});
test('renaming a heading, inserting text and deleting a paragraph alters the single Markdown source only',()=>{
 const source='# 项目\r\n\r\n第一段\r\n\r\n原文引用\r\n';
 const previous=projectPageFlow(source,parse),draft=structuredClone(previous),all=members(draft);
 all[0].text='保留标题层级';draft.pages[0].items=draft.pages[0].items.filter(i=>i.id!==all[1].id);
 draft.pages[0].items.push(base('new',{text:'第一行\n# 不应成为标题'}));
 const result=applyPageFlow(source,parse,previous,draft);
 assert.match(result.source,/^# 保留标题层级\r\n/);
 assert.ok(!result.source.includes('第一段'));assert.match(result.source,/原文引用/);
 assert.deepEqual(members(result.canvas).map(i=>i.text),['保留标题层级','原文引用','第一行\n# 不应成为标题']);
 assert.equal(parse(result.source).filter(t=>t.type==='heading_open').length,1);
 assert.throws(()=>applyPageFlow(source.replace('原文引用','外部改动'),parse,previous,draft),/已变化/);
});
test('add editable chart and shapes, then edit source properties; positions stay only in metadata',()=>{
 const source='已有段落',before=projectPageFlow(source,parse),edit=structuredClone(before);
 edit.pages[0].items.push(base('shape',{kind:'ellipse',fill:'#abcdef'}),base('bar',{kind:'chart',chartKind:'echarts',chartSource:sample}));
 let out=applyPageFlow(source,parse,before,edit);
 assert.match(out.source,/data-qy-page-shape="ellipse"/);
 assert.match(out.source,/~~~echarts/);
 const draft=structuredClone(out.canvas),shape=members(draft).find(x=>x.id==='shape'),bar=members(draft).find(x=>x.id==='bar');
 shape.fill='#112233';shape.x=555;bar.chartSource=sample.replace('[1,2]','[3,4]');
 out=applyPageFlow(out.source,parse,out.canvas,draft);
 assert.match(out.source,/fill="#112233"/);assert.match(out.source,/\[3,4\]/);
 assert.equal(members(out.canvas).find(i=>i.id==='shape').x,555);
 assert.doesNotMatch(JSON.stringify(out.layout),/112233|series|已有段落/);
});
test('compound block writes keep type and surrounding structure; unclosed fences and colliding references fail safely',()=>{
 const s='开头\n\n- A\n- B\n\n结束',before=projectPageFlow(s,parse),draft=structuredClone(before);
 members(draft)[1].markdownSource='- C\n- D';
 const updated=applyPageFlow(s,parse,before,draft);
 assert.equal(updated.source,'开头\n\n- C\n- D\n\n结束');
 members(draft)[1].markdownSource='### 错误类型';assert.throws(()=>applyPageFlow(s,parse,before,draft),/原有结构/);
 members(draft)[1].ref=members(draft)[2].ref;assert.throws(()=>applyPageFlow(s,parse,before,draft),/重复|冲突/);
 const fenced='开头\n\n~~~markdown\n# 未闭合的正文';
 const old=projectPageFlow(fenced,parse),add=structuredClone(old);
 assert.ok(members(old).at(-1).locked);
 add.pages[0].items.push(base('a'));
 assert.throws(()=>applyPageFlow(fenced,parse,old,add),/相邻 Markdown/);
 const remove=structuredClone(old);remove.pages[0].items.pop();assert.throws(()=>applyPageFlow(fenced,parse,old,remove),/受保护/);
});
test('ordinary Markdown edits update one source title at the same anchor; duplicates are never mistaken for each other',()=>{
 const s='第一段\n\n同名\n\n同名\n\n结尾',original=projectPageFlow(s,parse),placement=structuredClone(original);
 members(placement)[1].x=51;members(placement)[2].x=443;
 const stored=pageFlowLayout(placement);
 let projected=projectPageFlow(s.replace('第一段','新标题'),parse,stored);
 assert.equal(members(projected).find(i=>i.id===members(original)[0].id).text,'新标题');
 assert.deepEqual(members(projected).filter(i=>i.text==='同名').map(i=>i.x),[51,443]);
 projected=projectPageFlow('插入新段\n\n'+s,parse,stored);
 assert.ok(members(projected).some(i=>i.id===members(original)[0].id));
 assert.ok(!members(projected).some(i=>i.id===members(original)[1].id||i.id===members(original)[2].id));
});
test('confirmed legacy migration retains original pages and appends old content once, without reordering original body',()=>{
 const legacy=newPageCanvas();legacy.pages[0].title='原第 1 页';legacy.pages[0].items.push(base('legacy',{x:555,text:'旧独立画布'}));
 const original='# 正文\r\n\r\n保留原始内容';
 const update=migrateLegacyPageFlow(original,parse,legacy);
 assert.ok(update.source.startsWith(original));
 assert.equal(update.source.split('旧独立画布').length,2);
 assert.equal(update.canvas.pages.at(-1).title,'原第 1 页');
 assert.equal(members(update.canvas).find(i=>i.id==='legacy').x,555);
 assert.equal(projectPageFlow(update.source,parse,update.layout).pages.length,update.canvas.pages.length);
 assert.throws(()=>migrateLegacyPageFlow(update.source,parse,update.canvas),/已合并/);
});

test('explicit duplication copies a compound only from an eligible exact original',()=>{
 const source='正文\n\n- 任务一\n- 任务二',before=projectPageFlow(source,parse),draft=structuredClone(before);
 const original=members(draft)[1],copy={...original,id:'copy'};delete copy.ref;
 draft.pages[0].items.push(copy);
 const saved=applyPageFlow(source,parse,before,draft);
 assert.equal(saved.source.split('任务一').length,3);
 assert.equal(members(saved.canvas).at(-1).kind,'markdown');
 assert.notEqual(members(saved.canvas).at(-1).ref.index,original.ref.index);
 copy.markdownSource='- 非原文';assert.throws(()=>applyPageFlow(source,parse,before,draft),/正文中创建/);
});

test('new page projection starts in original reading order before users move blocks',()=>{
 const s='# 项目周报\n\n摘要\n\n## 本周工作\n\n- 上线\n- 复核',d=projectPageFlow(s,parse);
 assert.deepEqual(members(d).map(i=>i.ref.index),[0,1,2,3]);
 for(const page of d.pages)for(let i=1;i<page.items.length;i++){
  const a=page.items[i-1],b=page.items[i];assert.ok(b.y>=a.y+a.height);
 }
 assert.equal(applyPageFlow(s,parse,d,structuredClone(d)).source,s);
});
