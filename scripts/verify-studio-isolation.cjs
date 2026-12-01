const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
function contains(dir,marker){
  return fs.readdirSync(dir,{withFileTypes:true}).some(entry=>{
    const p=path.join(dir,entry.name);
    return entry.isDirectory()?contains(p,marker):/\.(?:js|html)$/.test(entry.name)&&fs.readFileSync(p,'utf8').includes(marker);
  });
}
const studioMarkers=['studio-preview-button','studio-arrange-apply','studio-add-output','studio-whiteboard-insert','studio-mindmap-insert','studio-publish-button','studio-pub-frame','studio-visual-button','studio-visual-field','studio-pub-check','studio-copy-annotation-tasks','studio-special-type','studio-graph-nodes','studio-apply-graph','studio-scene-edit','studio-whiteboard-snapshot','studio-mindmap-snapshot','studio-whiteboard-background','studio-mindmap-mode-hint','studio-rail','studio-inspector','studio-chart-gallery','studio-map-fill','studio-pub-fit-page','studio-inline-actions','studio-command-menu','studioVisualTarget','studio-canvas-draft','studio-asset-grid','qingyue-studio-whiteboard-library-v1','data-qy-studio-preview-image'];
for(const marker of studioMarkers){assert.ok(contains('dist-studio',marker),'Studio missing '+marker);for(const dir of ['dist','dist-lite','dist-tauri'])assert.ok(!contains(dir,marker),dir+' unexpectedly bundles '+marker);}
console.log('Studio composer is excluded from Full, Electron Lite and Tauri Lite builds.');
