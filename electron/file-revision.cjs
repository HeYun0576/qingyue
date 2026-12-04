const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {createReadStream}=require('node:fs');
const queues=new Map();
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const conflict=()=>new Error('QY_FILE_CONFLICT：磁盘文件已变化或不可读取，未覆盖原文件');
async function revisionOfFile(file,max=256*1024*1024){
  const st=await fs.lstat(file);if(!st.isFile()||st.isSymbolicLink()||st.size>max)throw conflict();
  const h=crypto.createHash('sha256');let size=0;
  for await(const chunk of createReadStream(file)){size+=chunk.length;if(size>max)throw conflict();h.update(chunk);}
  return h.digest('hex');
}
// Serialize writes originating from this process. The disk fingerprint check
// happens after the temporary file is complete, just before rename. External
// processes cannot be locked portably; this is optimistic conflict protection.
async function writeVersioned(file,bytes,expectedRevision){
  const resolved=path.resolve(file),key=process.platform==='win32'?resolved.toLowerCase():resolved;
  if(expectedRevision!==undefined&&(typeof expectedRevision!=='string'||! /^[a-f0-9]{64}$/.test(expectedRevision)))throw conflict();
  const previous=queues.get(key)||Promise.resolve();
  const operation=previous.catch(()=>{}).then(async()=>{
    const temporary=path.join(path.dirname(resolved),'.qingyue-'+crypto.randomUUID()+'.tmp');
    try{
      await fs.writeFile(temporary,bytes,{flag:'wx'});
      const target=await fs.lstat(resolved).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
      if(target&&(!target.isFile()||target.isSymbolicLink()))throw conflict();
      if(expectedRevision!==undefined){
        let actual;try{actual=await revisionOfFile(resolved);}catch{throw conflict();}
        if(actual!==expectedRevision)throw conflict();
      }
      await fs.rename(temporary,resolved);
      const st=await fs.stat(resolved);
      return {path:resolved,name:path.basename(resolved),size:bytes.length,modifiedAt:st.mtimeMs,revision:digest(bytes)};
    }finally{await fs.unlink(temporary).catch(()=>{});}
  });
  queues.set(key,operation);
  try{return await operation;}finally{if(queues.get(key)===operation)queues.delete(key);}
}
module.exports={digest,revisionOfFile,writeVersioned};
