const fs=require('node:fs/promises'),path=require('node:path');
const {inside}=require('./media-access.cjs');
const {writeVersioned}=require('./file-revision.cjs');
const key=p=>process.platform==='win32'?p.toLowerCase():p;
const same=(a,b)=>key(a)===key(b);
function absolute(p){if(typeof p!=='string'||p.length>32768||p.includes('\0')||!path.isAbsolute(p))throw Error('需要本地绝对路径');return path.resolve(p);}
async function realFile(p){const actual=await fs.realpath(absolute(p));if(!(await fs.stat(actual)).isFile())throw Error('不是文件');return actual;}
async function realFolder(p){const actual=await fs.realpath(absolute(p));if(!(await fs.stat(actual)).isDirectory())throw Error('不是文件夹');return actual;}
async function targetPath(p){
 p=absolute(p);const parent=await realFolder(path.dirname(p)),target=path.join(parent,path.basename(p));
 const stat=await fs.lstat(target).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
 if(stat&&(!stat.isFile()||stat.isSymbolicLink()||!same(await fs.realpath(target),target)))throw Error('拒绝写入链接或非普通文件');
 return target;
}
function createFileAccess(dataPath){
 const files=new Map(),folders=new Map(),outputs=new Map();
 let queue=Promise.resolve();
 const grantFile=(p,writable=false)=>{const old=files.get(key(p));if(old&&(!writable||old.writable))return false;files.set(key(p),{path:p,writable:!!writable});while(files.size>2000)files.delete(files.keys().next().value);return true;};
 const grantFolder=p=>{if(folders.has(key(p)))return false;folders.set(key(p),p);while(folders.size>100)folders.delete(folders.keys().next().value);return true;};
 const canRead=p=>files.has(key(p))||[...folders.values()].some(root=>inside(root,p));
 const persist=()=>{
  const snapshot=JSON.stringify({version:1,files:[...files.values()],folders:[...folders.values()]});
  queue=queue.catch(()=>{}).then(async()=>{const root=dataPath();await fs.mkdir(root,{recursive:true});await writeVersioned(path.join(root,'file-grants.json'),Buffer.from(snapshot));});
  return queue;
 };
 async function restore(){
  try{
   const file=path.join(dataPath(),'file-grants.json'),st=await fs.lstat(file);
   if(!st.isFile()||st.isSymbolicLink()||st.size>1024*1024)return;
   const v=JSON.parse(await fs.readFile(file,'utf8'));if(v.version!==1)return;
   for(const item of Array.isArray(v.files)?v.files.slice(0,2000):[]){
    try{const p=await realFile(item.path);if(same(p,absolute(item.path)))grantFile(p,item.writable===true);}catch{}
   }
   for(const item of Array.isArray(v.folders)?v.folders.slice(0,100):[]){
    try{const p=await realFolder(item);if(same(p,absolute(item)))grantFolder(p);}catch{}
   }
  }catch{/* Missing grants are not authority. */}
 }
 async function selectedFile(p){const actual=await realFile(p);if(grantFile(actual))await persist();return actual;}
 async function linkedFile(p,confirmCanonicalTarget){
  const actual=await realFile(p);
  if(canRead(actual))return actual;
  if(await confirmCanonicalTarget(actual)!==true)return null;
  // The user approved the displayed real target, not the possibly replaceable
  // alias. Recheck that target itself before granting any new authority.
  const confirmed=await realFile(actual);
  if(!same(confirmed,actual))throw Error('链接目标在确认期间发生变化，请重新打开');
  if(grantFile(confirmed))await persist();
  return confirmed;
 }
 async function selectedFolder(p){const actual=await realFolder(p);if(grantFolder(actual))await persist();return actual;}
 async function read(p){
  const actual=await realFile(p);
  if(!canRead(actual))throw Error('文件未授权，请通过打开文件或文件夹选择');
  return actual;
 }
 async function folder(p){const actual=await realFolder(p);if(!folders.has(key(actual)))throw Error('请先选择文件夹');return actual;}
 async function saveSelection(p){const actual=await targetPath(p);outputs.set(key(actual),actual);while(outputs.size>200)outputs.delete(outputs.keys().next().value);return actual;}
 async function write(p){const actual=await targetPath(p);if(!outputs.has(key(actual))&&!files.get(key(actual))?.writable)throw Error('写入目标未授权，请先通过保存对话框选择');return actual;}
 async function opened(p){
  const actual=await read(p);
  // Reading a project descendant must not turn a folder's read grant into a
  // persistent write grant. Only individually selected files become editable.
  if(files.has(key(actual))&&grantFile(actual,true))await persist();
  return actual;
 }
 async function written(p,editable=true){const actual=await realFile(p);outputs.delete(key(actual));if(editable&&grantFile(actual,true))await persist();return actual;}
 async function recover(session,onMedia){
  if(!session||typeof session!=='object')return session;
  const tabs=[];let denied=0;
  for(const t of Array.isArray(session.tabs)?session.tabs.slice(0,200):[]){
   if(!t?.path){tabs.push(t);continue;}
   try{const actual=await read(t.path);await onMedia(actual);tabs.push({...t,path:actual});}
   catch{
    denied++;
    // Preserve text drafts; clean files need to be chosen again.
    if(t.kind==='text'&&typeof t.content==='string')tabs.push({...t,path:null,dirty:true,diskVersion:undefined});
    // Keep detached office recovery in an archive, not silently give it authority.
   }
  }
  let projectRoot=session.projectRoot;
  if(projectRoot){try{projectRoot=await folder(projectRoot);}catch{projectRoot=null;denied++;}}
  return {...session,tabs,projectRoot,projectOpen:projectRoot?session.projectOpen:false,fileGrantRecoveryWarning:denied};
 }
 return {restore,selectedFile,linkedFile,selectedFolder,read,folder,saveSelection,write,opened,written,recover};
}
module.exports={createFileAccess};
