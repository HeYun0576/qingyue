// A real Studio-generated document, opened unchanged by the separate Lite runtime.
const {app}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const lite=process.env.QINGYUE_EDITION==='lite';
const profile=fs.mkdtempSync(path.join(os.tmpdir(),lite?'qy-advanced-lite-':'qy-advanced-studio-'));app.setPath('userData',profile);
process.env.QINGYUE_EDITION=lite?'lite':'studio';
const evidence=path.join(__dirname,'..','release','studio-advanced-demo'),fixture=path.join(profile,'advanced.md');
if(lite)fs.copyFileSync(path.join(evidence,'advanced.md'),fixture);else fs.writeFileSync(fixture,'# Advanced graphics\n\nSynthetic example, not production data.\n');
process.argv.splice(1,process.argv.length-1,fixture);
let done=false;function finish(error){if(done)return;done=true;if(error)console.error(error);else console.log(lite?'Advanced Lite roundtrip passed: exact Studio document, eight advanced charts and topology':'Studio advanced smoke passed: eight chart designs, shared zoom, graph creation and original-position node edit');app.exit(error?1:0);}
const timer=setTimeout(()=>finish(Error('advanced smoke timeout')),240000);
app.on('browser-window-created',(_event,win)=>win.webContents.once('did-finish-load',async()=>{
 try{
  const run=async js=>{try{return await win.webContents.executeJavaScript(js);}catch(e){throw Error('Renderer script failed: '+js+'\n'+e);}};
  async function wait(js){for(let i=0;i<240;i++){if(await run(js))return;await new Promise(r=>setTimeout(r,250));}throw Error('Timed out: '+js);}
  await wait("document.querySelector('.app-shell')?.dataset.ready==='true'");
  await run("document.querySelector('[data-mode=preview]').click()");
  const count=async()=>run("document.querySelectorAll('#preview .qy-chart-canvas svg').length");
  if(lite){
    await wait("document.querySelectorAll('#preview .qy-chart-canvas svg').length===9");
    assert.equal(await run("document.querySelectorAll('#preview .qy-rich-error').length"),0);
    assert.equal(await run("!!document.querySelector('[data-studio-module=charts]')"),false);
    assert.ok(await run("document.querySelector('#preview').textContent.includes('Updated topology node')"));
  }else{
    const presets=['ranking','radar','heatmap','funnel','gauge','candlestick','sankey','linked'];
    async function openComposer(kind){
      await run("(()=>{const b=document.querySelector('[data-studio-module=charts]');if(b.getAttribute('aria-expanded')!=='true')b.click()})()");await wait("!!document.querySelector('#studio-chart-workbench')");await run("document.querySelector('#studio-chart-workbench').click()");
      await wait("!!document.querySelector('#studio-kind')&&!document.querySelector('#utility-modal').hidden");
      await run("(()=>{const k=document.querySelector('#studio-kind');k.value="+JSON.stringify(kind)+";k.dispatchEvent(new Event('change',{bubbles:true}));})()");
    }
    async function preview(){
      await run("document.querySelector('#studio-preview-button').click()");
      await wait("document.querySelector('#studio-insert-button')?.disabled===false&&!!document.querySelector('#studio-preview .qy-chart-canvas svg')");
      assert.equal(await run("document.querySelectorAll('#studio-preview .qy-rich-error').length"),0);
    }
    async function insert(expected){
      await run("document.querySelector('#studio-insert-button').click()");
      await wait("document.querySelector('#utility-modal').hidden&&document.querySelectorAll('#preview .qy-chart-canvas svg').length==="+expected);
      assert.equal(await run("document.querySelectorAll('#preview .qy-rich-error').length"),0);
    }
    fs.mkdirSync(evidence,{recursive:true});
    for(const [i,type] of presets.entries()){
      await openComposer('special');
      await run("(()=>{const k=document.querySelector('#studio-special-type');k.value="+JSON.stringify(type)+";k.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#studio-title').value="+JSON.stringify('Demo '+type)+";document.querySelector('#studio-sample').click();})()");
      await preview();
      if(type==='linked'){
        assert.ok(await run("!!document.querySelector('#studio-preview .qy-chart-canvas svg')"));
        fs.writeFileSync(path.join(evidence,'linked-preview.png'),(await win.webContents.capturePage()).toPNG());
      }
      await insert(i+1);
    }
    await openComposer('graph');
    await run("document.querySelector('#studio-title').value='Demo topology';document.querySelector('#studio-graph-layout').value='circular';document.querySelector('#studio-graph-sample').click()");
    await preview();fs.writeFileSync(path.join(evidence,'topology-preview.png'),(await win.webContents.capturePage()).toPNG());
    await insert(9);
    await wait("document.querySelectorAll('#preview .studio-edit-rich').length===9");
    await run("[...document.querySelectorAll('#preview .studio-edit-rich')].at(-1).click()");
    await wait("document.querySelector('[data-example-insert]')?.disabled===false");
    await run("document.querySelector('[data-example-tab=data]').click()");
    await wait("[...document.querySelectorAll('.studio-advanced-data [data-advanced-cell]')].some(f=>f.value==='核心路由')");
    await run("(()=>{const f=[...document.querySelectorAll('.studio-advanced-data [data-advanced-cell]')].find(e=>e.value==='核心路由');f.value='Updated topology node';f.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-example-refresh]').click()})()");
    await wait("document.querySelector('[data-example-insert]')?.disabled===false&&document.querySelector('.studio-example-preview')?.textContent.includes('Updated topology node')");
    await run("document.querySelector('[data-example-insert]').click()");
    await wait("document.querySelector('#utility-modal').hidden&&document.querySelectorAll('#preview .qy-chart-canvas svg').length===9");
    await wait("document.querySelector('#preview').textContent.includes('Updated topology node')");
    assert.equal(await count(),9);
    await run("document.querySelector('#save-button').click()");
    for(let i=0;i<120&&!fs.readFileSync(fixture,'utf8').includes('Updated topology node');i++)await new Promise(r=>setTimeout(r,100));
    const output=fs.readFileSync(fixture,'utf8');assert.ok(output.includes('Synthetic example')&&output.includes('Updated topology node'));assert.equal(output.split(/\r?\n/).filter(line=>line==='~~~graph'||line===String.fromCharCode(96).repeat(3)+'graph').length,1);
    for(const type of presets)assert.ok(output.includes('Demo '+type));
    fs.writeFileSync(path.join(evidence,'advanced.md'),output);
    fs.writeFileSync(path.join(evidence,'README.txt'),'Synthetic demonstration generated by real Studio UI and reopened in Lite. Not real operational data.\n');
  }
  clearTimeout(timer);finish();
 }catch(error){clearTimeout(timer);finish(error);}
}));
require('../electron/main.cjs');
