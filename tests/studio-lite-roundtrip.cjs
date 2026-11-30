// Load the exact Markdown file produced by the Studio UI in a separate Lite runtime.
const {app}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
process.env.QINGYUE_EDITION='lite';
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'qy-lite-roundtrip-'));app.setPath('userData',profile);
const fixture=path.join(profile,'from-studio.md');fs.copyFileSync(path.join(__dirname,'..','release','studio-roundtrip.md'),fixture);
process.argv.splice(1,process.argv.length-1,fixture);
let finished=false;function finish(error){if(finished)return;finished=true;if(error)console.error(error);else console.log('Lite roundtrip passed: exact Studio-generated document, graph, chart, dashboard and advanced calculator');app.exit(error?1:0);}
const timer=setTimeout(()=>finish(Error('Lite roundtrip timeout')),90000);
app.on('browser-window-created',(_event,win)=>win.webContents.once('did-finish-load',async()=>{
  try{
    const run=async js=>{try{return await win.webContents.executeJavaScript(js);}catch(error){throw new Error('Renderer script failed: '+js+'\n'+String(error));}};
    let ready=false;for(let i=0;i<200;i++){ready=await run("document.querySelector('.app-shell')?.dataset.ready==='true'&&document.querySelectorAll('#preview .qy-chart-canvas svg').length>=2&&document.querySelectorAll('#preview .qy-calculator-input input').length===3");if(ready)break;await new Promise(r=>setTimeout(r,250));}
    assert.ok(ready,'Studio document did not render in Lite');
    assert.equal(await run("document.querySelectorAll('#preview .qy-rich-error').length"),0);
    assert.equal(await run("!!document.querySelector('#studio-arrange-button')"),false);
    assert.equal(await run("!!document.querySelector('#studio-button')"),false);
    assert.ok(await run("document.querySelector('#preview').textContent.includes('Read and create.')"));
    const changed=await run("(()=>{const input=document.querySelector('#preview .qy-calculator-input input'),root=input.closest('.qy-rich-block'),before=root.querySelector('.qy-metric-value').textContent;input.value='700';input.dispatchEvent(new Event('input',{bubbles:true}));return root.querySelector('.qy-metric-value').textContent!==before})()");
    assert.ok(changed,'advanced calculator did not update in Lite');clearTimeout(timer);finish();
  }catch(error){clearTimeout(timer);finish(error);}
}));
require('../electron/main.cjs');
