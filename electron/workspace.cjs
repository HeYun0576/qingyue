const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const iconv = require('iconv-lite');
const { isSupported } = require('./file-types.cjs');
const {writeVersioned}=require('./file-revision.cjs');
const {inside}=require('./media-access.cjs');

const MAX_TREE_ITEMS = 5000;
const MAX_SEARCH_FILE = 2 * 1024 * 1024;

function decodeWorkspace(buffer) {
  if(buffer.includes(0)&&!buffer.subarray(0,2).equals(Buffer.from([0xff,0xfe])))throw Error('二进制文件不参与文本搜索和替换');
  if (buffer.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))) return { text: buffer.subarray(3).toString('utf8'), encoding: 'utf8-bom' };
  if (buffer.subarray(0, 2).equals(Buffer.from([0xff, 0xfe]))) return { text: iconv.decode(buffer.subarray(2), 'utf16-le'), encoding: 'utf16-le' };
  try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(buffer), encoding: 'utf8' }; }
  catch { return { text: iconv.decode(buffer, 'gb18030'), encoding: 'gb18030' }; }
}

function encodeWorkspace(text, encoding) {
  if (encoding === 'utf8-bom') return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text)]);
  if (encoding === 'utf16-le') return Buffer.concat([Buffer.from([0xff, 0xfe]), iconv.encode(text, 'utf16-le')]);
  if (encoding === 'gb18030') return iconv.encode(text, 'gb18030');
  return Buffer.from(text);
}

async function atomicJson(filePath, value) {
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try{await fsp.writeFile(temporary,JSON.stringify(value),{encoding:'utf8',flag:'wx'});await fsp.rename(temporary,filePath);}
  finally{await fsp.unlink(temporary).catch(()=>{});}
}

function sessionFile(userData) {
  return path.join(userData, 'recovery', 'session.json');
}

// Session and history metadata use a content-addressed image store, not repeated Base64 snapshots.
const MAX_RECOVERY_ASSETS = 128 * 1024 * 1024;
const MAX_HISTORY_ASSETS = 96 * 1024 * 1024;
const resourceName = /^[a-f0-9]{64}\.uri$/;
const historyJobs = new Map(), recoveryJobs = new Map(), verifiedResources = new Map();
// Reads, snapshots and pruning share one queue per on-disk store, even when
// invoked directly rather than through the IPC save handler.
function serialStore(jobs,directory,fn){
  const id=path.resolve(directory),key=process.platform==='win32'?id.toLowerCase():id;
  const job=(jobs.get(key)||Promise.resolve()).catch(()=>undefined).then(fn);
  jobs.set(key,job);
  return job.finally(()=>{if(jobs.get(key)===job)jobs.delete(key);});
}
const resourceFingerprint=stat=>[stat.dev,stat.ino,stat.size,stat.mtimeMs,stat.ctimeMs].join(':');
async function rememberResource(filePath){
  const stat=await fsp.lstat(filePath);
  if(verifiedResources.size>=1024)verifiedResources.delete(verifiedResources.keys().next().value);
  verifiedResources.set(filePath,resourceFingerprint(stat));
}
async function atomicResourceRepair(filePath,uri){
  const temporary=filePath+'.'+crypto.randomUUID()+'.tmp';
  try{await fsp.writeFile(temporary,uri,{encoding:'utf8',flag:'wx'});await fsp.rename(temporary,filePath);}
  finally{await fsp.unlink(temporary).catch(()=>undefined);}
}

let assetModule;
const assetsApi = () => assetModule ||= import('./embedded-assets.mjs');
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
async function compactContent(content, directory) {
  if (typeof content !== 'string') return { content };
  const { splitEmbeddedAssets } = await assetsApi();
  const parsed = splitEmbeddedAssets(content);
  if (!parsed.assets.size) return { content };
  await fsp.mkdir(directory, { recursive: true });
  const refs = [];
  for (const [id, uri] of parsed.assets) {
    const name = digest(uri) + '.uri';
    const filePath = path.join(directory, name);
    try {
      // Content-addressed resources should be immutable; do not trust length
      // alone, as an interrupted write or disk corruption can keep that length.
      await fsp.writeFile(filePath, uri, { encoding:'utf8', flag:'wx' });
      await rememberResource(filePath);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const stat=await fsp.lstat(filePath);
      if(!stat.isFile())throw Error('图片缓存不是普通文件');
      const stamp=resourceFingerprint(stat);
      if(verifiedResources.get(filePath)!==stamp){
        const valid=stat.size===Buffer.byteLength(uri)&&digest(await fsp.readFile(filePath,'utf8'))+'.uri'===name;
        if(!valid)await atomicResourceRepair(filePath,uri);
        await rememberResource(filePath);
      }
    }
    refs.push({ id, name });
  }
  return { content: parsed.body, qyAssetRefs: refs };
}
async function hydrateContent(record, directory, partial=false) {
  if (!Array.isArray(record.qyAssetRefs) || !record.qyAssetRefs.length) return record;
  const { serializeEmbeddedAssets, addEmbeddedAsset } = await assetsApi();
  const assets = new Map();let incomplete=false;
  if (record.qyAssetRefs.length > 256) throw new Error('恢复图片数量超过限制');
  for (const ref of record.qyAssetRefs) {
    try{
      if(!ref||typeof ref.name!=='string'||!resourceName.test(ref.name))throw Error('图片缓存标识无效');
      const filePath=path.join(directory,ref.name),stat=await fsp.lstat(filePath);
      if(!stat.isFile()||stat.size>8*1024*1024+128)throw Error('图片缓存大小异常');
      const uri=await fsp.readFile(filePath,'utf8');
      if(digest(uri)+'.uri'!==ref.name)throw Error('图片缓存校验失败');
      addEmbeddedAsset(assets,ref.id,uri);
    }catch(error){if(!partial)throw error;incomplete=true;}
  }
  const { qyAssetRefs, ...rest } = record;
  return { ...rest, content: serializeEmbeddedAssets(record.content || '', assets), ...(incomplete?{assetRecoveryWarning:true}:{}) };
}

async function readJson(filePath) {
  try { return JSON.parse(await fsp.readFile(filePath,'utf8')); }
  catch { return null; }
}
function referencedNames(records) {
  const names = new Set();
  for (const record of records) {
    if (Array.isArray(record?.qyAssetRefs)) for (const ref of record.qyAssetRefs) if (resourceName.test(ref?.name || '')) names.add(ref.name);
  }
  return names;
}
async function resourceSize(directory, names) {
  let size = 0;
  for (const name of names) {
    try { size += (await fsp.stat(path.join(directory,name))).size; } catch { /* missing resource is checked on hydration */ }
  }
  return size;
}
async function pruneResources(directory, names) {
  const files = await fsp.readdir(directory).catch(()=>[]);
  await Promise.all(files.filter(name=>resourceName.test(name) && !names.has(name)).map(async name=>{const file=path.join(directory,name);await fsp.unlink(file).catch(()=>undefined);verifiedResources.delete(file);}));
}
function recoveryAssets(userData) { return path.join(userData,'recovery','assets'); }
async function saveSessionNow(userData, payload) {
  const directory = recoveryAssets(userData);
  const compact = { ...payload };
  if (Array.isArray(payload?.tabs)) {
    compact.tabs = [];
    for (const tab of payload.tabs) {
      const { qyAssetRefs: _old, ...rest } = tab;
      compact.tabs.push({ ...rest, ...await compactContent(tab.content,directory) });
    }
  }
  const previous = await readJson(path.join(userData,'recovery','previous-session.json'));
  const names = referencedNames([...(compact.tabs || []), ...(previous?.tabs || [])]);
  if (Buffer.byteLength(JSON.stringify(compact)) > 20 * 1024 * 1024 || await resourceSize(directory,names) > MAX_RECOVERY_ASSETS) {
    const current = await readJson(sessionFile(userData));
    await pruneResources(directory,referencedNames([...(current?.tabs || []),...(previous?.tabs || [])]));
    throw new Error('恢复数据容量超过限制，请先保存大型文件');
  }
  await atomicJson(sessionFile(userData), compact);
  await pruneResources(directory,names);
  return true;
}
async function hydrateSession(userData, data) {
  if (!Array.isArray(data?.tabs)) return data;
  const tabs = [];
  for (const tab of data.tabs) {
    try { tabs.push(await hydrateContent(tab,recoveryAssets(userData),true)); }
    catch { tabs.push({...tab, qyAssetRefs:undefined, assetRecoveryWarning:true}); }
  }
  return {...data,tabs};
}
const recoveryQueue=(userData,fn)=>serialStore(recoveryJobs,path.dirname(sessionFile(userData)),fn);
function saveSession(userData,payload){return recoveryQueue(userData,()=>saveSessionNow(userData,payload));}
function loadSession(userData) {
  return recoveryQueue(userData,async()=>hydrateSession(userData,await readJson(sessionFile(userData))));
}
function archiveSession(userData) {
  return recoveryQueue(userData,async()=>{
    const previous=await readJson(sessionFile(userData));
    if(!previous?.tabs?.some(tab=>tab.path||tab.dirty||tab.content))return false;
    await atomicJson(path.join(userData,'recovery','previous-session.json'),previous);
    return true;
  });
}
function loadArchivedSession(userData) {
  return recoveryQueue(userData,async()=>hydrateSession(userData,await readJson(path.join(userData,'recovery','previous-session.json'))));
}
function historyDirectory(userData, identity) {
  const key = crypto.createHash('sha1').update(identity).digest('hex');
  return path.join(userData, 'history', key);
}
async function saveHistoryNow(directory,snapshot) {
  const assetsDirectory = path.join(directory,'assets');
  const { splitEmbeddedAssets } = await assetsApi();
  if (Buffer.byteLength(splitEmbeddedAssets(snapshot.content).body) > 5 * 1024 * 1024) return false;
  const compact = await compactContent(snapshot.content,assetsDirectory);
  await fsp.mkdir(directory, { recursive: true });
  let timestamp = Date.now();
  while (true) {
    try { await fsp.access(path.join(directory,timestamp+'.json'));timestamp++; }
    catch { break; }
  }
  await atomicJson(path.join(directory,timestamp+'.json'),{timestamp,identity:snapshot.identity,name:snapshot.name,...compact});
  const files = (await fsp.readdir(directory)).filter(name=>/^\d+\.json$/.test(name)).sort().reverse();
  // An old snapshot may be temporarily locked. Its references are live until
  // the snapshot is actually removed; exceeding the budget is safer than
  // destroying an image used by a still-restorable revision.
  const removeOldest = async () => {
    try { await fsp.unlink(path.join(directory,files[files.length-1])); }
    catch (error) { if(error.code!=='ENOENT')return false; }
    files.pop();
    return true;
  };
  while(files.length>30){if(!await removeOldest())return true;}
  const records = await Promise.all(files.map(name=>readJson(path.join(directory,name))));
  // When a retained manifest cannot be read, its image set is unknown. Retry
  // the cleanup on a future save instead of assuming it references nothing.
  if(records.some(record=>typeof record?.content!=='string'))return true;
  let names=referencedNames(records);
  while (files.length>1 && await resourceSize(assetsDirectory,names)>MAX_HISTORY_ASSETS) {
    if(!await removeOldest())return true;
    records.pop(); names=referencedNames(records);
  }
  await pruneResources(assetsDirectory,names);
  return true;
}
async function saveHistory(userData,snapshot) {
  if (!snapshot?.identity || typeof snapshot.content !== 'string') return false;
  const directory=historyDirectory(userData,snapshot.identity);
  return serialStore(historyJobs,directory,()=>saveHistoryNow(directory,snapshot));
}
async function listHistory(userData, identity) {
  const directory=historyDirectory(userData,identity);
  return serialStore(historyJobs,directory,async()=>{
    let files;
    try{files=(await fsp.readdir(directory)).filter(name=>/^\d+\.json$/.test(name)).sort().reverse();}
    catch(error){if(error.code==='ENOENT')return [];throw error;}
    const entries=await Promise.all(files.map(async name=>{
      const value=await readJson(path.join(directory,name));
      return value&&Number.isFinite(value.timestamp)&&typeof value.name==='string'?{timestamp:value.timestamp,name:value.name,file:name}:null;
    }));
    const available=entries.filter(Boolean);
    if(files.length&&!available.length)throw Error('历史版本记录存在，但无法读取有效内容');
    return available;
  });
}
async function readHistory(userData, identity, file) {
  if(!/^\d+\.json$/.test(file))throw Error('历史版本标识无效。');
  const directory=historyDirectory(userData,identity);
  return serialStore(historyJobs,directory,async()=>hydrateContent(JSON.parse(await fsp.readFile(path.join(directory,file),'utf8')),path.join(directory,'assets')));
}

async function walk(root, maxItems = MAX_TREE_ITEMS) {
  const result = [];
  const canonicalRoot=await fsp.realpath(root);
  async function visit(directory, depth) {
    if (result.length >= maxItems || depth > 20) return;
    let entries = await fsp.readdir(directory, { withFileTypes: true });
    entries = entries.filter((entry) => !['.git', 'node_modules', '.qingyue-backup'].includes(entry.name));
    entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name, 'zh-CN'));
    for (const entry of entries) {
      if (result.length >= maxItems) break;
      const fullPath=path.join(directory,entry.name);
      if(entry.isSymbolicLink())continue;
      if(entry.isDirectory()){
        const actual=await fsp.realpath(fullPath).catch(()=>null);
        if(!actual||!inside(canonicalRoot,actual))continue;
      }
      if (entry.isDirectory()) {
        result.push({ type: 'directory', name: entry.name, path: fullPath, relative: path.relative(root, fullPath), depth });
        await visit(fullPath, depth + 1);
      } else if (entry.isFile() && isSupported(entry.name)) {
        result.push({ type: 'file', name: entry.name, path: fullPath, relative: path.relative(root, fullPath), depth });
      }
    }
  }
  await visit(root, 0);
  return { root, items: result, truncated: result.length >= maxItems };
}

async function searchableFiles(root) {
  const tree = await walk(root, 10000);
  return tree.items.filter((item) => item.type === 'file');
}

function isOfficeFile(file) {
  return ['.docx', '.xlsx'].includes(path.extname(file.name).toLowerCase());
}

const isMarkdownSearchFile=file=>/\.(md|markdown|mdown|mkd|mdx)$/i.test(file.path);
async function searchFolder(root,query,matchCase=false,searchOffice){
  const {literalExpression,searchSnippet}=await import('./search-core.mjs');
  const expression=literalExpression(query,matchCase);
  if(!expression)return [];
  const {splitEmbeddedAssets}=await assetsApi();
  const results=[];
  for(const file of await searchableFiles(root)){
    if(results.length>=500)break;
    try{
      expression.lastIndex=0;
      const nameMatch=expression.exec(file.name);
      if(nameMatch)results.push({path:file.path,relative:file.relative,line:1,column:nameMatch.index+1,preview:'文件名匹配',matchKind:'filename'});
      if(results.length>=500)break;
      if(isOfficeFile(file)){
        if(searchOffice){const officeMatches=await searchOffice(file.path,query,matchCase,Math.min(100,500-results.length));results.push(...officeMatches.map(match=>({...match,path:file.path,relative:file.relative,matchKind:'office'})));}
        continue;
      }
      const stats=await fsp.stat(file.path),md=isMarkdownSearchFile(file);
      if(stats.size>(md?32*1024*1024:MAX_SEARCH_FILE))continue;
      const decoded=decodeWorkspace(await fsp.readFile(file.path));
      const source=md?splitEmbeddedAssets(decoded.text).body:decoded.text;
      const body=md?source.replace(/(?:^|\r?\n)\[qy-studio-page-canvas-v1\]: #qy-studio-page-canvas-v1-[A-Za-z0-9_-]+(?:\r?\n)?$/,''):source;
      if(Buffer.byteLength(body)>MAX_SEARCH_FILE)continue;
      const lines=body.split(/\r?\n/);
      for(let index=0;index<lines.length&&results.length<500;index++){
        const line=lines[index];expression.lastIndex=0;let hit;
        while(results.length<500&&(hit=expression.exec(line))!==null){
          results.push({path:file.path,relative:file.relative,line:index+1,column:hit.index+1,preview:searchSnippet(line,hit.index,hit.index+hit[0].length),matchKind:'text'});
        }
      }
    }catch{/* unreadable files are skipped */}
  }
  return results;
}

const nonTextReplacement=/\.(?:docx|xlsx|xmind|excalidraw|mindmap|smm|mm|opml|png|jpe?g|webp|gif|bmp|ico|avif|mp3|wav|m4a|ogg|flac|mp4|webm)$/i;
async function replaceFolder(root,search,replacement,matchCase=false){
  const {literalExpression}=await import('./search-core.mjs'),{splitEmbeddedAssets}=await assetsApi();
  const expression=literalExpression(search,matchCase);
  if(!expression||typeof replacement!=='string'||replacement.length>65536)throw Error('查找词或替换内容无效');
  const canonicalRoot=await fsp.realpath(root),backupBase=path.join(canonicalRoot,'.qingyue-backup');
  let backupRoot=null;const changed=[],skipped=[];
  const skip=(file,reason)=>skipped.push({path:file.path,reason});
  async function ensureBackup(){
    if(backupRoot)return backupRoot;
    await fsp.mkdir(backupBase).catch(e=>{if(e.code!=='EEXIST')throw e;});
    const stat=await fsp.lstat(backupBase);
    if(!stat.isDirectory()||stat.isSymbolicLink()||path.relative(backupBase,await fsp.realpath(backupBase))!=='')throw Error('备份目录不能是链接或重定向目录');
    backupRoot=await fsp.mkdtemp(path.join(backupBase,'replace-'));return backupRoot;
  }
  for(const file of await searchableFiles(root)){
    if(nonTextReplacement.test(file.path))continue;
    try{
      const actual=await fsp.realpath(file.path);
      if(!inside(canonicalRoot,actual))throw Error('文件位于项目目录之外');
      const stats=await fsp.lstat(file.path),md=isMarkdownSearchFile(file),max=md?32*1024*1024:MAX_SEARCH_FILE;
      if(!stats.isFile()||stats.isSymbolicLink())throw Error('链接文件不参与批量替换');
      if(stats.size>max){skip(file,'文件超过批量替换容量限制');continue;}
      const original=await fsp.readFile(actual);
      if(original.length>max)throw Error('读取期间文件容量变化');
      const decoded=decodeWorkspace(original),source=md?splitEmbeddedAssets(decoded.text).body:decoded.text;
      if(md&&/^\[qy-studio-page-canvas-v1\]:/m.test(source)){skip(file,'含页面排版的文件须在原文中编辑');continue;}
      if(Buffer.byteLength(source)>MAX_SEARCH_FILE){skip(file,'正文超过批量替换容量限制');continue;}
      if(md&&/^\[qy-studio-scene-/m.test(source)){skip(file,'可编辑创作场景须在原文中编辑');continue;}
      if(!encodeWorkspace(decoded.text,decoded.encoding).equals(original))throw Error('文件编码不能无损往返');
      expression.lastIndex=0;
      const replaced=source.replace(expression,()=>replacement);
      if(replaced===source)continue;
      const next=encodeWorkspace(replaced+decoded.text.slice(source.length),decoded.encoding);
      if(next.length>32*1024*1024)throw Error('替换后文件超过容量限制');
      const backup=path.join(await ensureBackup(),path.relative(canonicalRoot,actual));
      await fsp.mkdir(path.dirname(backup),{recursive:true});
      if(!inside(backupRoot,await fsp.realpath(path.dirname(backup))))throw Error('备份路径不安全');
      await fsp.writeFile(backup,original,{flag:'wx'});
      await writeVersioned(actual,next,digest(original));changed.push(file.path);
    }catch(error){skip(file,String(error?.message||error).slice(0,240));}
  }
  return {changed,backupRoot,skipped};
}

module.exports = { saveSession, loadSession, archiveSession, loadArchivedSession, saveHistory, listHistory, readHistory, walk, searchFolder, replaceFolder };
