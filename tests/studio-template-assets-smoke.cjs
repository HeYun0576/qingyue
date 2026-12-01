// A template must carry its own image bytes through import, added modules and disk reopen.
const {app,dialog}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'qy-template-assets-'));
app.setPath('userData',profile);process.env.QINGYUE_EDITION='studio';
const source=path.join(profile,'source.md'),output=path.join(profile,'template-copy.md');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=','base64');
const id='qy-image-'+crypto.createHash('sha256').update(png).digest('hex'),uri='data:image/png;base64,'+png.toString('base64');
const original='# 带图文档\n\n![内嵌图片]['+id+']\n\n<!-- qingyue:assets:v1 -->\n\n['+id+']: '+uri+'\n\n<!-- /qingyue:assets -->\n';
fs.writeFileSync(source,original);process.argv.splice(1,process.argv.length-1,source);
let done=false;
const timer=setTimeout(()=>finish(Error('template image smoke timeout')),120000);
function finish(error){if(done)return;done=true;clearTimeout(timer);if(error)console.error(error);else console.log('Template image smoke passed: import, append, save template, generate, save and reopen retain embedded images');app.exit(error?1:0);}
app.on('browser-window-created',(_event,win)=>win.webContents.once('did-finish-load',async()=>{
  try{
    const run=js=>win.webContents.executeJavaScript(js);
    async function wait(js){for(let i=0;i<160;i++){if(await run(js))return;await new Promise(resolve=>setTimeout(resolve,200));}throw Error('Timed out: '+js);}
    const imageReady="[...document.querySelectorAll('#preview img')].some(image=>image.complete&&image.naturalWidth>0&&image.src.startsWith('data:image/png'))";
    await wait("document.querySelector('.app-shell')?.dataset.ready==='true'");
    await run("document.querySelector('[data-mode=preview]').click()");await wait(imageReady);
    await run("document.querySelector('#studio-arrange-button').click()");
    await wait("!!document.querySelector('#studio-template-from-current')");
    await run("document.querySelector('[data-template-tab=build]').click();document.querySelector('#studio-template-from-current').click()");
    await wait("document.querySelector('#studio-template-block-count')?.textContent==='1 个模块'");
    await run("document.querySelector('.studio-template-module').click();const field=document.querySelector('#studio-template-block-editor textarea');field.value='## 追加模块\\n\\n附加说明。\\n';field.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#studio-template-save').click()");
    await wait("document.querySelector('#studio-template-gallery-view')?.hidden===false");
    assert.ok(await run("localStorage.getItem('qingyue-studio-custom-templates-v1').includes("+JSON.stringify(uri)+")"));
    await run("document.querySelector('#studio-template-use').click()");
    await wait("document.querySelector('#utility-modal').hidden");
    await wait(imageReady);
    assert.ok(await run("document.querySelector('#preview').textContent.includes('附加说明。')"));
    await run("document.querySelector('#save-button').click()");
    for(let i=0;i<100&&!fs.existsSync(output);i++)await new Promise(resolve=>setTimeout(resolve,100));
    const {splitEmbeddedAssets}=await import('../electron/embedded-assets.mjs');
    const saved=splitEmbeddedAssets(fs.readFileSync(output,'utf8'));
    assert.equal(saved.assets.get(id),uri);assert.match(saved.body,/追加模块/);
    assert.equal(fs.readFileSync(source,'utf8'),original,'Creating a template must preserve its source document');
    await wait("!document.querySelector('#saved-state').classList.contains('unsaved')");
    await run("document.querySelector('#document-tabs .document-tab.active .tab-close').click()");
    await wait("document.querySelector('#filename')?.textContent==='source.md'");
    await run("document.querySelector('#open-button').click()");
    await wait("document.querySelector('#filename')?.textContent==='template-copy.md'");
    await run("document.querySelector('[data-mode=preview]').click()");await wait(imageReady);
    finish();
  }catch(error){finish(error);}
}));
require('../electron/main.cjs');
dialog.showSaveDialog=async()=>({canceled:false,filePath:output});
dialog.showOpenDialog=async()=>({canceled:false,filePaths:[output]});
