const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const JSZip=require(require.resolve('jszip',{paths:[path.dirname(require.resolve('exceljs'))]}));
const {inspectOfficeArchive}=require('../electron/office-budget.cjs');
const minimal=async(extra={})=>{const z=new JSZip();z.file('[Content_Types].xml','<Types/>');z.file('word/document.xml','<document/>');for(const [name,value] of Object.entries(extra))z.file(name,value);return z.generateAsync({type:'nodebuffer',compression:'DEFLATE'});};
test('office preflight validates legitimate packages and rejects over-budget decompressed content',async()=>{
 assert.ok(inspectOfficeArchive(await minimal(),'docx').entries>=2);
 const bomb=await minimal({'word/media/oversized.bin':Buffer.alloc(16*1024*1024+1,0)});assert.throws(()=>inspectOfficeArchive(bomb,'docx'),/解压容量超限/);
 assert.throws(()=>inspectOfficeArchive(awaitable(),'docx'));function awaitable(){return Buffer.from('not an archive');}
 const dtd=await minimal({'word/custom.xml':'<!DOCTYPE x [<!ENTITY y "test">]><x>&y;</x>'});assert.throws(()=>inspectOfficeArchive(dtd,'docx'),/DTD/);
 const wrong=await minimal();assert.throws(()=>inspectOfficeArchive(wrong,'xlsx'),/结构缺失/);
});
test('forged central uncompressed size cannot bypass actual inflation limit',async()=>{
 const zip=await minimal({'word/media/test.bin':Buffer.alloc(8192,65)}),eocd=zip.length-22,offset=zip.readUInt32LE(eocd+16);let cursor=offset;
 for(let i=0;i<zip.readUInt16LE(eocd+10);i++){
  const n=zip.readUInt16LE(cursor+28),name=zip.subarray(cursor+46,cursor+46+n).toString('utf8');
  if(name==='word/media/test.bin'){const local=zip.readUInt32LE(cursor+42);zip.writeUInt32LE(2,cursor+24);zip.writeUInt32LE(2,local+22);break;}
  cursor+=46+n+zip.readUInt16LE(cursor+30)+zip.readUInt16LE(cursor+32);
 }
 assert.throws(()=>inspectOfficeArchive(zip,'docx'),/解压大小|本地大小/);
});
test('sparse worksheet addresses and aggregate workbook budgets are bounded',async()=>{
 const z=new JSZip();z.file('[Content_Types].xml','<Types/>');z.file('xl/workbook.xml','<workbook/>');z.file('xl/worksheets/sheet1.xml','<worksheet><sheetData><row r="999999"><c r="XFD999999"/></row></sheetData></worksheet>');
 const bytes=await z.generateAsync({type:'nodebuffer',compression:'DEFLATE'});assert.throws(()=>inspectOfficeArchive(bytes,'xlsx'),/行号超限|地址超限/);
});
