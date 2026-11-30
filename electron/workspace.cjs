const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const iconv = require('iconv-lite');
const { isSupported } = require('./file-types.cjs');

const MAX_TREE_ITEMS = 5000;
const MAX_SEARCH_FILE = 2 * 1024 * 1024;

function decodeWorkspace(buffer) {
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
  await fsp.writeFile(temporary, JSON.stringify(value), 'utf8');
  await fsp.rename(temporary, filePath);
}

function sessionFile(userData) {
  return path.join(userData, 'recovery', 'session.json');
}

// Session and history metadata use a content-addressed image store, not repeated Base64 snapshots.
const MAX_RECOVERY_ASSETS = 128 * 1024 * 1024;
const MAX_HISTORY_ASSETS = 96 * 1024 * 1024;
const resourceName = /^[a-f0-9]{64}\.uri$/;
const historyWrites = new Map();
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
      // Content-addressed resources are immutable and may already be present.
      await fsp.writeFile(filePath, uri, { encoding:'utf8', flag:'wx' });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const stat = await fsp.stat(filePath);
      if (stat.size !== Buffer.byteLength(uri)) throw new Error('图片缓存损坏');
    }
    refs.push({ id, name });
  }
  return { content: parsed.body, qyAssetRefs: refs };
}
async function hydrateContent(record, directory) {
  if (!Array.isArray(record.qyAssetRefs) || !record.qyAssetRefs.length) return record;
  const { serializeEmbeddedAssets, addEmbeddedAsset } = await assetsApi();
  const assets = new Map();
  if (record.qyAssetRefs.length > 256) throw new Error('恢复图片数量超过限制');
  for (const ref of record.qyAssetRefs) {
    if (!ref || typeof ref.name !== 'string' || !resourceName.test(ref.name)) throw new Error('图片缓存标识无效');
    const filePath = path.join(directory, ref.name);
    const stat = await fsp.stat(filePath);
    if (!stat.isFile() || stat.size > 8 * 1024 * 1024 + 128) throw new Error('图片缓存大小异常');
    const uri = await fsp.readFile(filePath,'utf8');
    if (digest(uri) + '.uri' !== ref.name) throw new Error('图片缓存校验失败');
    addEmbeddedAsset(assets, ref.id, uri);
  }
  const { qyAssetRefs, ...rest } = record;
  return { ...rest, content: serializeEmbeddedAssets(record.content || '', assets) };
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
  await Promise.all(files.filter(name=>resourceName.test(name) && !names.has(name)).map(name=>fsp.unlink(path.join(directory,name)).catch(()=>undefined)));
}
function recoveryAssets(userData) { return path.join(userData,'recovery','assets'); }
async function saveSession(userData, payload) {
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
    try { tabs.push(await hydrateContent(tab,recoveryAssets(userData))); }
    catch { tabs.push({...tab, qyAssetRefs:undefined, assetRecoveryWarning:true}); }
  }
  return {...data,tabs};
}
async function loadSession(userData) {
  return hydrateSession(userData,await readJson(sessionFile(userData)));
}
async function archiveSession(userData) {
  const previous = await readJson(sessionFile(userData));
  if (!previous?.tabs?.some((tab) => tab.path || tab.dirty || tab.content)) return false;
  await atomicJson(path.join(userData, 'recovery', 'previous-session.json'), previous);
  return true;
}
async function loadArchivedSession(userData) {
  return hydrateSession(userData,await readJson(path.join(userData,'recovery','previous-session.json')));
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
  let files = (await fsp.readdir(directory)).filter(name=>/^\d+\.json$/.test(name)).sort().reverse();
  const old = files.slice(30); files=files.slice(0,30);
  await Promise.all(old.map(name=>fsp.unlink(path.join(directory,name)).catch(()=>undefined)));
  const records = await Promise.all(files.map(name=>readJson(path.join(directory,name))));
  let names=referencedNames(records);
  while (files.length>1 && await resourceSize(assetsDirectory,names)>MAX_HISTORY_ASSETS) {
    await fsp.unlink(path.join(directory,files.pop())).catch(()=>undefined);
    records.pop(); names=referencedNames(records);
  }
  await pruneResources(assetsDirectory,names);
  return true;
}
async function saveHistory(userData,snapshot) {
  if (!snapshot?.identity || typeof snapshot.content !== 'string') return false;
  const directory=historyDirectory(userData,snapshot.identity);
  const previous=historyWrites.get(directory) || Promise.resolve();
  const job=previous.catch(()=>undefined).then(()=>saveHistoryNow(directory,snapshot));
  historyWrites.set(directory,job);
  try { return await job; }
  finally { if (historyWrites.get(directory)===job) historyWrites.delete(directory); }
}
async function listHistory(userData, identity) {
  const directory = historyDirectory(userData, identity);
  try {
    const files = (await fsp.readdir(directory)).filter((name) => /^\d+\.json$/.test(name)).sort().reverse();
    const entries=await Promise.all(files.map(async (name) => {
      const value = await readJson(path.join(directory,name));
      return value ? { timestamp: value.timestamp, name: value.name, file: name } : null;
    }));
    return entries.filter(Boolean);
  } catch { return []; }
}
async function readHistory(userData, identity, file) {
  if (!/^\d+\.json$/.test(file)) throw new Error('历史版本标识无效。');
  const directory=historyDirectory(userData,identity);
  return hydrateContent(JSON.parse(await fsp.readFile(path.join(directory,file),'utf8')),path.join(directory,'assets'));
}

async function walk(root, maxItems = MAX_TREE_ITEMS) {
  const result = [];
  async function visit(directory, depth) {
    if (result.length >= maxItems || depth > 20) return;
    let entries = await fsp.readdir(directory, { withFileTypes: true });
    entries = entries.filter((entry) => !['.git', 'node_modules', '.qingyue-backup'].includes(entry.name));
    entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name, 'zh-CN'));
    for (const entry of entries) {
      if (result.length >= maxItems) break;
      const fullPath = path.join(directory, entry.name);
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
      const body=md?splitEmbeddedAssets(decoded.text).body:decoded.text;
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

async function replaceFolder(root, search, replacement, matchCase = false) {
  if (!search) throw new Error('查找内容不能为空。');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupRoot = path.join(root, '.qingyue-backup', timestamp);
  const changed = [];
  for (const file of (await searchableFiles(root)).filter((item) => !isOfficeFile(item))) {
    try {
      const stats = await fsp.stat(file.path);
      const md=isMarkdownSearchFile(file);
      if(stats.size>(md?32*1024*1024:MAX_SEARCH_FILE))continue;
      const decoded=decodeWorkspace(await fsp.readFile(file.path));
      const {splitEmbeddedAssets}=await assetsApi();
      const source=md?splitEmbeddedAssets(decoded.text).body:decoded.text;
      if(Buffer.byteLength(source)>MAX_SEARCH_FILE)continue;
      const {literalExpression}=await import('./search-core.mjs');
      const expression=literalExpression(search,matchCase);
      if(!expression)throw new Error('查找词无效');
      const replaced=source.replace(expression,()=>replacement);
      if(replaced===source)continue;
      const next=replaced+decoded.text.slice(source.length);
      const backup = path.join(backupRoot, file.relative);
      await fsp.mkdir(path.dirname(backup), { recursive: true });
      await fsp.copyFile(file.path, backup);
      await fsp.writeFile(file.path, encodeWorkspace(next, decoded.encoding));
      changed.push(file.path);
    } catch { /* keep processing other files */ }
  }
  return { changed, backupRoot: changed.length ? backupRoot : null };
}

module.exports = { saveSession, loadSession, archiveSession, loadArchivedSession, saveHistory, listHistory, readHistory, walk, searchFolder, replaceFolder };
