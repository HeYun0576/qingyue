export const MAX_MERMAID_BLOCKS=32;
export const MAX_MERMAID_BYTES=64*1024;
// Declarative diagrams only: no document-controlled engine configuration,
// external image loads, custom CSS imports, or click actions.
export function validateMermaidSource(source){
 if(typeof source!=='string'||new TextEncoder().encode(source).length>MAX_MERMAID_BYTES)throw Error('Mermaid 源码超过 64 KiB');
 if(/^\s*---(?:\r?\n|$)/.test(source)||/%%\s*\{/.test(source))throw Error('Mermaid 文档级配置暂不支持');
 if(/(?:\b(?:https?|file|data|javascript|vbscript|qingyue-file|blob):|url\s*\(|@import|<\s*\/?\s*(?:img|image|iframe|object|embed|script|link|style|video|audio)\b|(?:\b(?:img|image|icon|href|link)\s*:)|^\s*click\s+)/im.test(source))throw Error('Mermaid 外部资源及链接动作不受支持');
 return source;
}
