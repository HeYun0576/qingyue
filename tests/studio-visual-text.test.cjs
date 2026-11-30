const test=require('node:test'),assert=require('node:assert/strict'),MarkdownIt=require('markdown-it');
const md=new MarkdownIt({linkify:true,typographer:true}),parse=s=>md.parse(s,{});
const load=()=>import('../src/studio/visual-text.mjs');
test('visual edits replace only a validated Markdown source range',async()=>{
  const {visualTextTargets,applyVisualTextEdit}=await load();
  const source='# Title\n\nA **bold** and _italic_ word.\n\n- First item\n- Second item\n\n| Name | Value |\n| --- | --- |\n| A | 42 |\n\nEnd';
  const targets=visualTextTargets(source,parse);
  assert.ok(targets.some(t=>t.kind==='heading'));assert.ok(targets.some(t=>t.kind==='list'));
  assert.equal(targets.filter(t=>t.kind==='cell').length,4);
  const p=targets.find(t=>t.kind==='paragraph'&&t.raw.startsWith('A '));
  assert.ok(p.runs.some(r=>r.marks.includes('strong')));
  const edited=applyVisualTextEdit(source,parse,p,[{text:'Updated ',marks:[]},{text:'bold',marks:['strong']},{text:' text.',marks:[]}]);
  assert.equal(edited.source,source.replace('A **bold** and _italic_ word.','Updated **bold** text.'));
  const cell=visualTextTargets(edited.source,parse).find(t=>t.kind==='cell'&&t.raw==='42');
  assert.equal(applyVisualTextEdit(edited.source,parse,cell,[{text:'99',marks:[]}]).source,edited.source.replace('| A | 42 |','| A | 99 |'));
  const item=visualTextTargets(source,parse).find(t=>t.kind==='list');
  assert.equal(applyVisualTextEdit(source,parse,item,[{text:'New item',marks:[]}]).source,source.replace('- First item','- New item'));
});
test('complex syntax and protected ranges are not flattened',async()=>{
  const {visualTextTargets,applyVisualTextEdit}=await load();
  const source='# H\n\n[link](https://example.com)\n\nFormula $x$\n\n![Old](image.png)\n\n- [x] task\n\n> quote\n\nPlain\n\n'+String.fromCharCode(96).repeat(3)+'json\n{}';
  const targets=visualTextTargets(source,parse);
  assert.ok(!targets.some(t=>t.raw.includes('[link]')||t.raw.includes('$x$')||t.raw.includes('[x]')||t.raw.includes('quote')));
  const image=targets.find(t=>t.kind==='image');assert.ok(image);
  assert.equal(applyVisualTextEdit(source,parse,image,[{text:'New alt',marks:[]}]).source,source.replace('![Old]','![New alt]'));
  const plain=targets.find(t=>t.raw==='Plain');assert.throws(()=>applyVisualTextEdit(source,parse,plain,[{text:'',marks:[]}]));
  assert.throws(()=>applyVisualTextEdit('Extra\n\n'+source,parse,plain,[{text:'Changed',marks:[]}]));
});
test('format changes are checked against inline semantic round-trip',async()=>{
  const {visualTextTargets,applyVisualTextEdit,readInlineRuns}=await load();
  const source='## Hello\n\nText.';
  const p=visualTextTargets(source,parse).find(t=>t.kind==='paragraph');
  const next=applyVisualTextEdit(source,parse,p,[{text:'A ',marks:[]},{text:'bold',marks:['strong']},{text:' and ',marks:[]},{text:'italic',marks:['em']}]);
  assert.deepEqual(readInlineRuns(next.text),[{text:'A ',marks:[]},{text:'bold',marks:['strong']},{text:' and ',marks:[]},{text:'italic',marks:['em']}]);
  assert.throws(()=>applyVisualTextEdit(source,parse,p,[{text:'Two\nlines',marks:[]}]));
});

test('document-wide reference links, footnotes and formulas are not flattened',async()=>{
  const {visualTextTargets,readInlineRuns}=await load();
  const source='[ref]: https://example.com\n\nSee [label][ref].\n\nPlain \\[bracket\\] and \\$ sign.\n\n| A | B |\n| --- | --- |\n| [label][ref] | 3 |';
  const targets=visualTextTargets(source,parse);
  assert.ok(!targets.some(t=>t.raw.includes('[label][ref]')));
  assert.ok(targets.some(t=>t.raw.includes('bracket')));
  assert.equal(readInlineRuns('Backslash \\\\[ref]'),null);
});
