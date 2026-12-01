// Exercise the production renderer in Electron, using an isolated profile and the public demo.
const {app}=require('electron');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const root=path.join(__dirname,'..');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'qy-smoke-'));
app.setPath('userData',profile);
process.argv.splice(1,process.argv.length-1,path.join(root,'docs','2.0-demo.md'));
let finished=false;
function finish(error){
  if(finished)return;finished=true;
  if(error)console.error('Electron smoke failed:',error);
  else console.log('Electron smoke passed: embedded image, chart SVGs, topology, dashboard, calculator, document image resources');
  app.exit(error?1:0);
}
const timeout=setTimeout(()=>finish(new Error('Electron smoke exceeded 90 seconds')),90000);
app.on('browser-window-created',(_event,win)=>{
  win.webContents.once('did-finish-load',async()=>{
    try {
      const deadline=Date.now()+75000;
      let state;
      do {
        await new Promise(resolve=>setTimeout(resolve,500));
        state=await win.webContents.executeJavaScript("(()=>{for(const image of document.images)image.loading='eager';return ({charts:document.querySelectorAll('.qy-chart-canvas svg').length,metrics:document.querySelectorAll('.qy-metric').length,slider:!!document.querySelector('.qy-calculator-input input'),image:[...document.images].some(i=>i.src.startsWith('data:image/png')&&i.complete&&i.naturalWidth>0),errors:[...document.querySelectorAll('.qy-rich-error')].map(e=>e.textContent)});})()");
        if(state.charts>=13 && state.metrics>=5 && state.slider && state.image && !state.errors.length)break;
      }while(Date.now()<deadline);
      if(!state||state.charts<13||state.metrics<5||!state.slider||!state.image||state.errors.length)throw new Error(JSON.stringify(state));
      const changed=await win.webContents.executeJavaScript("(()=>{const input=document.querySelector('.qy-calculator-input input');const root=input.closest('.qy-rich-block');const before=root.querySelector('.qy-metric-value').textContent;input.value='20';input.dispatchEvent(new Event('input',{bubbles:true}));return before!==root.querySelector('.qy-metric-value').textContent})()");
      if(!changed)throw new Error('Calculator input did not update the output');
      const resources=await win.webContents.executeJavaScript("(()=>{document.querySelector('#assets-button').click();const modal=document.querySelector('#utility-modal');return {visible:!modal.hidden,title:document.querySelector('#utility-title').textContent,images:modal.querySelectorAll('img').length,hasStudioLibrary:!!modal.querySelector('#studio-asset-grid')};})()");
      if(!resources.visible||resources.title!=='文档图片资源'||resources.images<1||resources.hasStudioLibrary)throw new Error('Document image resources did not open: '+JSON.stringify(resources));
      await win.webContents.executeJavaScript("document.querySelector('#utility-close').click()");
      clearTimeout(timeout);finish();
    }catch(error){clearTimeout(timeout);finish(error);}
  });
});
require('../electron/main.cjs');
