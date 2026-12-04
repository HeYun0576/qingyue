// Run with Electron, not node --test: SVG sanitization and layout must use
// Chromium's actual XML/graphics engine. Uses only bundled synthetic data.
const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict'),{createRequire}=require('node:module');
app.setPath('userData',fs.mkdtempSync(path.join(os.tmpdir(),'qingyue-svg-label-replay-')));
app.disableHardwareAcceleration();
app.whenReady().then(async()=>{
 const esbuild=createRequire(require.resolve('vite'))('esbuild');
 const {outputFiles}=esbuild.buildSync({entryPoints:[path.join(__dirname,'../src/studio/ai-svg.ts')],platform:'browser',format:'iife',globalName:'ReplaySvg',bundle:true,write:false,logLevel:'silent'});
 const win=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
 await win.loadURL('about:blank');
 await win.webContents.executeJavaScript(outputFiles[0].text+';void 0');
 const {fixtures}=await import('./studio-ai-real-fixtures.mjs'),f=fixtures.find(v=>v.id==='svg-renderer');
 const src=require('../src/studio/rich-examples.json').find(e=>e.id==='svg-1').source;
 const renamed=await win.webContents.executeJavaScript('(()=>{const s='+JSON.stringify(src)+';const d=ReplaySvg.describeAiSvg(s);const n=d.objects.find(v=>v.labels[0]==="统一解析与结构校验");if(n?.id!=="n3")throw Error("目标编号与真实模型回包不符");return ReplaySvg.applyAiSvg(s,[{type:"rename",id:"n3",index:0,label:"解析及结构校验"}]).source;})()');
 assert.equal(f.verify(f.markdown,f.markdown.replace(src,renamed)),true,'精准改名不能改动肘线和其他源字节');
 const long='视觉节点：这里是完整字段 "外部记录" & 附言。'.repeat(18);
 assert(long.length>300);
 const preserved=await win.webContents.executeJavaScript('(()=>{const s='+JSON.stringify(src)+',label='+JSON.stringify(long)+';const out=ReplaySvg.applyAiSvg(s,[{type:"rename",id:"n3",index:0,label}]).source;const projected=ReplaySvg.describeAiSvg(out).objects.find(n=>n.id==="n3").labels[0];const xml=new DOMParser().parseFromString(out,"image/svg+xml");return projected===label&&Array.from(xml.querySelectorAll("text")).some(el=>el.textContent===label);})()');
 assert.equal(preserved,true,'重新打开SVG后，节点完整内容仍与AI可编辑值一致');
 const moved=await win.webContents.executeJavaScript('ReplaySvg.applyAiSvg('+JSON.stringify(src)+',[{type:"move",id:"n3",dx:10,dy:0},{type:"rename",id:"n3",index:0,label:"已平移"}]).source');
 const route=(s,id)=>s.match(new RegExp('<path data-studio-from="arch-1" data-studio-to="'+id+'"[^>]+ d="([^"]+)"'))?.[1];
 assert(route(src,'arch-2'));assert.notEqual(route(src,'arch-2'),route(moved,'arch-2'),'明确移动仍应重算关联连线');
 win.destroy();console.log('SVG Chromium: saved-source rename-only and explicit move+rename both verified');app.exit(0);
}).catch(e=>{console.error(e);app.exit(1);});
