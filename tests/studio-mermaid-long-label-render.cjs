// Run with Electron. Exercise the actual bundled Mermaid renderer using
// synthetic in-memory sources; no desktop profile, credentials or documents.
const {app,BrowserWindow}=require('electron'),path=require('node:path'),fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict');
const {createRequire}=require('node:module');
app.setPath('userData',fs.mkdtempSync(path.join(os.tmpdir(),'qy-phase203-render-')));
app.disableHardwareAcceleration();
app.whenReady().then(async()=>{
 const win=new BrowserWindow({show:false,webPreferences:{sandbox:true,nodeIntegration:false}});
 await win.loadURL('about:blank');
 const pkg=createRequire(__filename).resolve('mermaid');
 await win.webContents.executeJavaScript(fs.readFileSync(path.join(path.dirname(pkg),'mermaid.min.js'),'utf8')+';void 0');
 const long='读《书》：留意原稿 (稿A) 的 "短评" 和 [附注]；记于09:30。'.repeat(10);
 assert(long.length>300);
 const {structuredDiagramText}=await import('../src/studio/diagram-model.mjs'),{writeExtraDiagram,timelineEventRow}=await import('../src/studio/diagram-extra.mjs');
 const flow=structuredDiagramText({family:'flow',direction:'LR',nodes:[{id:'A',shape:'rect',label:'节点'+long},{id:'B',shape:'rect',label:'结束'}],edges:[{from:'A',to:'B',style:'-->',label:'连线'+long}]});
 const timeline=writeExtraDiagram({family:'timeline',rows:[timelineEventRow('2016年｜组建 | 09:30',['事件|甲 ｜ 乙'+long,'邻居事件'])]});
 const checks=await win.webContents.executeJavaScript('('+async function(source,expected){
  const engine=window.mermaid;engine.initialize({startOnLoad:false,securityLevel:'strict',flowchart:{htmlLabels:true}});
  const normalize=s=>s.replace(/\s/g,'');
  const results=[];
  for(const [id,s,labels] of [['flow-long',source[0],['节点'+expected,'连线'+expected]],['timeline-long',source[1],['2016年｜组建 | 09:30','事件|甲 ｜ 乙'+expected,'邻居事件']]]){
   await engine.parse(s);const {svg}=await engine.render(id,s);const div=document.createElement('div');div.innerHTML=svg;document.body.append(div);
   const elements=Array.from(div.querySelectorAll('svg text,svg foreignObject'));const actual=elements.map(e=>normalize(e.textContent));
   for(const x of labels){
    const ok=actual.some(v=>v.includes(normalize(x)));
    if(!ok)throw Error('渲染图文不完整 '+id+': '+actual.map(s=>s.slice(0,64)+' / '+s.length).join('; '));
   }
   results.push(id);div.remove();
  }
  return results;
 }+')('+JSON.stringify([flow,timeline])+','+JSON.stringify(long)+')');
 assert.deepEqual(checks,['flow-long','timeline-long']);
 console.log('Chromium: long node, edge and timeline text visually represented in SVG; times and punctuation intact.');
 win.destroy();app.exit(0);
}).catch(e=>{console.error(e);app.exit(1);});
