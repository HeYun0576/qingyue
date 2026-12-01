import type MarkdownIt from 'markdown-it';
import DOMPurify from 'dompurify';
import { embeddedReferences, IMAGE_URI, imageBytes, MAX_IMAGE_BYTES, splitEmbeddedAssets } from '../../electron/embedded-assets.mjs';
import { safeSvg } from '../assets/images';

const IMAGE_MARKER = 'data-qy-studio-preview-image';
const LOCAL_PAINT = /^url\(\s*#[\w.-]+\s*\)$/i;
const RESOURCE_STYLE = /^(?:style|fill|stroke|filter|clip-path|mask|marker(?:-start|-mid|-end)?|cursor)$/i;

function stripResourceStyles(root: Element | DocumentFragment): void {
  const elements = [...(root instanceof Element ? [root] : []), ...root.querySelectorAll('*')];
  for (const element of elements) {
    for (const attribute of Array.from(element.attributes)) {
      if (!RESOURCE_STYLE.test(attribute.name)) continue;
      const value = attribute.value.trim();
      // Keep ordinary formula layout and local SVG paint servers. CSS escapes
      // and image functions must not reintroduce a network/local-file request.
      if (/\\|@import|(?:image|image-set|cross-fade)\s*\(/i.test(value) || /url\s*\(/i.test(value) && !LOCAL_PAINT.test(value)) element.removeAttribute(attribute.name);
    }
  }
}

function safeEmbeddedImage(uri: string): string | null {
  if (!IMAGE_URI.test(uri) || (uri.length - uri.indexOf(',') - 1) % 4 !== 0 || imageBytes(uri) > MAX_IMAGE_BYTES) return null;
  if (!uri.startsWith('data:image/svg+xml;base64,')) return uri;
  try {
    const binary = atob(uri.slice(uri.indexOf(',') + 1));
    const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
    const clean = safeSvg(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    const svg = new DOMParser().parseFromString(clean, 'image/svg+xml').documentElement;
    stripResourceStyles(svg);
    const sanitized = new TextEncoder().encode(new XMLSerializer().serializeToString(svg));
    if (sanitized.byteLength > MAX_IMAGE_BYTES) return null;
    let encoded = '';
    for (let offset = 0; offset < sanitized.length; offset += 8192) encoded += String.fromCharCode(...sanitized.subarray(offset, offset + 8192));
    return 'data:image/svg+xml;base64,' + btoa(encoded);
  } catch {
    return null;
  }
}

export function renderStudioDocumentPreview(md: MarkdownIt, source: string, fallbackAssets?: Map<string, string>): DocumentFragment {
  const document = splitEmbeddedAssets(source), assets = new Map(fallbackAssets);
  for (const [id, uri] of document.assets) assets.set(id, uri);
  const environment = { references: embeddedReferences(assets) };
  const tokens = md.parse(document.body, environment);
  const nonce = crypto.randomUUID(), registered = new Map<string, string>(), cache = new Map<string, string | null>();
  const visit = (items: Readonly<typeof tokens>): void => {
    for (const token of items) {
      if (token.type === 'image') {
        const original = token.attrGet('src') || '';
        token.attrSet('src', '');
        token.attrs = token.attrs?.filter(([name]) => name !== IMAGE_MARKER) || null;
        if (!cache.has(original)) cache.set(original, safeEmbeddedImage(original));
        const uri = cache.get(original);
        if (uri) {
          const marker = nonce + '-' + registered.size;
          registered.set(marker, uri);
          token.attrSet(IMAGE_MARKER, marker);
        }
      }
      if (token.children) visit(token.children);
    }
  };
  visit(tokens);
  const fragment = DOMPurify.sanitize(md.renderer.render(tokens, md.options, environment), {
    RETURN_DOM_FRAGMENT: true,
    FORBID_TAGS: ['audio', 'video', 'source', 'iframe', 'object', 'embed', 'link', 'style', 'base', 'image', 'use', 'foreignObject', 'animate', 'animateMotion', 'animateTransform', 'set', 'feImage'],
    FORBID_ATTR: ['src', 'srcset', 'href', 'xlink:href', 'data-local-path', 'data-qy-native-image'],
  });
  stripResourceStyles(fragment);
  for (const element of fragment.querySelectorAll('[' + IMAGE_MARKER + ']')) {
    const uri = registered.get(element.getAttribute(IMAGE_MARKER) || '');
    element.removeAttribute(IMAGE_MARKER);
    if (uri && element.localName === 'img' && element.namespaceURI === 'http://www.w3.org/1999/xhtml') element.setAttribute('src', uri);
  }
  return fragment;
}
