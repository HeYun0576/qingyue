import { defineConfig, type Plugin } from 'vite';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const tauriLite=process.env.QINGYUE_RUNTIME==='tauri';
const lite = tauriLite || process.env.QINGYUE_EDITION === 'lite';
const studio = !lite && process.env.QINGYUE_EDITION === 'studio';

// The upstream renderer accepts a local asset base. Include exactly its
// packaged client font sets here while keeping the Lite bundle font-free.
function offlineWhiteboardFonts():Plugin {
  const require=createRequire(import.meta.url);
  const packageRoot=path.resolve(path.dirname(require.resolve('@excalidraw/excalidraw')),'..','..');
  const fontRoot=path.join(packageRoot,'dist','prod','fonts');
  const families=['Assistant','Cascadia','ComicShanns','Excalifont','Lilita','Nunito','Virgil','Xiaolai'];
  const assets=new Map<string,string>();
  for(const family of families){
    const folder=path.join(fontRoot,family);
    const files=readdirSync(folder).filter(x=>x.endsWith('.woff2'));
    if(!files.length)throw Error('缺少白板字体：'+family);
    for(const file of files)assets.set('whiteboard/fonts/'+family+'/'+file,path.join(folder,file));
  }
  assets.set('whiteboard/font-notices.txt',path.resolve(__dirname,'third-party/whiteboard-fonts.txt'));
  return {
    name:'qingyue-offline-whiteboard-fonts',
    enforce:'pre',
    transform(code,id){
      if(!id.includes('/@excalidraw/excalidraw/dist/')||!code.includes('EXCALIDRAW_ASSET_PATH'))return;
      const localOnly=code.replace(/return ([A-Za-z_$][\w$]*)\.push\(new URL\([A-Za-z_$][\w$]*,\s*[A-Za-z_$][\w$]*\.ASSETS_FALLBACK_URL\)\),\1/g,'return $1');
      return localOnly===code?undefined:{code:localOnly,map:null};
    },
    generateBundle(){for(const [fileName,source] of assets)this.emitFile({type:'asset',fileName,source:readFileSync(source)});},
    configureServer(server){server.middlewares.use((req,res,next)=>{
      const url=(req.url||'').split('?')[0].slice(1),file=assets.get(url);
      if(!file){next();return;}
      res.setHeader('Content-Type',url.endsWith('.woff2')?'font/woff2':'text/plain; charset=utf-8');res.end(readFileSync(file));
    });},
  };
}

// The installed Electron renderer is a local-only application document.
// Keep built scripts bundled and prohibit inline execution/evaluation. Remote
// Markdown media and credential-free image export retain their existing paths.
function electronContentPolicy():Plugin {
  const policy=[
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: qingyue-file: https: http:",
    "font-src 'self' data: blob:",
    "media-src 'self' data: blob: qingyue-file: https: http:",
    "connect-src 'self' qingyue-file: https: http:",
    "worker-src 'self' blob:",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  return {name:'qingyue-electron-content-policy',apply:'build',
    transformIndexHtml(){return [{tag:'meta',attrs:{'http-equiv':'Content-Security-Policy',content:policy},injectTo:'head-prepend'}];},
  };
}

export default defineConfig({
  base: './',
  plugins:[...(tauriLite?[]:[electronContentPolicy()]),...(lite?[]:[offlineWhiteboardFonts()])],
  define: { __LITE__: JSON.stringify(lite), __TAURI_LITE__: JSON.stringify(tauriLite), __STUDIO__: JSON.stringify(studio) },
  resolve: { alias: lite ? [{ find: /^monaco-editor$/, replacement: path.resolve(__dirname, 'src/lite-editor.ts') }] : [] },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    outDir: tauriLite ? 'dist-tauri' : lite ? 'dist-lite' : studio ? 'dist-studio' : 'dist',
    emptyOutDir: true,
  },
});
