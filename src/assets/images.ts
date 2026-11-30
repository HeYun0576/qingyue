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
export async function prepareImage(input: Uint8Array, name: string, quality: 'original'|'balanced' = 'original'): Promise<{ id: string; uri: string; name: string }> {
  if (!input.length || input.byteLength > (quality === 'balanced' ? 24 * 1024 * 1024 : MAX_IMAGE_BYTES)) throw new Error('图片超过导入上限，请先缩小或启用均衡压缩');
  let bytes = new Uint8Array(input);
  let mime = imageMime(bytes);
  if (!mime && /\.svg$/i.test(name)) {
    bytes = new TextEncoder().encode(safeSvg(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
    mime = 'image/svg+xml';
  }
  if (!mime) throw new Error('不支持的图片格式或文件内容无效');
  let blob = new Blob([bytes], { type: mime });
  const probe = new Image();
  const objectUrl = URL.createObjectURL(blob);
  try {
    probe.src = objectUrl;
    await probe.decode();
    if (!probe.naturalWidth || !probe.naturalHeight || probe.naturalWidth * probe.naturalHeight > 32_000_000) throw new Error('图片像素超过 3200 万，请先缩小');
    // GIF animation and vector geometry are preserved; never silently flatten them.
    if (quality === 'balanced' && mime !== 'image/gif' && mime !== 'image/svg+xml') {
      const scale=Math.min(1,2560/Math.max(probe.naturalWidth,probe.naturalHeight));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(probe.naturalWidth*scale));canvas.height=Math.max(1,Math.round(probe.naturalHeight*scale));
      const ctx=canvas.getContext('2d');if(!ctx)throw new Error('图片压缩失败');
      ctx.drawImage(probe,0,0,canvas.width,canvas.height);
      const compressed=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('图片压缩失败')),'image/webp',.86));
      if (compressed.type==='image/webp' && (compressed.size<blob.size || scale<1)) {
        blob=compressed;bytes=new Uint8Array(await compressed.arrayBuffer());
      }
    }
  } finally { URL.revokeObjectURL(objectUrl); }
  if (blob.size > MAX_IMAGE_BYTES) throw new Error('处理后的图片仍超过 6 MiB');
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
