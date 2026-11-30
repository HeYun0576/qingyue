// Real Electron: publish PDF, DOCX and offline HTML from one source.
const {app,ipcMain}=require('electron'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'qy-pub-smoke-'));app.setPath('userData',tmp);process.env.QINGYUE_EDITION='studio';
const fixture=path.join(tmp,'publication.md'),fence=String.fromCharCode(96).repeat(3),logo=path.join(tmp,'demo-logo.png');
fs.writeFileSync(logo,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWZkAAAAASUVORK5CYII=','base64'));
const source=['# Publication body','## Section one','Original editable content.','![Remote blocked](https://invalid.example.test/image.png)','![Local embedded demo](demo-logo.png)',fence+'echarts','{"title":{"text":"Sales"},"xAxis":{"type":"category","data":["A","B"]},"yAxis":{"type":"value"},"series":[{"type":"bar","data":[2,3]}]}',fence,'## Section two','### Subsection','#### Deep heading four','##### Deep heading five','###### Deep heading six','- Parent item\n  - Nested item','| A | B |\n|---|---|\n|1|2|'].join('\n\n');
fs.writeFileSync(fixture,source);const invalidFixture=path.join(tmp,'invalid.md');fs.writeFileSync(invalidFixture,['# Invalid report',fence+'echarts','{"series":[{"type":"unsupported"}]}',fence].join('\n\n'));let openSelection=logo;process.argv.splice(1,process.argv.length-1,fixture);
let done=false;function finish(error){if(done)return;done=true;if(error)console.error(error);else console.log('Studio publication smoke passed: offline HTML, real PDF, editable DOCX, original document preserved');app.exit(error?1:0);}
const timer=setTimeout(()=>finish(Error('publication smoke timeout')),180000);
app.on('browser-window-created',(_e,win)=>{if(win.webContents.getURL()||win===undefined)return;win.webContents.once('did-finish-load',async()=>{
  if(done||!win.webContents.getURL().includes('index.html'))return;
  try{
    const run=async js=>{try{return await win.webContents.executeJavaScript(js);}catch(e){throw Error('Renderer script failed: '+js+'\n'+e);}};
    async function wait(js){for(let i=0;i<240;i++){if(await run(js))return;await new Promise(r=>setTimeout(r,250));}throw Error('Timed out: '+js);}
    await wait("document.querySelector('.app-shell')?.dataset.ready==='true'");
    await run("document.querySelector('#export-button').click();document.querySelector('#studio-publish-button').click()");
    await wait("!!document.querySelector('#studio-pub-preview')");
    await run("document.querySelector('#studio-pub-title').value='Studio test publication';document.querySelector('#studio-pub-header').value='Publication header';document.querySelector('#studio-pub-footer').value='Publication footer';document.querySelector('#studio-pub-watermark').value='DEMO';document.querySelector('#studio-pub-logo').click()");
    await wait("document.querySelector('#studio-pub-logo-status')?.textContent.includes('demo-logo.png')");
    await run("document.querySelector('#studio-pub-preview').click()");
    await wait("document.querySelector('[data-pub-format=html]')?.disabled===false");
    const html=await run("document.querySelector('#studio-pub-frame').srcdoc");
    assert.ok(html.includes('Studio test publication')&&html.includes('studio-publication-toc')&&html.includes('Original editable content.')&&html.includes('<svg'));
    assert.ok(!html.includes('invalid.example.test/image.png'));assert.ok(html.includes('Content-Security-Policy'));assert.ok(html.includes('studio-publication-watermark')&&html.includes('DEMO'));assert.ok(html.includes('studio-publication-logo')&&html.includes('data:image/png;base64,'));assert.ok(html.includes('Local embedded demo'));
    for(const format of ['html','pdf','docx']){
      const target=path.join(tmp,'Studio test publication.'+format);
      await run("document.querySelector('[data-pub-format="+format+"]').click()");
      for(let i=0;i<240&&!fs.existsSync(target);i++)await new Promise(r=>setTimeout(r,250));
      await wait("document.querySelector('[data-pub-format="+format+"]')?.disabled===false");
      assert.ok(fs.existsSync(target),format+' was not exported');
      const bytes=fs.readFileSync(target);assert.ok(bytes.length>1000);
      if(format==='pdf')assert.equal(bytes.subarray(0,4).toString(),'%PDF');
      if(format==='html')assert.ok(bytes.toString().includes('studio-publication-cover'));
      if(format==='docx'){assert.equal(bytes.subarray(0,2).toString(),'PK');const reopened=await require('../electron/office.cjs').readDocx(target);assert.match(reopened.html,/Original editable content/);assert.match(reopened.html,/Studio test publication/);assert.match(reopened.html,/<h4[^>]*>[^<]*Deep heading four/);assert.match(reopened.html,/<h5[^>]*>[^<]*Deep heading five/);assert.match(reopened.html,/<h6[^>]*>[^<]*Deep heading six/);assert.equal((reopened.html.match(/Nested item/g)||[]).length,1);}
    }
    assert.equal(fs.readFileSync(fixture,'utf8'),source);
    assert.ok(await run("document.querySelector('#studio-pub-check')?.textContent.includes('远程图片')"));
    await run("document.querySelector('#utility-close').click()");openSelection=invalidFixture;
    await run("document.querySelector('#open-button').click()");await wait("document.querySelector('#filename')?.textContent==='invalid.md'");
    await run("document.querySelector('#export-button').click();document.querySelector('#studio-publish-button').click()");await wait("!!document.querySelector('#studio-pub-preview')");
    await run("document.querySelector('#studio-pub-preview').click()");await wait("!!document.querySelector('#studio-pub-frame')?.srcdoc && !document.querySelector('#studio-pub-override-label')?.hidden");
    assert.equal(await run("document.querySelector('[data-pub-format=pdf]').disabled"),true);
    await run("document.querySelector('#studio-pub-override').click()");assert.equal(await run("document.querySelector('[data-pub-format=pdf]').disabled"),false);
    await run("document.querySelector('#studio-pub-override').click();document.querySelector('#studio-pub-check .studio-pub-check-row.error button').click()");await wait("document.querySelector('#utility-modal').hidden");
    const evidence=path.join(__dirname,'..','release','studio-publication-demo');fs.mkdirSync(evidence,{recursive:true});for(const ext of ['html','pdf','docx'])fs.copyFileSync(path.join(tmp,'Studio test publication.'+ext),path.join(evidence,'Studio-publication-demo.'+ext));fs.writeFileSync(path.join(evidence,'README.txt'),'Synthetic publication smoke fixture only; not customer documents.\nHTML/PDF are static; Word preserves editable text and static visuals.\n');
    clearTimeout(timer);finish();
  }catch(error){clearTimeout(timer);finish(error);}
});});
require('../electron/main.cjs');
ipcMain.removeHandler('dialog:save-as');ipcMain.handle('dialog:save-as',(_event,suggested)=>path.join(tmp,path.basename(suggested)));

ipcMain.removeHandler('dialog:open');ipcMain.handle('dialog:open',()=>openSelection);
