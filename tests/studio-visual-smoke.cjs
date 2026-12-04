const {app}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'qy-studio-visual-'));app.setPath('userData',profile);process.env.QINGYUE_EDITION='studio';
const fixture=path.join(profile,'visual.md'),source='# Visual title\n\nOriginal **bold** content.\n\n- Item one\n- Item two\n\n| Name | Value |\n| --- | --- |\n| Alpha | 42 |\n\n[Protected link](https://example.com)\n';
fs.writeFileSync(fixture,source);process.argv.splice(1,process.argv.length-1,fixture);
let finished=false;function finish(error){if(finished)return;finished=true;if(error)console.error(error);else console.log('Studio visual smoke passed: in-context rich text, table/list edits, cancel, undo, save and source preservation');app.exit(error?1:0);}
const timer=setTimeout(()=>finish(Error('visual smoke timeout')),120000);
app.on('browser-window-created',(_e,win)=>win.webContents.once('did-finish-load',async()=>{
  try{
    const run=async js=>{try{return await win.webContents.executeJavaScript(js);}catch(e){throw Error('Renderer script failed: '+js+'\n'+e);}};
    async function wait(js){for(let i=0;i<200;i++){if(await run(js))return;await new Promise(r=>setTimeout(r,250));}throw Error('Timed out: '+js);}
    await wait("document.querySelector('.app-shell')?.dataset.ready==='true'");
    await run("document.querySelector('#studio-visual-button').click()");
    await wait("document.querySelector('#preview')?.dataset.studioVisualReady==='true' && document.querySelectorAll('.studio-visual-trigger').length>=8");
    async function edit(key,html,apply=true){
      await run("document.querySelector('[data-visual-key=\""+key+"\"]').click()");
      await wait("!!document.querySelector('.studio-visual-field')");
      await run("document.querySelector('.studio-visual-field').innerHTML="+JSON.stringify(html)+";document.querySelector('.studio-visual-"+(apply?'apply':'cancel')+"').click()");
      await wait("!document.querySelector('.studio-visual-field')");
      await new Promise(r=>setTimeout(r,350));
    }
    const layout=await run("(()=>{const p=document.querySelector('.preview-pane'),bar=document.querySelector('#studio-visual-bar'),scroll=document.querySelector('#preview-scroll');return {direction:getComputedStyle(p).flexDirection,bar:bar.getBoundingClientRect().bottom,scroll:scroll.getBoundingClientRect().top}})()");
    assert.equal(layout.direction,'column');assert.ok(layout.scroll>=layout.bar-2);
    await run("document.querySelector('[data-visual-key=\"heading:1\"]').click()");
    await wait("!!document.querySelector('.studio-visual-field')");
    await run("document.querySelector('.studio-visual-field').textContent='';document.querySelector('#save-button').click()");
    assert.equal(await run("!!document.querySelector('.studio-visual-field')"),true);
    await run("document.querySelector('.studio-visual-cancel').click()");
    assert.ok(fs.readFileSync(fixture,'utf8').includes('# Visual title'));
    await run("document.querySelector('#preview h1[data-studio-visual-target]').click()");
    await wait("!!document.querySelector('#preview h1 .studio-visual-field')&&!!document.querySelector('#studio-inline-actions .studio-visual-apply')");
    await run("document.querySelector('.studio-visual-field').textContent='Changed title';[...document.querySelectorAll('#preview [data-studio-visual-target]')].find(e=>e.dataset.studioVisualTarget==='paragraph:3').click()");
    await wait("!![...document.querySelectorAll('#preview [data-studio-visual-target]')].find(e=>e.dataset.studioVisualTarget==='paragraph:3')?.querySelector('.studio-visual-field')");
    await run("document.querySelector('.studio-visual-field').innerHTML='Edited <strong>bold</strong> content.';document.querySelector('.studio-visual-apply').click()");
    await wait("!document.querySelector('.studio-visual-field')");await new Promise(r=>setTimeout(r,350));
    await edit('list:5','Changed item');
    await edit('cell:8:1:1','99');
    await edit('heading:1','Cancelled title',false);
    await run("document.querySelector('#studio-visual-undo').click()");await wait("document.querySelector('#preview table')?.textContent.includes('42')");
    await run("document.querySelector('#studio-visual-redo').click()");await wait("document.querySelector('#preview table')?.textContent.includes('99')");
    await run("document.querySelector('#save-button').click()");
    for(let i=0;i<100&&!fs.readFileSync(fixture,'utf8').includes('Changed title');i++)await new Promise(r=>setTimeout(r,100));
    const saved=fs.readFileSync(fixture,'utf8');assert.ok(saved.includes('# Changed title'));assert.ok(saved.includes('Edited **bold** content.'));assert.ok(saved.includes('- Changed item'));assert.ok(saved.includes('| Alpha | 99 |'));assert.ok(saved.includes('[Protected link](https://example.com)'));assert.ok(!saved.includes('Cancelled title'));
    // Exercise the actual shortcut and renderer together: display math needs
    // two dollar delimiters even when the expression occupies several lines.
    await run("document.querySelector('#new-tab').click();document.querySelector('[data-mode=split]').click()");
    await wait("document.querySelector('#studio-markdown-toolbar')?.hidden===false");
    await run("document.querySelector('.monaco-editor textarea.inputarea').focus()");
    win.webContents.sendInputEvent({type:'keyDown',keyCode:'End',modifiers:['control']});
    win.webContents.sendInputEvent({type:'keyUp',keyCode:'End',modifiers:['control']});
    await win.webContents.insertText('\n\n已知公式：，继续说明');
    for(let i=0;i<5;i++){win.webContents.sendInputEvent({type:'keyDown',keyCode:'Left'});win.webContents.sendInputEvent({type:'keyUp',keyCode:'Left'});}
    await run("document.querySelector('[data-md-action=math]').click()");
    await wait("!!document.querySelector('#preview .katex-display')");
    assert.match(await run("document.querySelector('#preview .katex-display').textContent"),/x/);
    assert.match(await run("document.querySelector('#preview').textContent"),/已知公式：[\s\S]*继续说明/);
    clearTimeout(timer);finish();
  }catch(error){clearTimeout(timer);finish(error);}
}));
require('../electron/main.cjs');
