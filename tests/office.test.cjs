const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const ExcelJS = require('exceljs');
const { parseExcelInput, readDocx, writeDocx, readXlsx, writeXlsx, searchOffice } = require('../electron/office.cjs');

test('Word lightweight writer produces a readable DOCX', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'qingyue-word-'));
  const target = path.join(directory, 'sample.docx');
  await writeDocx(target, [
    { type: 'heading', level: 1, runs: [{ text: '轻阅测试标题', bold: true }] },
    { type: 'paragraph', runs: [{ text: '正文内容' }] },
    { type: 'bullet', runs: [{ text: '列表项目' }] },
  ]);
  const reopened = await readDocx(target);
  assert.match(reopened.html, /轻阅测试标题/);
  assert.match(reopened.html, /正文内容/);
  assert.ok(reopened.size > 5000);
});

test('Word table export repeats the header on continuation pages without copying or dropping data rows', async (t) => {
  const JSZip = require(require.resolve('jszip', { paths: [path.dirname(require.resolve('exceljs'))] }));
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'qingyue-word-table-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const target = path.join(directory, 'long-table.docx');
  const ids = Array.from({ length: 64 }, (_, index) => 'ROW-' + String(index + 1).padStart(3, '0'));
  await writeDocx(target, [{
    type: 'table',
    rows: [[{ text: '编号' }, { text: '项目说明' }], ...ids.map((id, index) => [
      { text: id }, { text: index === 18 ? '这一行用来检查内容换行。'.repeat(10) : '测试内容' },
    ])],
  }]);
  const zip = await JSZip.loadAsync(await fs.readFile(target));
  const xml = await zip.file('word/document.xml').async('string');
  const rows = xml.match(/<w:tr(?:\s[^>]*)?>[\s\S]*?<\/w:tr>/g);
  assert.equal(rows.length, 65);
  assert.match(rows[0], /<w:tblHeader(?: w:val="(?:true|1|on)")?\s*\/>/);
  assert.match(rows[0], /项目说明/);
  assert.ok(rows.slice(1).every(row => !row.includes('<w:tblHeader')));
  assert.deepEqual(rows.slice(1).map(row => row.match(/ROW-\d{3}/)?.[0]), ids);
  assert.match(xml, /这一行用来检查内容换行。/);
});

test('real XLSX preserves expressions and separates valid saved formula results for charts', async (t) => {
  const {xlsxChartRows,xlsxChartFormulaNote}=await import('../src/studio/studio-spec.mjs');
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'qingyue-xlsx-formulas-'));
  t.after(()=>fs.rm(directory,{recursive:true,force:true}));
  const file=path.join(directory,'formula.xlsx'),workbook=new ExcelJS.Workbook(),sheet=workbook.addWorksheet('汇总');
  sheet.addRow(['名称','金额','零值','无缓存','错误','普通文本','假值']);
  sheet.addRow(['汇总',{formula:'21*2',result:42},{formula:'1-1',result:0},{formula:'1+3'},{formula:'1/0',result:{error:'#DIV/0!'}},'=手工文本',{formula:'1=2',result:false}]);
  await workbook.xlsx.writeFile(file);
  const bytes=await fs.readFile(file),{sheets:[reopened]}=await readXlsx(file);
  const [,amount,zero,missing,failed,plain,bool]=reopened.rows[1];
  assert.equal(amount.value,'=21*2');
  assert.equal(zero.cachedFormulaResult,'0');
  assert.equal(bool.cachedFormulaResult,'false');
  assert.equal(missing.cachedFormulaResult,null);
  assert.equal(failed.cachedFormulaResult,null);
  assert.equal(Object.hasOwn(plain,'cachedFormulaResult'),false);
  assert.deepEqual(xlsxChartRows(reopened)[1],['汇总','42','0','=1+3','=1/0','=手工文本','false']);
  assert.match(xlsxChartFormulaNote(reopened),/重算并保存/);
  assert.match(xlsxChartFormulaNote({rows:[[amount,zero,plain]]}),/上次保存/);
  assert.deepEqual(await fs.readFile(file),bytes);
});

test('XLSX chart import ignores style-only padding but not real data outside the preview',async t=>{
  const {xlsxChartRows,tableFromRows}=await import('../src/studio/studio-spec.mjs');
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'qingyue-xlsx-format-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const file=path.join(dir,'padded.xlsx'),book=new ExcelJS.Workbook();
  const styled=book.addWorksheet('空白格式'),data=book.addWorksheet('超限数据');
  for(const sheet of [styled,data]){
    sheet.addRows([['月份','数值'],['一月',42],['二月',0]]);
    sheet.getCell('AZ2').font={bold:true};
    sheet.getCell('AZ510').numFmt='0.00';
  }
  data.getCell('B520').value=0;
  await book.xlsx.writeFile(file);
  const {sheets:[safe,clipped]}=await readXlsx(file);
  assert.equal(safe.truncated,true);
  assert.equal(safe.chartDataTruncated,false);
  assert.equal(clipped.chartDataTruncated,true);
  assert.equal(safe.columnCount,52);
  assert.deepEqual(tableFromRows(xlsxChartRows(safe)),{columns:['月份','数值'],rows:[['一月','42'],['二月','0']]});
  assert.throws(()=>xlsxChartRows(clipped),/超过读取限制/);
});

test('Excel lightweight reader and writer preserve sheets and apply edits', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'qingyue-excel-'));
  const source = path.join(directory, 'source.xlsx');
  const target = path.join(directory, 'copy.xlsx');
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('预算');
  sheet.addRow(['项目', '金额']);
  sheet.addRow(['设计', 1200]);
  await workbook.xlsx.writeFile(source);
  const opened = await readXlsx(source);
  assert.equal(opened.sheets[0].rows[1][1].value, '1200');
  await writeXlsx(target, source, [{ sheetName: '预算', row: 2, column: 2, value: '1688' }]);
  const reopened = await readXlsx(target);
  assert.equal(reopened.sheets[0].rows[1][1].value, '1688');
});

test('Excel input conversion keeps formulas and typed values', () => {
  assert.deepEqual(parseExcelInput('=SUM(A1:A3)'), { formula: 'SUM(A1:A3)' });
  assert.equal(parseExcelInput('42.5'), 42.5);
  assert.equal(parseExcelInput('TRUE'), true);
  assert.equal(parseExcelInput('文字'), '文字');
});

test('Office search indexes Word paragraphs and Excel cells', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'qingyue-office-search-'));
  const docxPath = path.join(directory, 'notes.docx');
  await writeDocx(docxPath, [{ type: 'paragraph', runs: [{ text: '项目关键字在这里' }] }]);
  assert.equal((await searchOffice(docxPath, '关键字'))[0].officeKind, 'docx');
  const xlsxPath = path.join(directory, 'data.xlsx');
  const workbook = new ExcelJS.Workbook(); workbook.addWorksheet('数据').getCell('B3').value = '关键字'; await workbook.xlsx.writeFile(xlsxPath);
  const result = (await searchOffice(xlsxPath, '关键字'))[0];
  assert.equal(result.sheetName, '数据'); assert.equal(result.row, 3); assert.equal(result.cellColumn, 2);
});

test('Word exporter includes PNG image resources', async () => {
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'qy-word-image-'));
  try {
    const target=path.join(directory,'image.docx');
    await writeDocx(target,[{type:'image',data:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWZkAAAAASUVORK5CYII='}]);
    const reopened=await readDocx(target);
    assert.match(reopened.html,/data:image\/png;base64,/);
  } finally { await fs.rm(directory,{recursive:true,force:true}); }
});

test('standard and publication Word writers encode the authored break without copying renderer page fragments', async t=>{
  const JSZip=require(require.resolve('jszip',{paths:[path.dirname(require.resolve('exceljs'))]}));
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'qingyue-word-break-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const {PUBLICATION_PRESETS}=await import('../electron/studio-publication.mjs');
  for(const [name,settings] of [['plain.docx',undefined],['publication.docx',{...PUBLICATION_PRESETS.minimal,title:'正文测试',cover:false,toc:false}]]){
    const file=path.join(dir,name);
    await writeDocx(file,[
      {type:'paragraph',runs:[{text:'FIRST_PAGE'}]},
      {type:'page-break'},
      {type:'paragraph',runs:[{text:'SECOND_PAGE'}]},
      {type:'table',rows:[[{text:'ROW_HEAD'}],[{text:'ROW_ONLY'}]]},
    ],settings);
    const xml=await (await JSZip.loadAsync(await fs.readFile(file))).file('word/document.xml').async('string');
    assert.match(xml,/FIRST_PAGE[\s\S]*?<w:br w:type="page"\s*\/>[\s\S]*?SECOND_PAGE/);
    assert.equal((xml.match(/<w:br w:type="page"/g)||[]).length,1);
    assert.equal((xml.match(/ROW_ONLY/g)||[]).length,1);
    assert.match(xml,/<w:tblHeader/);
    assert.doesNotMatch(xml,/分页符|qy-page-break/);
  }
});

test('Word export uses one built-in heading style per level and a declared CJK face', async t=>{
  const JSZip=require(require.resolve('jszip',{paths:[path.dirname(require.resolve('exceljs'))]}));
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'qingyue-word-font-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const file=path.join(dir,'heading.docx');
  await writeDocx(file,[{type:'heading',level:2,runs:[{text:'一、本周概览'}]}]);
  const zip=await JSZip.loadAsync(await fs.readFile(file));
  const styles=await zip.file('word/styles.xml').async('string');
  const doc=await zip.file('word/document.xml').async('string');
  const face=process.platform==='darwin'?'PingFang SC':process.platform==='linux'?'Noto Sans CJK SC':'Microsoft YaHei';
  for(const id of ['Heading1','Heading2','Heading3']){
    const style=styles.match(new RegExp('<w:style [^>]*w:styleId="'+id+'"[^>]*>[\\s\\S]*?</w:style>','g'))||[];
    assert.equal(style.length,1,id);
    assert.ok(style[0].includes('w:eastAsia="'+face+'"'),style[0]);
  }
  assert.match(doc,/<w:pStyle w:val="Heading2"\/>/);
  assert.match(doc,/一、本周概览/);
});
