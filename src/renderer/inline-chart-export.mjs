// Chart rendering produces inline SVG and PNG. Decode locally rather than
// asking the browser to fetch a data URL from the application origin.
const limit=64*1024*1024;
export function inlineChartBytes(uri,extension){
 if(typeof uri!=='string'||uri.length>limit*3+80)throw Error('图表数据超过导出容量限制');
 const comma=uri.indexOf(',');
 const match=comma>0?/^data:(image\/svg\+xml|image\/png)(?:;charset=utf-8)?(;base64)?$/i.exec(uri.slice(0,comma)):null;
 const expected=extension==='png'?'image/png':extension==='svg'?'image/svg+xml':'';
 if(!match||match[1].toLowerCase()!==expected||expected==='image/png'&&!match[2])throw Error('图表导出格式无效');
 const payload=uri.slice(comma+1);
 let bytes;
 try{
  if(match[2]){
   if(payload.length>Math.ceil(limit/3)*4)throw Error('too large');
   bytes=Uint8Array.from(atob(payload),glyph=>glyph.charCodeAt(0));
  }else bytes=new TextEncoder().encode(decodeURIComponent(payload));
 }catch{throw Error('图表数据无法解码');}
 if(!bytes.length||bytes.length>limit)throw Error('图表数据为空或超过导出容量限制');
 return bytes;
}
