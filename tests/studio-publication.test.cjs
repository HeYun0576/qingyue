const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const load=()=>import('../electron/studio-publication.mjs');
const settings=async(overrides={})=>{const s=await load();return {...s.PUBLICATION_PRESETS.report,title:'网络报告',subtitle:'示例',author:'作者',organization:'单位',date:'2026-11-30',header:'页眉',footer:'页脚',...overrides};};
test('publication settings are bounded and styles never retain report metadata',async()=>{
  const s=await load();const p=s.normalizePublication(await settings());assert.equal(p.title,'网络报告');
  const style=s.publicationStyle(p);assert.equal(style.title,undefined);assert.equal(style.author,undefined);assert.equal(style.header,undefined);assert.equal(style.logoPng,undefined);assert.equal(style.watermark,undefined);
  for(const invalid of [{title:''},{marginMm:0},{accent:'url(https://invalid)'},{paper:'A3'},{fontPt:100},{cover:'true'},{header:'x\nx'},{lineHeight:9},{logoPng:'data:bad'},{watermark:'a\nb'}])assert.throws(()=>s.normalizePublication({...p,...invalid}));
});
test('page geometry and PDF templates use allowed paper sizes and escape text',async()=>{
  const s=await load(),p=await settings({paper:'Letter',orientation:'landscape',header:'<script>alert(1)</script>',footer:'A & B',marginMm:25});
  const g=s.publicationGeometry(p),o=s.pdfPublicationOptions(p);assert.ok(g.widthMm>g.heightMm);assert.equal(g.contentWidthMm,g.widthMm-50);assert.equal(o.landscape,true);assert.equal(o.pageSize,'Letter');assert.ok(o.headerTemplate.includes('&lt;script&gt;'));assert.ok(!o.headerTemplate.includes('<script>'));assert.ok(o.footerTemplate.includes('class="pageNumber"'));assert.deepEqual(s.headingNumbers([1,2,2,3,1,2]),['1','1.1','1.2','1.2.1','2','2.1']);assert.deepEqual(s.headingNumbers([2,4,3,1,3]),['1','1.1','1.2','2','2.1']);
});
test('professional Word publication produces cover, outline, page geometry and headers/footers',async()=>{
  const {writeDocx,readDocx}=require('../electron/office.cjs');
  const JSZip=require(require.resolve('jszip',{paths:[path.dirname(require.resolve('exceljs'))]}));
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'qy-pub-word-'));
  try{
    const dest=path.join(dir,'report.docx');
    await writeDocx(dest,[{type:'heading',level:1,runs:[{text:'1 正文标题'}]},{type:'paragraph',runs:[{text:'可编辑内容'}]}],await settings({orientation:'landscape',logoPng:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWZkAAAAASUVORK5CYII=',watermark:'内部资料'}));
    const result=await readDocx(dest);assert.match(result.html,/网络报告/);assert.match(result.html,/可编辑内容/);assert.match(result.html,/目录/);
    const zip=await JSZip.loadAsync(await fs.readFile(dest));const xml=await zip.file('word/document.xml').async('string');
    assert.match(xml,/w:orient="landscape"/);assert.ok(Object.keys(zip.files).some(name=>/^word\/media\/.+\.png$/.test(name)));assert.match(xml,/w:pageBreakBefore/);
    const header=await zip.file('word/header1.xml').async('string'),footer=await zip.file('word/footer1.xml').async('string');
    assert.match(header,/页眉/);assert.match(footer,/页脚/);assert.match(footer,/PAGE/);
  }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('standard Word page layout uses paper geometry without adding publication content',async()=>{
  const {writeDocx,readDocx}=require('../electron/office.cjs');
  const JSZip=require(require.resolve('jszip',{paths:[path.dirname(require.resolve('exceljs'))]}));
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'qy-layout-word-'));
  try{
    const dest=path.join(dir,'layout.docx');
    const content=[{type:'heading',level:1,runs:[{text:'仅保留原文标题'}]},{type:'paragraph',runs:[{text:'正文继续可编辑'}]}];
    await writeDocx(dest,content,undefined,undefined,{paper:'Letter',orientation:'landscape',marginMm:25});
    const result=await readDocx(dest);assert.match(result.html,/仅保留原文标题/);assert.match(result.html,/正文继续可编辑/);assert.doesNotMatch(result.html,/页面排版|目录/);
    const zip=await JSZip.loadAsync(await fs.readFile(dest));const xml=await zip.file('word/document.xml').async('string');
    assert.match(xml,/<w:pgSz w:w="15840" w:h="12240" w:orient="landscape"\/>/);
    assert.match(xml,/<w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417"/);
    assert.ok(!Object.keys(zip.files).some(name=>/^word\/(?:header|footer)\d+\.xml$/.test(name)));
    await assert.rejects(writeDocx(path.join(dir,'bad.docx'),content,undefined,undefined,{paper:'A4',orientation:'portrait',marginMm:0}),/页边距/);
  }finally{await fs.rm(dir,{recursive:true,force:true});}
});
