const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const MAX_IMAGE_BYTES=24*1024*1024;
const ID=/^[a-f0-9]{64}$/;
const MIME={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.bmp':'image/bmp','.svg':'image/svg+xml'};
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
 else if(mime==='image/svg+xml'){
  const source=bytes.toString('utf8');
  valid=/<svg\b/i.test(source)&&!/<script\b|<style\b|<foreignObject\b|<iframe\b|javascript:|\son[a-z]+\s*=|style\s*=|(?:href|xlink:href)\s*=|url\s*\(/i.test(source);
 }
 if(!valid)throw new Error('图片内容与文件扩展名不匹配，或 SVG 含有不安全内容');
 return mime;
}
function createStudioAssetStore(getUserDataDirectory,fileAccess){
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
  await fs.writeFile(temporary,JSON.stringify(items,null,2),'utf8');await fs.rename(temporary,target);
 }
 async function list(){return (await readIndex()).sort((a,b)=>b.createdAt-a.createdAt).map(({id,name,mimeType,size,createdAt})=>({id,name,mimeType,size,createdAt}));}
 async function importFile(sourcePath){
  if(!fileAccess||typeof fileAccess.read!=='function')throw new Error('本地文件授权不可用');
  const resolved=await fileAccess.read(sourcePath),stats=await fs.stat(resolved);
  if(!stats.isFile()||stats.size<=0||stats.size>MAX_IMAGE_BYTES)throw new Error('请选择 24 MiB 以内的有效图片');
  const name=safeName(path.basename(resolved)),bytes=await fs.readFile(resolved),mimeType=validateImage(bytes,name),extension=path.extname(name).toLowerCase();
  const id=crypto.createHash('sha256').update(bytes).digest('hex'),items=await readIndex(),existing=items.find(item=>item.id===id);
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
  await fs.rm(target,{force:true});await writeIndex(items.filter(item=>item.id!==id));return true;
 }
 return {list,importFile,read,remove};
}
module.exports={createStudioAssetStore,validateImage,MAX_IMAGE_BYTES};
