// Reference-style images in a marked, terminal Markdown resource block.
export const ASSET_ID = /^qy-image-[a-f0-9]{64}$/;
export const IMAGE_URI = /^data:image\/(?:png|jpeg|webp|gif|bmp|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/;
export const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
export const MAX_ASSET_CHARS = 16 * 1024 * 1024;
const START = '\n\n<!-- qingyue:assets:v1 -->\n\n';
const END = '\n\n<!-- /qingyue:assets -->\n';
export function splitEmbeddedAssets(content) {
  const empty = () => ({ body: content, assets: new Map() });
  const marker = '<!-- qingyue:assets:v1 -->';
  const offset = content.lastIndexOf(marker);
  if (offset < 2) return empty();
  const prefix = content.slice(0, offset);
  const separator = /(?:\r?\n){2}$/.exec(prefix);
  const match = /^\r?\n(?:\r?\n)?([\s\S]*?)\r?\n(?:\r?\n)?<!-- \/qingyue:assets -->(?:\r?\n)?$/.exec(content.slice(offset + marker.length));
  if (!separator || !match || match[1].length > MAX_ASSET_CHARS + 65536) return empty();
  const assets = new Map();
  let total = 0;
  for (const line of match[1].split(/\r?\n/)) {
    const item = /^\[(qy-image-[a-f0-9]{64})\]: (data:image\/[^\s]+)$/.exec(line);
    if (!item || !validImageUri(item[2]) || assets.has(item[1]) || imageBytes(item[2]) > MAX_IMAGE_BYTES) return empty();
    total += item[2].length;
    if (total > MAX_ASSET_CHARS || assets.size >= 256) return empty();
    assets.set(item[1], item[2]);
  }
  return { body: prefix.slice(0, separator.index), assets };
}
export function serializeEmbeddedAssets(body, assets) {
  if (!assets?.size) return body;
  let total = 0;
  const lines = [];
  for (const [id, uri] of assets) {
    if (!ASSET_ID.test(id) || !validImageUri(uri) || imageBytes(uri) > MAX_IMAGE_BYTES) throw new Error('图片资源格式无效');
    total += uri.length;
    if (total > MAX_ASSET_CHARS || lines.length >= 256) throw new Error('文档图片资源超过容量限制');
    lines.push('[' + id + ']: ' + uri);
  }
  return body + START + lines.join('\n') + END;
}
export function embeddedReferences(assets) {
  const references = Object.create(null);
  for (const [id, uri] of assets || []) references[id.toUpperCase()] = { href: uri, title: '' };
  return references;
}
function validImageUri(uri) {
  return IMAGE_URI.test(uri) && (uri.length - uri.indexOf(',') - 1) % 4 === 0;
}
export function imageBytes(uri) {
  const payload = uri.slice(uri.indexOf(',') + 1);
  return Math.floor(payload.length * 3 / 4) - (payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0);
}
export function addEmbeddedAsset(assets, id, uri) {
  if (!ASSET_ID.test(id) || !validImageUri(uri) || imageBytes(uri) > MAX_IMAGE_BYTES) throw new Error('图片格式无效或超过 6 MiB');
  if (assets.has(id)) {
    if (assets.get(id) !== uri) throw new Error('图片资源标识冲突');
    return false;
  }
  let size = uri.length;
  for (const value of assets.values()) size += value.length;
  if (size > MAX_ASSET_CHARS || assets.size >= 256) throw new Error('文档图片编码总量超过 16 MiB，请分拆文档或压缩图片');
  assets.set(id, uri);
  return true;
}

/** Treat even a literal ID in a code example as in use; cleanup should never
 * remove a resource if its identifier is still present anywhere in the body. */
export function embeddedAssetUsage(body,assets){
 const mentioned=new Set();
 if(assets?.size)for(const match of body.matchAll(/qy-image-[a-f0-9]{64}/gi)){
  const id=match[0].toLowerCase();
  if(assets.has(id))mentioned.add(id);
  if(mentioned.size===assets.size)break;
 }
 let encodedBytes=0,binaryBytes=0,unusedEncodedBytes=0;
 const unusedIds=[];
 for(const [id,uri] of assets||[]){
  encodedBytes+=uri.length;binaryBytes+=imageBytes(uri);
  if(!mentioned.has(id)){unusedIds.push(id);unusedEncodedBytes+=uri.length;}
 }
 return {total:assets?.size??0,encodedBytes,binaryBytes,unusedEncodedBytes,unusedIds};
}
