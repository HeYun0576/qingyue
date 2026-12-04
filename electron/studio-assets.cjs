const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const {SaxesParser}=require('saxes');
const MAX_IMAGE_BYTES=24*1024*1024;
const ID=/^[a-f0-9]{64}$/;
const MIME={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.bmp':'image/bmp','.svg':'image/svg+xml'};
const SVG_NAMESPACE='http://www.w3.org/2000/svg';
// Only static vector content is supported. Parse XML before checking values so
// numeric entities, namespaces and malformed markup cannot evade these rules.
const SVG_ELEMENTS=new Set(['svg','g','defs','desc','title','symbol','switch','path','rect','circle','ellipse','line','polyline','polygon','text','tspan','linearGradient','radialGradient','stop','clipPath','mask','pattern','marker']);
const SVG_ATTRIBUTES=new Set(('id class role aria-label aria-labelledby aria-hidden x y x1 y1 x2 y2 cx cy r rx ry width height viewBox preserveAspectRatio d points transform opacity fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset clip-rule clip-path mask marker marker-start marker-mid marker-end display visibility overflow color color-interpolation vector-effect paint-order shape-rendering text-rendering font-family font-size font-weight font-style font-variant font-stretch letter-spacing word-spacing text-anchor dominant-baseline alignment-baseline baseline-shift text-decoration textLength lengthAdjust dx dy rotate gradientUnits gradientTransform spreadMethod offset stop-color stop-opacity fx fy fr clipPathUnits maskUnits maskContentUnits patternUnits patternContentUnits patternTransform markerWidth markerHeight markerUnits refX refY orient').split(' '));
const LOCAL_PAINT_URL=/^url\(\s*#[\w.-]+\s*\)$/i;
function validStaticSvg(bytes){
 try{
  const source=new TextDecoder('utf-8',{fatal:true}).decode(bytes),parser=new SaxesParser({xmlns:true});
  let depth=0,elements=0;
  const reject=()=>{throw new Error('Unsupported SVG content');};
  parser.on('error',reject);
  parser.on('doctype',reject);
  parser.on('processinginstruction',reject);
  parser.on('xmldecl',declaration=>{if(declaration.version!=='1.0'||declaration.encoding&&!/^(?:utf-8|us-ascii)$/i.test(declaration.encoding))reject();});
  parser.on('opentag',element=>{
   depth+=1;elements+=1;
   if(depth>64||elements>50000||depth===1&&element.local!=='svg'||!SVG_ELEMENTS.has(element.local)||element.uri!==''&&element.uri!==SVG_NAMESPACE)reject();
   for(const attribute of Object.values(element.attributes)){
    if(attribute.uri==='http://www.w3.org/2000/xmlns/')continue;
    if(attribute.uri==='http://www.w3.org/XML/1998/namespace'&&['lang','space'].includes(attribute.local))continue;
    if(attribute.uri||!SVG_ATTRIBUTES.has(attribute.name))reject();
    const value=attribute.value.trim();
    // Backslashes introduce CSS escapes; the supported static subset does not
    // need them. Local paint servers remain available for gradients and masks.
    if(value.includes('\\')||/url\s*\(/i.test(value)&&!LOCAL_PAINT_URL.test(value))reject();
   }
  });
  parser.on('closetag',()=>{depth-=1;});
  parser.write(source).close();
  return elements>0&&depth===0;
 }catch{return false;}
}
function safeName(value){return path.basename(String(value||'image')).replace(/[\x00-\x1f<>:"|?*]/g,'_').replace(/[\\/]/g,'_').trim().slice(0,96)||'image';}
function validateImage(bytes,name){
 const ext=path.extname(name).toLowerCase(),mime=MIME[ext];
 if(!mime)throw new Error('仅支持 PNG、JPG、WebP、GIF、BMP 和 SVG 图片');
 if(!bytes.length||bytes.length>MAX_IMAGE_BYTES)throw new Error('图片大小必须在 1 B 至 24 MiB 之间');
 let valid=false;
 if(mime==='image/png')valid=bytes.length>=8&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 else if(mime==='image/jpeg')valid=bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 else if(mime==='image/gif')valid=['GIF87a','GIF89a'].includes(bytes.subarray(0,6).toString('ascii'));
 else if(mime==='image/webp')valid=bytes.length>=12&&bytes.subarray(0,4).toString('ascii')==='RIFF'&&bytes.subarray(8,12).toString('ascii')==='WEBP';
 else if(mime==='image/bmp')valid=bytes.subarray(0,2).toString('ascii')==='BM';
 else if(mime==='image/svg+xml')valid=validStaticSvg(bytes);
 if(!valid)throw new Error('图片内容与文件扩展名不匹配，或 SVG 含有不安全内容');
 return mime;
}
function createStudioAssetStore(getUserDataDirectory,fileAccess){
 let mutation=Promise.resolve();
 function serialize(operation){const result=mutation.then(operation);mutation=result.catch(()=>{});return result;}
 const root=()=>path.join(getUserDataDirectory(),'studio-assets');
 const indexPath=()=>path.join(root(),'index.json');
 async function ensure(){await fs.mkdir(root(),{recursive:true});}
 async function readIndex(){
  await ensure();
  try{
   const raw=await fs.readFile(indexPath(),'utf8');if(raw.length>4*1024*1024)throw new Error('素材库索引超过容量限制');
   const parsed=JSON.parse(raw);if(!Array.isArray(parsed))throw new Error('素材库索引格式错误');
   return parsed.filter(item=>item&&ID.test(item.id)&&MIME[item.extension]&&typeof item.name==='string'&&typeof item.mimeType==='string'&&Number.isSafeInteger(item.size)&&Number.isFinite(item.createdAt));
  }catch(error){if(error&&error.code==='ENOENT')return [];throw new Error('素材库索引损坏；原始图片未删除，请先备份 userData/studio-assets 后再修复。');}
 }
 async function writeIndex(items){
  await ensure();const target=indexPath(),temporary=target+'.'+crypto.randomBytes(6).toString('hex')+'.tmp';
  try{await fs.writeFile(temporary,JSON.stringify(items,null,2),{encoding:'utf8',flag:'wx'});await fs.rename(temporary,target);}
  catch(error){await fs.rm(temporary,{force:true}).catch(()=>{});throw error;}
 }
 async function list(){return (await readIndex()).sort((a,b)=>b.createdAt-a.createdAt).map(({id,name,mimeType,size,createdAt})=>({id,name,mimeType,size,createdAt}));}
 async function importFile(sourcePath){
  if(!fileAccess||typeof fileAccess.read!=='function')throw new Error('本地文件授权不可用');
  const resolved=await fileAccess.read(sourcePath),stats=await fs.stat(resolved);
  if(!stats.isFile()||stats.size<=0||stats.size>MAX_IMAGE_BYTES)throw new Error('请选择 24 MiB 以内的有效图片');
  const name=safeName(path.basename(resolved)),bytes=await fs.readFile(resolved),mimeType=validateImage(bytes,name);
  const id=crypto.createHash('sha256').update(bytes).digest('hex'),items=await readIndex(),existing=items.find(item=>item.id===id);
  // Content identity owns the storage path, even if a JPEG is renamed .jpg/.jpeg.
  const extension=existing?.extension||path.extname(name).toLowerCase();
  const directory=path.join(root(),id.slice(0,2));await fs.mkdir(directory,{recursive:true});
  const fileName=id+extension,target=path.join(directory,fileName);
  await fs.writeFile(target,bytes).catch(async error=>{if(error.code!=='EEXIST')throw error;});
  const record={id,name,mimeType,extension,size:bytes.length,createdAt:existing?.createdAt||Date.now(),fileName};
  await writeIndex([...items.filter(item=>item.id!==id),record]);
  return {id,name,mimeType,size:record.size,createdAt:record.createdAt};
 }
 async function read(id){
  if(typeof id!=='string'||!ID.test(id))throw new Error('素材编号无效');
  const items=await readIndex(),record=items.find(item=>item.id===id);if(!record)throw new Error('素材不存在或已删除');
  const directory=path.resolve(root(),id.slice(0,2)),target=path.resolve(directory,id+record.extension);
  if(path.dirname(target)!==directory)throw new Error('素材路径无效');
  const stats=await fs.stat(target);if(!stats.isFile()||stats.size!==record.size||stats.size>MAX_IMAGE_BYTES)throw new Error('素材文件已变化或超过容量限制');
  const bytes=await fs.readFile(target);return {id:record.id,name:record.name,mimeType:record.mimeType,size:record.size,bytes:new Uint8Array(bytes)};
 }
 async function remove(id){
  if(typeof id!=='string'||!ID.test(id))throw new Error('素材编号无效');
  const items=await readIndex(),record=items.find(item=>item.id===id);if(!record)return false;
  const target=path.join(root(),id.slice(0,2),id+record.extension);
  // Publish the removal before deleting bytes; a failed index write must leave the existing asset readable.
  await writeIndex(items.filter(item=>item.id!==id));
  // A locked orphan is safer than reverting to a dead index entry.
  await fs.rm(target,{force:true}).catch(()=>{});return true;
 }
 return {list,importFile:source=>serialize(()=>importFile(source)),read:id=>serialize(()=>read(id)),remove:id=>serialize(()=>remove(id))};
}
module.exports={createStudioAssetStore,validateImage,MAX_IMAGE_BYTES};
