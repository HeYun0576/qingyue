// A template must render its own image bytes safely through import, added modules,
// another active document, generation and disk reopen.
const {app,dialog}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'qy-template-assets-'));
app.setPath('userData',profile);process.env.QINGYUE_EDITION='studio';
const source=path.join(profile,'source.md'),blank=path.join(profile,'without-assets.md'),output=path.join(profile,'template-copy.md');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=','base64');
const id='qy-image-'+crypto.createHash('sha256').update(png).digest('hex'),uri='data:image/png;base64,'+png.toString('base64');
const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="64" viewBox="0 0 160 64" onload="window.qyTemplateSvgExecuted=true"><defs><linearGradient id="paint"><stop offset="0" stop-color="#2563eb"/><stop offset="1" stop-color="#10b981"/></linearGradient></defs><rect width="160" height="64" fill="url(#paint)"/><text x="12" y="38" fill="#fff">模板图片</text><image href="https://example.invalid/blocked-svg-preview.png" width="1" height="1"/></svg>','utf8');
const svgId='qy-image-'+crypto.createHash('sha256').update(svg).digest('hex'),svgUri='data:image/svg+xml;base64,'+svg.toString('base64');
const original='# 带图文档\n\n![内嵌图片]['+id+']\n\n![内嵌SVG]['+svgId+']\n\n![外部图片](https://example.invalid/blocked-template-preview.png)\n\n<!-- qingyue:assets:v1 -->\n\n['+id+']: '+uri+'\n['+svgId+']: '+svgUri+'\n\n<!-- /qingyue:assets -->\n';
fs.writeFileSync(source,original);fs.writeFileSync(blank,'# 无图片资产的当前文档\n');process.argv.splice(1,process.argv.length-1,source);
let done=false,openSelection=output;
const timer=setTimeout(()=>finish(Error('template image smoke timeout')),120000);
function finish(error){if(done)return;done=true;clearTimeout(timer);if(error)console.error(error);else console.log('Template image smoke passed: gallery, builder and arranger safely decode embedded images; templates retain their own assets across document switches, generation, save and reopen');app.exit(error?1:0);}
app.on('browser-window-created',(_event,win)=>win.webContents.once('did-finish-load',async()=>{
  try{
    const run=js=>win.webContents.executeJavaScript(js);
    async function wait(js){for(let i=0;i<160;i++){if(await run(js))return;await new Promise(resolve=>setTimeout(resolve,200));}throw Error('Timed out: '+js);}
    async function assertStudioImages(selector){
      const embedded=JSON.stringify(selector+' img[alt="内嵌图片"]'),embeddedSvg=JSON.stringify(selector+' img[alt="内嵌SVG"]'),external=JSON.stringify(selector+' img[alt="外部图片"]');
      await wait('!!document.querySelector('+embedded+')');
      await run('document.querySelector('+embedded+').scrollIntoView({block:"center"})');
      await wait('(()=>{const image=document.querySelector('+embedded+');return image.complete&&image.naturalWidth===1&&image.naturalHeight===1&&image.getAttribute("src")==='+JSON.stringify(uri)+'})()');
      await wait('!!document.querySelector('+embeddedSvg+')');
      await run('document.querySelector('+embeddedSvg+').scrollIntoView({block:"center"})');
      await wait('(()=>{const image=document.querySelector('+embeddedSvg+');return image.complete&&image.naturalWidth===160&&image.naturalHeight===64&&image.getAttribute("src")?.startsWith("data:image/svg+xml;base64,")})()');
      const sanitizedSvg=await run('(()=>{const uri=document.querySelector('+embeddedSvg+').getAttribute("src"),binary=atob(uri.slice(uri.indexOf(",")+1)),text=new TextDecoder("utf-8",{fatal:true}).decode(Uint8Array.from(binary,character=>character.charCodeAt(0))),xml=new DOMParser().parseFromString(text,"image/svg+xml");return {valid:xml.documentElement.localName==="svg"&&!xml.querySelector("parsererror"),text:xml.querySelector("text")?.textContent,gradientStops:xml.querySelectorAll("linearGradient#paint stop").length,paint:xml.querySelector("rect")?.getAttribute("fill"),activeAttributes:[...xml.querySelectorAll("*")].some(element=>[...element.attributes].some(attribute=>/^on/i.test(attribute.name))),externalImages:xml.querySelectorAll("image").length}})()');
      assert.deepEqual(sanitizedSvg,{valid:true,text:'模板图片',gradientStops:2,paint:'url(#paint)',activeAttributes:false,externalImages:0},selector+' must sanitize SVG without losing UTF-8 text or local gradients');
      assert.ok(await run('(()=>{const image=document.querySelector('+external+');return !!image&&!["src","srcset","data-qy-native-image"].some(name=>image.hasAttribute(name))})()'),selector+' must keep external image sources blocked');
    }
    const imageReady="(()=>{const png=document.querySelector('#preview img[alt=\"内嵌图片\"]'),svg=document.querySelector('#preview img[alt=\"内嵌SVG\"]');return png?.complete&&png.naturalWidth===1&&svg?.complete&&svg.naturalWidth===160&&svg.naturalHeight===64&&svg.getAttribute('src')==="+JSON.stringify(svgUri)+"})()";
    await wait("document.querySelector('.app-shell')?.dataset.ready==='true'");
    win.setContentSize(1440,1000);
    await run("document.querySelector('[data-mode=preview]').click()");await wait(imageReady);
    await run("(()=>{const b=document.querySelector('[data-studio-module=templates]');if(b.getAttribute('aria-expanded')!=='true')b.click()})()");await wait("[...document.querySelectorAll('#studio-insert-panel button')].some(b=>b.textContent==='管理我的模板')");await run("[...document.querySelectorAll('#studio-insert-panel button')].find(b=>b.textContent==='管理我的模板').click()");
    await wait("!!document.querySelector('#studio-template-from-current')");
    await run("document.querySelector('#studio-template-arranger').click()");
    await wait("!!document.querySelector('#studio-arrange-render')");
    await assertStudioImages('#studio-arrange-render');
    await run("document.querySelector('#studio-arrange-open-template-center').click()");
    await wait("!!document.querySelector('#studio-template-from-current')");
    await run("document.querySelector('[data-template-tab=build]').click();document.querySelector('#studio-template-from-current').click()");
    await wait("document.querySelector('#studio-template-block-count')?.textContent==='1 个模块'");
    await assertStudioImages('#studio-template-builder-document');
    await run("document.querySelector('.studio-template-module').click();const field=document.querySelector('#studio-template-block-editor textarea');field.value='## 追加模块\\n\\n附加说明。\\n';field.dispatchEvent(new Event('input',{bubbles:true}))");
    await wait("document.querySelector('#studio-template-builder-document')?.textContent.includes('附加说明。')");
    await assertStudioImages('#studio-template-builder-document');
    await run("document.querySelector('#studio-template-save').click()");
    await wait("document.querySelector('#studio-template-gallery-view')?.hidden===false");
    await assertStudioImages('#studio-template-preview');
    assert.ok(await run("localStorage.getItem('qingyue-studio-custom-templates-v1').includes("+JSON.stringify(uri)+")"));
    assert.ok(await run("localStorage.getItem('qingyue-studio-custom-templates-v1').includes("+JSON.stringify(svgUri)+")"),'Sanitizing previews must not rewrite the original SVG in the saved template');
    // The active document has no matching assets. Both preview surfaces must
    // resolve the saved template's own trailer, not borrow activeTab assets.
    await run("document.querySelector('#utility-close').click()");
    await wait("document.querySelector('#utility-modal').hidden");
    openSelection=blank;await run("document.querySelector('#open-button').click()");
    await wait("document.querySelector('#filename')?.textContent==='without-assets.md'");
    await run("(()=>{const b=document.querySelector('[data-studio-module=templates]');if(b.getAttribute('aria-expanded')!=='true')b.click()})()");await wait("[...document.querySelectorAll('#studio-insert-panel button')].some(b=>b.textContent==='管理我的模板')");await run("[...document.querySelectorAll('#studio-insert-panel button')].find(b=>b.textContent==='管理我的模板').click()");
    await wait("[...document.querySelectorAll('.studio-template-card h3')].some(title=>title.textContent==='source（副本模板）')");
    await run("[...document.querySelectorAll('.studio-template-card')].find(card=>card.querySelector('h3')?.textContent==='source（副本模板）').click()");
    await assertStudioImages('#studio-template-preview');
    await run("[...document.querySelectorAll('.studio-template-card.selected button')].find(button=>button.textContent==='编辑').click()");
    await wait("document.querySelector('#studio-template-builder-view')?.hidden===false");
    await assertStudioImages('#studio-template-builder-document');
    await run("document.querySelector('[data-template-tab=use]').click()");
    await run("document.querySelector('#studio-template-use').click()");
    await wait("document.querySelector('#utility-modal').hidden");
    await wait(imageReady);
    assert.ok(await run("document.querySelector('#preview').textContent.includes('附加说明。')"));
    await run("document.querySelector('#save-button').click()");
    for(let i=0;i<100&&!fs.existsSync(output);i++)await new Promise(resolve=>setTimeout(resolve,100));
    const {splitEmbeddedAssets}=await import('../electron/embedded-assets.mjs');
    const saved=splitEmbeddedAssets(fs.readFileSync(output,'utf8'));
    assert.equal(saved.assets.get(id),uri);assert.equal(saved.assets.get(svgId),svgUri,'Saving generated Markdown must preserve the original SVG bytes');assert.match(saved.body,/追加模块/);
    assert.equal(fs.readFileSync(source,'utf8'),original,'Creating a template must preserve its source document');
    await wait("!document.querySelector('#saved-state').classList.contains('unsaved')");
    await run("document.querySelector('#document-tabs .document-tab.active .tab-close').click()");
    await wait("document.querySelector('#filename')?.textContent==='without-assets.md'");
    openSelection=output;await run("document.querySelector('#open-button').click()");
    await wait("document.querySelector('#filename')?.textContent==='template-copy.md'");
    await run("document.querySelector('[data-mode=preview]').click()");await wait(imageReady);
    assert.equal(splitEmbeddedAssets(fs.readFileSync(output,'utf8')).assets.get(svgId),svgUri,'Reopening must preserve the original SVG bytes');
    finish();
  }catch(error){finish(error);}
}));
require('../electron/main.cjs');
dialog.showSaveDialog=async()=>({canceled:false,filePath:output});
dialog.showOpenDialog=async()=>({canceled:false,filePaths:[openSelection]});
