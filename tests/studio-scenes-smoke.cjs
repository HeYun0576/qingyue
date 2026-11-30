// Real creative editors, save/reopen and Lite reading of the same single file.
const {app,ipcMain}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const lite=process.env.QINGYUE_EDITION==='lite',profile=fs.mkdtempSync(path.join(os.tmpdir(),'qy-studio-scenes-'));
app.setPath('userData',profile);process.env.QINGYUE_EDITION=lite?'lite':'studio';
const fixture=path.join(profile,'creative.md'),evidence=path.join(__dirname,'..','release','studio-scenes-demo');
const whiteboard=path.join(profile,'source.excalidraw'),mindmap=path.join(profile,'source.mindmap');
const elements=[{id:'box1',type:'rectangle',x:20,y:20,width:180,height:90,angle:0,strokeColor:'#1e40af',backgroundColor:'#dbeafe',fillStyle:'solid',strokeWidth:2,strokeStyle:'solid',roughness:1,opacity:100,groupIds:[],frameId:null,index:'a0',roundness:null,seed:1234,version:1,versionNonce:12345,isDeleted:false,boundElements:[],updated:1,link:null,locked:false}];
fs.writeFileSync(whiteboard,JSON.stringify({type:'excalidraw',version:2,elements,appState:{viewBackgroundColor:'#ffffff'},files:{}}));
fs.writeFileSync(mindmap,JSON.stringify({type:'qingyue-mindmap',version:1,data:{data:{text:'Original root',fontSize:20},children:[{data:{text:'Original child'},children:[]}]}}));
if(lite)fs.copyFileSync(path.join(evidence,'creative.md'),fixture);else fs.writeFileSync(fixture,'# Creative scene demonstration\n\nOriginal text retained.\n');
let openSelection=whiteboard;
process.argv.splice(1,process.argv.length-1,fixture);
let done=false;function finish(error){if(done)return;done=true;if(error)console.error(error);else console.log(lite?'Studio scenes Lite roundtrip passed: snapshot image and graph, hidden source definitions':'Studio scenes smoke passed: real whiteboard and mindmap, bound source reopen/update, single-file save and source preservation');app.exit(error?1:0);}
const timer=setTimeout(()=>finish(Error('scene smoke timeout')),180000);
app.on('browser-window-created',(_e,win)=>win.webContents.once('did-finish-load',async()=>{
 try{
  const run=async js=>{try{return await win.webContents.executeJavaScript(js);}catch(e){throw Error('Renderer script failed: '+js+'\n'+e);}};
  async function wait(js){for(let i=0;i<240;i++){if(await run(js))return;await new Promise(r=>setTimeout(r,250));}throw Error('Timed out: '+js);}
  const markers=()=>run("document.querySelectorAll('#preview .studio-scene-edit').length");
  const verifyPreview=async()=>{
    await wait("!!document.querySelector('#preview img')&&!!document.querySelector('#preview .qy-chart-canvas svg')");
    await wait("document.querySelector('#preview img')?.complete&&document.querySelector('#preview img')?.naturalWidth>0");
    assert.equal(await run("document.querySelector('#preview').textContent.includes('#qy-studio-scene-v1-')"),false);
    assert.equal(await run("document.querySelectorAll('#preview .qy-rich-error').length"),0);
  };
  await wait("document.querySelector('.app-shell')?.dataset.ready==='true'");
  await run("document.querySelector('[data-mode=preview]').click()");
  if(lite){
    await verifyPreview();assert.equal(await markers(),0);
    assert.ok(await run("document.querySelector('#preview').textContent.includes('Original text retained.')"));
    assert.ok(await run("document.querySelector('#preview').textContent.includes('Original root')"));
  }else{
    async function openCreative(){
      await run("document.querySelector('#creative-button').click();document.querySelector('#creative-open').click()");
    }
    await openCreative();
    await wait("!!document.querySelector('#studio-whiteboard-insert')&&!!document.querySelector('#whiteboard-host canvas')");
    // A genuine fixture is rendered by Excalidraw, not an injected snapshot.
    await new Promise(r=>setTimeout(r,600));
    await run("document.querySelector('#studio-whiteboard-insert').click()");
    await wait("document.querySelector('#utility-modal').hidden&&!!document.querySelector('#preview img')");
    await wait("!!document.querySelector('#preview .studio-scene-edit[data-scene-kind=whiteboard]')");
    openSelection=mindmap;await openCreative();
    await wait("!!document.querySelector('#studio-mindmap-insert')&&document.querySelector('#mindmap-host')?.textContent.includes('Original root')");
    await run("document.querySelector('#studio-mindmap-insert').click()");
    await wait("document.querySelector('#utility-modal').hidden&&document.querySelectorAll('#preview .studio-scene-edit').length===2");
    await verifyPreview();
    // Reopen each scene through the rendered document. An update must replace,
    // not append; the mind-map node tree and style remain in the source record.
    await run("document.querySelector('#preview .studio-scene-edit[data-scene-kind=whiteboard]').click()");
    await wait("document.querySelector('#studio-whiteboard-insert')?.textContent.includes('更新文档')&&!!document.querySelector('#whiteboard-host canvas')");
    await new Promise(r=>setTimeout(r,600));
    await run("document.querySelector('#studio-whiteboard-insert').click()");
    await wait("document.querySelector('#utility-modal').hidden&&document.querySelectorAll('#preview .studio-scene-edit').length===2");
    await run("document.querySelector('#preview .studio-scene-edit[data-scene-kind=mindmap]').click()");
    await wait("document.querySelector('#studio-mindmap-insert')?.textContent.includes('更新文档')&&document.querySelector('#mindmap-host')?.textContent.includes('Original child')");
    await run("document.querySelector('#studio-mindmap-insert').click()");
    await wait("document.querySelector('#utility-modal').hidden&&document.querySelectorAll('#preview .studio-scene-edit').length===2");
    await run("document.querySelector('#save-button').click()");
    for(let i=0;i<100&&!fs.readFileSync(fixture,'utf8').includes('#qy-studio-scene-v1-');i++)await new Promise(r=>setTimeout(r,100));
    const output=fs.readFileSync(fixture,'utf8');assert.ok(output.includes('Original text retained.'));
    const {splitEmbeddedAssets,embeddedReferences}=await import('../electron/embedded-assets.mjs');
    const {sceneBindings}=await import('../src/studio/scenes.mjs');
    const md=new(require('markdown-it'))({html:false}),parsed=splitEmbeddedAssets(output),bindings=sceneBindings(parsed.body,md.parse(parsed.body,{references:embeddedReferences(parsed.assets)}));
    assert.equal(bindings.length,2);assert.equal(bindings.find(b=>b.kind==='whiteboard').source.elements[0].id,'box1');assert.equal(bindings.find(b=>b.kind==='mindmap').source.children[0].data.text,'Original child');
    assert.ok(parsed.assets.size>=1);assert.equal((output.match(/^\[qy-studio-scene-/gm)||[]).length,2);
    fs.mkdirSync(evidence,{recursive:true});fs.writeFileSync(path.join(evidence,'creative.md'),output);
    fs.writeFileSync(path.join(evidence,'preview.png'),(await win.webContents.capturePage()).toPNG());
    fs.writeFileSync(path.join(evidence,'README.txt'),'Synthetic Studio-created whiteboard and mind map, with standard Markdown snapshots and bounded editable source definitions. No production data.\n');
    // Close and reopen from disk, proving the data does not depend on a
    // surviving in-memory creative editor.
    await run("document.querySelector('#document-tabs .document-tab.active .tab-close').click()");
    await wait("!document.querySelector('#document-tabs .document-tab')");
    openSelection=fixture;await run("document.querySelector('#open-button').click()");
    await wait("document.querySelector('#filename')?.textContent==='creative.md'");
    await run("document.querySelector('[data-mode=preview]').click()");
    await wait("document.querySelectorAll('#preview .studio-scene-edit').length===2");
  }
  clearTimeout(timer);finish();
 }catch(error){clearTimeout(timer);finish(error);}
}));
require('../electron/main.cjs');
ipcMain.removeHandler('dialog:open');ipcMain.handle('dialog:open',()=>openSelection);
