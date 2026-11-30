const path = require('node:path');
const fs = require('node:fs/promises');
const media = /\.(png|jpe?g|webp|gif|bmp|svg|ico|avif|mp3|wav|m4a|ogg|flac|mp4|webm)$/i;
const markdown = /\.(md|markdown|mdown|mkd|mdx)$/i;
function inside(root, target) {
  const relative = path.relative(root, target);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}
function same(a,b) { return path.relative(a,b) === ''; }
function createMediaAccess() {
  const roots = new Map();
  const files = new Map();
  return {
    async allowDocument(file) {
      if (typeof file !== 'string' || !markdown.test(file)) return;
      const dir = path.dirname(path.resolve(file));
      roots.set(dir, await fs.realpath(dir));
    },
    async allowMedia(file) {
      if (typeof file !== 'string' || !media.test(file)) return;
      const resolved = path.resolve(file);
      files.set(resolved, await fs.realpath(resolved));
    },
    async resolve(requestUrl, method = 'GET') {
      const url = new URL(requestUrl);
      if (url.protocol !== 'qingyue-file:' || url.hostname !== 'asset' || url.port || url.username || url.password || url.search || !['GET','HEAD'].includes(method)) throw new Error('Invalid media request');
      const raw = decodeURIComponent(url.pathname.slice(1));
      if (!path.isAbsolute(raw) || !media.test(raw)) throw new Error('Invalid media path');
      const candidate = path.resolve(raw);
      const authorizedRoots = [...roots].filter(([dir])=>inside(dir,candidate));
      const selected = files.get(candidate);
      if (!authorizedRoots.length && !selected) throw new Error('Media outside document directory');
      const actual = await fs.realpath(candidate);
      if (!media.test(actual) || !(await fs.stat(actual)).isFile()) throw new Error('Invalid media type');
      if (!(selected && same(selected,actual)) && !authorizedRoots.some(([,root])=>inside(root,actual))) throw new Error('Media symlink escapes authorized directory');
      return actual;
    },
  };
}
module.exports = { createMediaAccess, inside };
