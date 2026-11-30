// Export rendered visuals as bounded raster images, never execute document code.
export async function rasterizeVisual(element: SVGElement | HTMLImageElement, dark = false): Promise<string> {
  const image = new Image();
  let url = '';
  try {
    if (element instanceof SVGElement) {
      const svg = element.cloneNode(true) as SVGElement;
      svg.setAttribute('xmlns','http://www.w3.org/2000/svg');
      const view = svg.getAttribute('viewBox')?.trim().split(/[,\s]+/).map(Number);
      if (view?.length === 4 && view[2] > 0 && view[3] > 0) {
        if (!/^\d+(?:\.\d+)?(?:px)?$/.test(svg.getAttribute('width') || '')) svg.setAttribute('width',String(view[2]));
        if (!/^\d+(?:\.\d+)?(?:px)?$/.test(svg.getAttribute('height') || '')) svg.setAttribute('height',String(view[3]));
      }
      url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));
    } else {
      const src = element.getAttribute('src') || '';
      if (!/^(data:image\/|qingyue-file:|https?:\/\/)/i.test(src)) throw new Error('图片路径无效');
      if (src.startsWith('data:')) image.src = src;
      else {
        const response = await fetch(src,{credentials:'omit',signal:AbortSignal.timeout(10000)});
        if (!response.ok) throw new Error('无法读取图片');
        const blob = await response.blob();
        if (blob.size > 24 * 1024 * 1024 || !blob.type.startsWith('image/')) throw new Error('图片类型或体积无效');
        url = URL.createObjectURL(blob);
      }
    }
    if (url) image.src = url;
    await image.decode();
    const w=image.naturalWidth,h=image.naturalHeight;
    if (!w || !h || w*h>32_000_000) throw new Error('图片尺寸无效');
    const scale=Math.min(2,2400/w,2400/h);
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('图像导出不可用');
    ctx.fillStyle=dark?'#20242b':'#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const data=canvas.toDataURL('image/png').split(',')[1];
    if (!data || data.length>12*1024*1024) throw new Error('图片快照超限');
    return data;
  } finally { if(url) URL.revokeObjectURL(url); }
}
