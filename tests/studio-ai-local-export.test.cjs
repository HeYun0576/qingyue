const test=require('node:test'),assert=require('node:assert/strict');
const mod=import('../src/studio/ai-local-export.mjs');
test('local export accepts explicit standalone commands only',async()=>{
 const {parseStudioLocalExport:parse}=await mod;
 assert.equal(parse('导出 PDF'),'pdf');
 assert.equal(parse('请把当前文档导出成 Word 文件。'),'docx');
 assert.equal(parse('导出当前文档为 Markdown'),'md');
 assert.equal(parse('Please export the current document as HTML.'),'html');
 for(const s of ['请不要导出 PDF','对比修改后再导出 PDF','把这个文件导出到 D:\\临时目录\\稿件.pdf','导出 PDF 并发送给别人','导出 CSV 表格','举例说明如何说“导出 PDF”'])assert.equal(parse(s),undefined,s);
});
test('edit-then-export recognizes only explicit trailing local export',async()=>{
 const {splitStudioEditExport:split,parseStudioLocalExport:parse}=await mod;
 assert.deepEqual(split('请润色当前段落，然后导出 PDF'),{edit:'请润色当前段落',format:'pdf'});
 assert.deepEqual(split('把第一段缩短；改完后导出 Word。'),{edit:'把第一段缩短',format:'docx'});
 assert.equal(parse('润色正文，然后导出 PDF'),undefined);
 for(const s of ['解释一下怎么润色，然后导出 PDF','润色正文，然后导出 PDF 到桌面','润色正文，不要导出 PDF','生成示例「修改正文，然后导出 PDF」','请只预览效果，然后导出 PDF','润色正文，然后导出 PDF 并发给小李','润色正文，如果有效再导出 PDF','润色两段和不要导出，然后导出 PDF'])assert.equal(split(s),undefined,s);
});
test('local publication check only accepts literal read-only commands',async()=>{
 const {isStudioLocalCheck:check}=await mod;
 for(const s of ['检查文档','帮我检查一下这篇文档的排版。','出版预检','排版自检！'])assert.equal(check(s),true,s);
 for(const s of ['检查文档并修复','不要检查文档','检查外部文档','检查正文正确性','请检查数据','打印检查文档','你能解释检查文档吗'])assert.equal(check(s),false,s);
});
