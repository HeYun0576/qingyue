// Validate compressed Office packages before either Mammoth or ExcelJS
// receives them. Read the exact validated bytes; no reopen-by-path race.
const fs=require('node:fs/promises'),zlib=require('node:zlib');
const MIB=1024*1024,MAX_ARCHIVE=25*MIB,MAX_ENTRY=16*MIB,MAX_TOTAL=96*MIB,MAX_ENTRIES=2048;
const fail=reason=>{throw Error('Office 文档安全容量检查失败：'+reason);};
function need(ok,reason){if(!ok)fail(reason);}
const u16=(b,i)=>b.readUInt16LE(i),u32=(b,i)=>b.readUInt32LE(i);
function xmlText(bytes){
 if(bytes.length>=2&&bytes[0]===255&&bytes[1]===254)return new TextDecoder('utf-16le',{fatal:true}).decode(bytes);
 if(bytes.length>=2&&bytes[0]===254&&bytes[1]===255)return new TextDecoder('utf-16be',{fatal:true}).decode(bytes);
 if(bytes[0]===60&&bytes[1]===0)return new TextDecoder('utf-16le',{fatal:true}).decode(bytes);
 if(bytes[0]===0&&bytes[1]===60)return new TextDecoder('utf-16be',{fatal:true}).decode(bytes);
 return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}
function columnNumber(s){let n=0;for(const c of s)n=n*26+c.charCodeAt(0)-64;return n;}
function inspectSheet(xml,state){
 let rows=0,cells=0;
 for(const match of xml.matchAll(/<(?:[\w.-]+:)?(row|c)(?=[\s/>])([^<>]*?)>/g)){
  const type=match[1],attr=match[2],ref=/\br\s*=\s*["']([^"']+)["']/.exec(attr)?.[1];
  if(type==='row'){
   need(++rows<=200000,'工作表行数超限');
   if(ref!==undefined)need(/^\d{1,6}$/.test(ref)&&Number(ref)>=1&&Number(ref)<=200000,'工作表行号超限');
  }else{
   need(++cells<=250000,'工作表单元格数量超限');
   if(ref!==undefined){const m=/^([A-Z]{1,3})([1-9]\d{0,5})$/i.exec(ref);need(m&&columnNumber(m[1].toUpperCase())<=2048&&Number(m[2])<=200000,'工作表单元格地址超限');}
  }
 }
 state.cells+=cells;need(state.cells<=300000,'工作簿总单元格数量超限');
}
function inspectOfficeArchive(bytes,kind){
 need(Buffer.isBuffer(bytes)&&bytes.length>=22&&bytes.length<=MAX_ARCHIVE,'文件不是受支持的 Office ZIP 或压缩体积超限');
 let eocd=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){
  if(u32(bytes,i)===0x06054b50&&i+22+u16(bytes,i+20)===bytes.length){eocd=i;break;}
 }
 need(eocd>=0,'ZIP 目录缺失');
 need(u16(bytes,eocd+4)===0&&u16(bytes,eocd+6)===0,'不支持多卷 ZIP');
 const count=u16(bytes,eocd+10),cdSize=u32(bytes,eocd+12),cdOffset=u32(bytes,eocd+16);
 need(count>0&&count<=MAX_ENTRIES&&u16(bytes,eocd+8)===count&&cdOffset+cdSize===eocd,'ZIP64、多卷或目录规模无效');
 let cursor=cdOffset,total=0,sheets=0;const names=new Set(),intervals=[],state={cells:0};
 for(let i=0;i<count;i++){
  need(cursor+46<=eocd&&u32(bytes,cursor)===0x02014b50,'中央目录记录损坏');
  const flags=u16(bytes,cursor+8),method=u16(bytes,cursor+10),crc=u32(bytes,cursor+16),compressed=u32(bytes,cursor+20),declared=u32(bytes,cursor+24);
  const nameLength=u16(bytes,cursor+28),extra=u16(bytes,cursor+30),comment=u16(bytes,cursor+32),local=u32(bytes,cursor+42);
  const end=cursor+46+nameLength+extra+comment;
  need(end<=eocd&&nameLength>0&&nameLength<=1024&&u16(bytes,cursor+34)===0,'目录路径或大小异常');
  need(!(flags&0x2041)&&[0,8].includes(method),'不支持加密或特殊压缩算法');
  need(((u32(bytes,cursor+38)>>>16)&0xf000)!==0xa000,'拒绝 ZIP 符号链接');
  const nameBytes=bytes.subarray(cursor+46,cursor+46+nameLength),name=new TextDecoder('utf-8',{fatal:true}).decode(nameBytes);
  need(!/^[\\/]|[:\\\x00-\x1f]/.test(name)&&!name.split('/').some(n=>n==='..'||n==='.'),'ZIP 路径无效');
  need(!names.has(name.toLowerCase()),'ZIP 重复路径');names.add(name.toLowerCase());
  need(declared<=MAX_ENTRY&&total+declared<=MAX_TOTAL,'解压容量超限');total+=declared;
  need(local+30<=cdOffset&&u32(bytes,local)===0x04034b50,'本地文件头异常');
  const ln=u16(bytes,local+26),le=u16(bytes,local+28),data=local+30+ln+le,stop=data+compressed;
  need(u16(bytes,local+6)===flags&&u16(bytes,local+8)===method&&ln===nameLength&&data<=cdOffset&&stop<=cdOffset&&bytes.subarray(local+30,local+30+ln).equals(nameBytes),'本地文件头与目录不一致');
  let recordEnd=stop;
  if(flags&8){
   let descriptor=stop;need(descriptor+12<=cdOffset,'ZIP 数据描述符截断');
   if(u32(bytes,descriptor)===0x08074b50){descriptor+=4;need(descriptor+12<=cdOffset,'ZIP 数据描述符截断');}
   need(u32(bytes,descriptor)===crc&&u32(bytes,descriptor+4)===compressed&&u32(bytes,descriptor+8)===declared,'ZIP 数据描述符与目录不一致');
   recordEnd=descriptor+12;
  }else need(u32(bytes,local+14)===crc&&u32(bytes,local+18)===compressed&&u32(bytes,local+22)===declared,'本地大小与目录不一致');
  intervals.push([local,recordEnd]);
  // Declared sizes are untrusted. Verify actual decompressed bytes using a
  // hard output cap before allowing the downstream parser to open the archive.
  let raw;
  try{raw=method===0?bytes.subarray(data,stop):zlib.inflateRawSync(bytes.subarray(data,stop),{maxOutputLength:Math.max(1,declared)});}
  catch{fail('压缩数据损坏或实际解压大小超限');}
  need(raw.length===declared,'实际解压大小与目录不符');
  if(/\.(?:xml|rels)$/i.test(name)){
   const xml=xmlText(raw);need(!/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml),'拒绝 XML DTD 或实体声明');
   if(kind==='xlsx'&&/^xl\/worksheets\/[^/]+\.xml$/i.test(name)){need(++sheets<=32,'工作表数量超过32');inspectSheet(xml,state);}
  }
  cursor=end;
 }
 need(cursor===eocd,'中央目录尾部异常');
 intervals.sort((a,b)=>a[0]-b[0]);for(let i=1;i<intervals.length;i++)need(intervals[i][0]>=intervals[i-1][1],'ZIP 文件记录重叠');
 need(names.has('[content_types].xml')&&names.has(kind==='docx'?'word/document.xml':'xl/workbook.xml'),'Office 文档结构缺失');
 if(kind==='xlsx')need(sheets>0,'工作簿缺少工作表');
 return {entries:count,uncompressedBytes:total,sheets,cells:state.cells};
}
async function readOfficeBytes(file,kind){
 const fd=await fs.open(file,'r');
 try{
  const before=await fd.stat();need(before.isFile()&&before.size>0&&before.size<=MAX_ARCHIVE,'压缩文档超过25 MiB或文件类型无效');
  const buffer=Buffer.allocUnsafe(before.size);let offset=0;
  while(offset<buffer.length){const {bytesRead}=await fd.read(buffer,offset,buffer.length-offset,offset);need(bytesRead>0,'读取期间文件被截断');offset+=bytesRead;}
  const after=await fd.stat();need(after.size===before.size&&after.mtimeMs===before.mtimeMs,'文件读取期间已变化');
  inspectOfficeArchive(buffer,kind);return {buffer,stats:after};
 }finally{await fd.close();}
}
module.exports={inspectOfficeArchive,readOfficeBytes};
