import DOMPurify from 'dompurify';
import { MAX_IMAGE_BYTES } from '../../electron/embedded-assets.mjs';
export const imageExtensions = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg']);
export function safeSvg(source: string): string {
  const clean = DOMPurify.sanitize(source, {
    USE_PROFILES: { svg: true, svgFilters: false },
    FORBID_TAGS: ['script', 'foreignObject', 'image', 'a', 'use', 'style', 'animate', 'animateMotion', 'animateTransform', 'set', 'filter'],
    FORBID_ATTR: ['href', 'xlink:href', 'style', 'src'],
  });
  const parsed = new DOMParser().parseFromString(clean, 'image/svg+xml');
  if (parsed.documentElement.localName !== 'svg' || parsed.querySelector('parsererror')) throw new Error('SVG 格式无效');
  for (const el of Array.from(parsed.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) {
      if (/url\s*\(/i.test(attr.value) && !/^url\(\s*#[\w.-]+\s*\)$/i.test(attr.value) || /^on/i.test(attr.name)) el.removeAttribute(attr.name);
    }
  }
  parsed.documentElement.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  return new XMLSerializer().serializeToString(parsed.documentElement);
}
function imageMime(bytes: Uint8Array): string | undefined {
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  if (bytes.length >= 8 && bytes[0] === 137 && ascii(1, 4) === 'PNG' && bytes[4] === 13 && bytes[5] === 10 && bytes[6] === 26 && bytes[7] === 10) return 'image/png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a') return 'image/gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(0, 2) === 'BM') return 'image/bmp';
  return undefined;
}
export async function prepareImage(input: Uint8Array, name: string): Promise<{ id: string; uri: string; name: string }> {
  if (!input.length || input.byteLength > MAX_IMAGE_BYTES) throw new Error('单张图片须小于等于 6 MiB，请先压缩');
  let bytes = new Uint8Array(input);
  let mime = imageMime(bytes);
  if (!mime && /\.svg$/i.test(name)) {
    bytes = new TextEncoder().encode(safeSvg(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
    mime = 'image/svg+xml';
  }
  if (!mime) throw new Error('不支持的图片格式或文件内容无效');
  const blob = new Blob([bytes], { type: mime });
  const probe = new Image();
  const objectUrl = URL.createObjectURL(blob);
  try {
    probe.src = objectUrl;
    await probe.decode();
    if (!probe.naturalWidth || !probe.naturalHeight || probe.naturalWidth * probe.naturalHeight > 32_000_000) throw new Error('图片像素超过 3200 万，请先缩小');
  } finally { URL.revokeObjectURL(objectUrl); }
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  const id = 'qy-image-' + Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
  const uri = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('图片编码失败'));
    reader.readAsDataURL(blob);
  });
  return { id, uri, name };
}
export function assetAlt(name: string) {
  return name.replace(/[\r\n]/g, ' ').replace(/[\\\[\]]/g, '\\$&');
}
