const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { saveSession, loadSession, saveHistory, listHistory, readHistory, walk, searchFolder, replaceFolder } = require('../electron/workspace.cjs');

test('session and history survive round trips', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'qingyue-session-'));
  const session = { activeTabId: 'one', tabs: [{ id: 'one', name: 'notes.md', content: '# 草稿' }] };
  await saveSession(root, session);
  assert.deepEqual(await loadSession(root), session);
  await saveHistory(root, { identity: 'notes.md', name: 'notes.md', content: '# 第一版' });
  const items = await listHistory(root, 'notes.md');
  assert.equal(items.length, 1);
  assert.equal((await readHistory(root, 'notes.md', items[0].file)).content, '# 第一版');
});

test('folder tree, search and backup-first replacement work together', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'qingyue-project-'));
  await fs.mkdir(path.join(root, 'docs'));
  await fs.writeFile(path.join(root, 'docs', 'a.md'), '# 旧名称\n这里也有旧名称', 'utf8');
  await fs.writeFile(path.join(root, 'ignore.bin'), Buffer.from([0, 1, 2]));
  const tree = await walk(root);
  assert.ok(tree.items.some((item) => item.relative === path.join('docs', 'a.md')));
  assert.equal((await searchFolder(root, '旧名称')).length, 2);
  const result = await replaceFolder(root, '旧名称', '新名称');
  assert.equal(result.changed.length, 1);
  assert.match(await fs.readFile(path.join(root, 'docs', 'a.md'), 'utf8'), /新名称/);
  assert.equal(await fs.readFile(path.join(result.backupRoot, 'docs', 'a.md'), 'utf8'), '# 旧名称\n这里也有旧名称');
});

test('folder search includes Office names and delegates Office content extraction', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'qingyue-project-office-'));
  await fs.writeFile(path.join(root, '会议关键字.docx'), 'placeholder');
  const calls = [];
  const results = await searchFolder(root, '关键字', false, async (filePath) => {
    calls.push(filePath); return [{ officeKind: 'docx', line: 2, column: 1, preview: '正文关键字' }];
  });
  assert.equal(calls.length, 1);
  assert.ok(results.some((item) => item.matchKind === 'filename'));
  assert.ok(results.some((item) => item.matchKind === 'office'));
});

test('recovery and history preserve self-contained images and deduplicate repeated resources', async () => {
  const fs = require('node:fs/promises');
  const os = require('node:os');
  const path = require('node:path');
  const workspace = require('../electron/workspace.cjs');
  const { serializeEmbeddedAssets } = await import('../electron/embedded-assets.mjs');
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'qingyue-assets-test-'));
  try {
    const id='qy-image-'+'a'.repeat(64);
    const uri='data:image/png;base64,YWJj';
    const content=serializeEmbeddedAssets('![a]['+id+']',new Map([[id,uri]]));
    await workspace.saveSession(root,{tabs:[{name:'a.md',dirty:true,content},{name:'b.md',dirty:true,content}]});
    assert.equal((await workspace.loadSession(root)).tabs[1].content,content);
    assert.equal((await fs.readdir(path.join(root,'recovery','assets'))).length,1);
    await workspace.archiveSession(root);
    await workspace.saveSession(root,{tabs:[]});
    assert.equal((await workspace.loadArchivedSession(root)).tabs[0].content,content);
    await workspace.saveHistory(root,{identity:'a',name:'a.md',content});
    await workspace.saveHistory(root,{identity:'a',name:'a.md',content:content.replace('![a]','![b]')});
    const records=await workspace.listHistory(root,'a');
    assert.equal(records.length,2);
    assert.ok((await workspace.readHistory(root,'a',records[0].file)).content.includes(uri));
    const [historyDir]=await fs.readdir(path.join(root,'history'));
    assert.equal((await fs.readdir(path.join(root,'history',historyDir,'assets'))).length,1);
  } finally { await fs.rm(root,{recursive:true,force:true}); }
});

test('folder search finds each occurrence, includes late-line snippets, ignores embedded image bytes and replacement preserves assets',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'qy-search-assets-'));
  try {
    const {serializeEmbeddedAssets}=await import('../electron/embedded-assets.mjs');
    const id='qy-image-'+'a'.repeat(64),uri='data:image/png;base64,'+'QUJD'.repeat(600000);
    const body='# Search\n'+'x'.repeat(300)+' Target target\n![pic]['+id+']';
    const content=serializeEmbeddedAssets(body,new Map([[id,uri]]));
    const file=path.join(root,'example.md');await fs.writeFile(file,content,'utf8');
    const hits=await searchFolder(root,'target');
    assert.equal(hits.length,2);assert.equal(hits[0].column,302);assert.match(hits[0].preview,/Target/);
    assert.equal((await searchFolder(root,'QUJD')).length,0);
    await replaceFolder(root,'target','$&');
    const updated=await fs.readFile(file,'utf8');
    assert.ok(updated.includes('$& $&'));assert.ok(updated.endsWith(content.slice(body.length)));
  }finally{await fs.rm(root,{recursive:true,force:true});}
});
