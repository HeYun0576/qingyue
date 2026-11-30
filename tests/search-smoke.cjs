const {app}=require('electron');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const assert=require('node:assert/strict');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'qy-find-smoke-'));
app.setPath('userData',profile);
const fixture=path.join(profile,'search.md');
fs.writeFileSync(fixture,'# Search fixture\n\nAlpha **BETA** alpha\n\n'+Array.from({length:160},(_,i)=>'Line '+i+' filler text.').join('\n\n')+'\n\nalpha final\n\n## Ending\n');
process.argv.splice(1,process.argv.length-1,fixture);
let done=false;
function finish(err){if(done)return;done=true;if(err)console.error(err);else console.log('Search smoke passed: reading, split, editor, case, next/previous, clear and source integrity');app.exit(err?1:0);}
const timeout=setTimeout(()=>finish(new Error('search smoke timeout')),90000);
app.on('browser-window-created',(_e,win)=>win.webContents.once('did-finish-load',async()=>{
  try{
    const run=js=>win.webContents.executeJavaScript(js);
    for(let i=0;i<100;i++){if(await run("document.querySelector('.app-shell')?.dataset.ready==='true'"))break;await new Promise(r=>setTimeout(r,200));}
    const wait=()=>new Promise(r=>setTimeout(r,250));
    const keyboard=async (key,mods={})=>run("(document.activeElement||document.body).dispatchEvent(new KeyboardEvent('keydown',"+JSON.stringify({key,code:key==='f'?'KeyF':key,bubbles:true,cancelable:true,...mods})+"))");
    const query=async text=>{await run("(()=>{const i=document.querySelector('#document-find-input');i.value="+JSON.stringify(text)+";i.dispatchEvent(new Event('input',{bubbles:true}));})()");await wait();};
    const count=()=>run("document.querySelector('#document-find-count').textContent");
    const original=await run("document.querySelector('#preview').textContent");
    await run("document.querySelector('[data-mode=preview]').click()");await wait();
    await keyboard('f',{ctrlKey:true});await query('alpha');
    assert.equal(await count(),'1 / 3');
    assert.equal(await run("CSS.highlights.get('qy-search-match').size"),3);
    assert.equal(await run("CSS.highlights.get('qy-search-current').size"),1);
    await keyboard('F3',{shiftKey:true});assert.equal(await count(),'3 / 3');
    assert.ok(await run("document.querySelector('#preview-scroll').scrollTop")>1000);
    await keyboard('F3');assert.equal(await count(),'1 / 3');
    await query('Alpha BETA');assert.equal(await count(),'1 / 1');
    await query('not-existing-xyz');assert.equal(await count(),'无匹配');
    assert.equal(await run("document.querySelector('#document-find-next').disabled"),true);
    await query('alpha');await run("document.querySelector('#document-find-case').click()");assert.equal(await count(),'1 / 2');
    await run("document.querySelector('#document-find-case').click()");
    await run("document.querySelector('[data-mode=edit]').click()");await wait();
    assert.equal(await count(),'1 / 3');
    const sourcePaint=()=>run("document.querySelectorAll('.qy-editor-find-match,.qy-editor-find-current,.lite-search-match,.lite-search-current').length");
    assert.ok(await sourcePaint()>0,'source highlights must paint in visible editor');
    await keyboard('F3',{shiftKey:true});await wait();assert.equal(await count(),'3 / 3');assert.ok(await sourcePaint()>0);
    await run("document.querySelector('[data-mode=split]').click()");await wait();
    assert.equal(await run("document.querySelector('#document-find-scope').hidden"),false);
    assert.equal(await run("CSS.highlights.get('qy-search-match').size"),3);
    await keyboard('Escape');await wait();
    assert.equal(await run("document.querySelector('#document-find').hidden"),true);
    assert.equal(await run("CSS.highlights.has('qy-search-match')"),false);
    assert.equal(await sourcePaint(),0);
    assert.equal(await run("document.querySelector('#preview').textContent"),original);
    await run("document.querySelector('#fullscreen-button').click()");await wait();await wait();
    assert.equal(await run("document.querySelector('.app-shell').classList.contains('fullscreen-reading')"),true);
    await keyboard('f',{ctrlKey:true});await query('alpha');assert.equal(await count(),'1 / 3');
    await keyboard('Escape');assert.equal(await run("document.querySelector('#document-find').hidden"),true);
    assert.equal(await run("document.querySelector('.app-shell').classList.contains('fullscreen-reading')"),true);
    await run("document.querySelector('#exit-fullscreen').click()");await wait();
    assert.equal(fs.readFileSync(fixture,'utf8').includes('Alpha **BETA** alpha'),true);
    clearTimeout(timeout);finish();
  }catch(error){clearTimeout(timeout);finish(error);}
}));
require('../electron/main.cjs');
