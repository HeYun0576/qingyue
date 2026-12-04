const test = require('node:test');
const assert = require('node:assert/strict');
const asset = import('../electron/embedded-assets.mjs');
const id = 'qy-image-' + 'a'.repeat(64);
const uri = 'data:image/png;base64,YWJj';
test('embedded markdown round-trips, body stays independent of image bytes', async () => {
  const { splitEmbeddedAssets, serializeEmbeddedAssets, embeddedReferences, addEmbeddedAsset } = await asset;
  const resources = new Map();
  assert.equal(addEmbeddedAsset(resources, id, uri), true);
  assert.equal(addEmbeddedAsset(resources, id, uri), false);
  const body = '# Hello\n\n![image][' + id + ']\n';
  const stored = serializeEmbeddedAssets(body, resources);
  assert.ok(stored.includes(uri));
  const reopened = splitEmbeddedAssets(stored);
  assert.equal(reopened.body, body);
  assert.deepEqual(reopened.assets, resources);
  assert.equal(embeddedReferences(resources)[id.toUpperCase()].href, uri);
  assert.equal(serializeEmbeddedAssets(reopened.body, reopened.assets), stored);
  const MarkdownIt = require('markdown-it');
  assert.ok(new MarkdownIt().render(body, {references: embeddedReferences(resources)}).includes(uri));
  assert.ok(new MarkdownIt().render(stored).includes(uri));
});
test('unmanaged Markdown and malformed trailer are not silently removed', async () => {
  const { splitEmbeddedAssets, serializeEmbeddedAssets, addEmbeddedAsset } = await asset;
  const original = '# test\n\n[x]: https://example.com';
  assert.equal(splitEmbeddedAssets(original).body, original);
  const malformed = original + '\n\n<!-- qingyue:assets:v1 -->\n[x]: javascript:alert(1)\n<!-- /qingyue:assets -->\n';
  assert.equal(splitEmbeddedAssets(malformed).body, malformed);
  assert.throws(() => addEmbeddedAsset(new Map(), id, 'data:text/html;base64,AAAA'));
  assert.throws(() => serializeEmbeddedAssets('', new Map([['bad', uri]])));
});

test('a previous resource-marker example in the body does not swallow the last trailer', async () => {
  const { splitEmbeddedAssets, serializeEmbeddedAssets } = await asset;
  const body = '# Example\n\n<!-- qingyue:assets:v1 -->\nnot a managed trailer\n';
  const stored = serializeEmbeddedAssets(body,new Map([[id,uri]]));
  assert.equal(splitEmbeddedAssets(stored).body,body);
});

test('image usage reports the actual encoded budget and conservatively detects references',async()=>{
 const {embeddedAssetUsage}=await asset;
 const codeOnly='qy-image-'+'b'.repeat(64),unused='qy-image-'+'c'.repeat(64);
 const resources=new Map([[id,uri],[codeOnly,uri],[unused,uri]]);
 const source='![image]['+id.toUpperCase()+']\n\n`'+codeOnly+'`';
 assert.deepEqual(embeddedAssetUsage(source,resources),{total:3,encodedBytes:3*uri.length,binaryBytes:9,unusedEncodedBytes:uri.length,unusedIds:[unused]});
 assert.equal(resources.size,3);
 assert.deepEqual(embeddedAssetUsage(''),{total:0,encodedBytes:0,binaryBytes:0,unusedEncodedBytes:0,unusedIds:[]});
});
