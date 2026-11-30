const {app}=require('electron');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'qy-studio-smoke-'));
app.setPath('userData',profile);
process.env.QINGYUE_EDITION='studio';
const fixture=path.join(profile,'studio.md');fs.writeFileSync(fixture,'# Studio fixture\n\nRead and create.\n');
process.argv.splice(1,process.argv.length-1,fixture);
let finished=false;
function finish(error){if(finished)return;finished=true;if(error)console.error(error);else console.log('Studio smoke passed: component creation, inline edit, multi-parameter calculator, document reorder, save and source preservation');app.exit(error?1:0);}
const timer=setTimeout(()=>finish(new Error('Studio smoke timeout')),150000);
app.on('browser-window-created',(_event,win)=>win.webContents.once('did-finish-load',async()=>{
  try {
    const run=async js=>{try{return await win.webContents.executeJavaScript(js);}catch(error){throw new Error('Renderer script failed: '+js+'\n'+String(error));}};
    async function wait(js){for(let i=0;i<240;i++){if(await run(js))return;const sceneError=await run("document.querySelector('.creative-host[data-scene-error]')?.dataset.sceneError||''");if(sceneError)throw Error('Creative scene rejected: '+sceneError);await new Promise(r=>setTimeout(r,250));}throw new Error('Timed out: '+js);}
    await wait("document.querySelector('.app-shell')?.dataset.ready==='true'");
    await run("document.querySelector('[data-mode=split]').click();document.querySelector('#studio-button').click()");
    await wait("!!document.querySelector('#studio-preview-button')");
    await run("document.querySelector('#studio-preview-button').click()");
    await wait("document.querySelector('#studio-insert-button')?.disabled===false && !!document.querySelector('#studio-preview .qy-chart-canvas svg')");
    await run("document.querySelector('#studio-insert-button').click()");
    await wait("!!document.querySelector('#preview .qy-chart-canvas svg')");
    await wait("!!document.querySelector('#preview .studio-edit-rich')");
    await run("document.querySelector('#preview .studio-edit-rich').click()");
    await wait("!!document.querySelector('#studio-edit-section')&&!document.querySelector('#studio-edit-section').hidden");
    await run("(()=>{document.querySelector('#studio-edit-title').value='Updated chart';document.querySelector('#studio-apply-properties').click();document.querySelector('#studio-preview-button').click()})()");
    await wait("document.querySelector('#studio-insert-button')?.disabled===false");
    await run("document.querySelector('#studio-insert-button').click()");
    await wait("document.querySelector('#preview .qy-chart-canvas svg')?.textContent.includes('Updated chart')");
    assert.equal(await run("document.querySelectorAll('#preview .qy-chart-canvas svg').length"),1);
    await run("document.querySelector('#save-button').click()");
    for(let i=0;i<100&&!fs.readFileSync(fixture,'utf8').includes('Updated chart');i++)await new Promise(r=>setTimeout(r,100));
    const saved=fs.readFileSync(fixture,'utf8');assert.ok(saved.includes('Updated chart')&&saved.includes('Read and create.'));assert.equal((saved.match(/Updated chart/g)||[]).length,1);
    for(const mode of ['dashboard','calculator']){
      await run("document.querySelector('#studio-button').click()");
      await wait("!!document.querySelector('#studio-kind') && !document.querySelector('#utility-modal').hidden");
      await run("(()=>{const k=document.querySelector('#studio-kind');k.value="+JSON.stringify(mode)+";k.dispatchEvent(new Event('change',{bubbles:true}));if(k.value==='dashboard')document.querySelector('#studio-sample').click();if(k.value==='calculator'){document.querySelector('#studio-add-input').click();document.querySelector('#studio-add-output').click();}document.querySelector('#studio-preview-button').click()})()");
      await wait("document.querySelector('#studio-insert-button')?.disabled===false");
      await run("document.querySelector('#studio-insert-button').click()");
      await wait(mode==='calculator'?"!!document.querySelector('#preview .qy-calculator-input input')":"!!document.querySelector('#preview .qy-metric')");
    }
    assert.equal(await run("document.querySelectorAll('#preview .qy-rich-error').length"),0);
    await wait("document.querySelectorAll('#preview .qy-calculator-input input').length===3");
    await run("document.querySelector('#studio-arrange-button').click()");
    await wait("!!document.querySelector('#studio-arrange-apply')&&!document.querySelector('#utility-modal').hidden");
    await run("document.querySelector('#studio-arrange-list [data-index=\"1\"]').click();const text=document.querySelector('#studio-arrange-text');text.value='Unapplied edit';text.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#studio-arrange-down').click()");
    assert.equal(await run("document.querySelector('#studio-arrange-apply').disabled"),true);
    await run("document.querySelector('#studio-arrange-discard').click();document.querySelector('#studio-arrange-down').click()");
    await wait("document.querySelector('#studio-arrange-apply')?.disabled===false");
    await run("document.querySelector('#studio-arrange-apply').click()");
    await wait("document.querySelector('#utility-modal').hidden");
    await run("document.querySelector('#save-button').click()");
    for(let i=0;i<100&&!fs.readFileSync(fixture,'utf8').includes('qingyue-ui');i++)await new Promise(r=>setTimeout(r,100));
    const arranged=fs.readFileSync(fixture,'utf8');assert.ok(arranged.indexOf('Updated chart')<arranged.indexOf('Read and create.'));assert.ok(arranged.includes('qingyue-ui'));
    await run("document.querySelector('#creative-button').click();document.querySelector('#creative-mindmap').click()");
    await wait("!!document.querySelector('#studio-mindmap-insert')&&!!document.querySelector('#mindmap-host svg')");
    await run("document.querySelector('#studio-mindmap-insert').click()");
    await wait("document.querySelectorAll('#preview .qy-chart-canvas svg').length>=2");
    await run("if(!document.querySelector('#utility-modal').hidden)document.querySelector('#utility-close').click();document.querySelector('#save-button').click()");
    for(let i=0;i<100&&!fs.readFileSync(fixture,'utf8').includes('思维导图 · 结构快照');i++)await new Promise(r=>setTimeout(r,100));
    const output=fs.readFileSync(fixture,'utf8');assert.ok(output.includes('思维导图 · 结构快照'));assert.ok(output.includes('Read and create.'));assert.ok(output.includes('#qy-studio-scene-v1-'));
    const exported=path.join(__dirname,'..','release','studio-roundtrip.md');fs.mkdirSync(path.dirname(exported),{recursive:true});fs.writeFileSync(exported,output);
    clearTimeout(timer);finish();
  }catch(error){clearTimeout(timer);finish(error);}
}));
require('../electron/main.cjs');
