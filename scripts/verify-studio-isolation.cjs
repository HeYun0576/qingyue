const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
function contains(dir,marker){
  return fs.readdirSync(dir,{withFileTypes:true}).some(entry=>{
    const p=path.join(dir,entry.name);
    return entry.isDirectory()?contains(p,marker):/\.(?:js|html)$/.test(entry.name)&&fs.readFileSync(p,'utf8').includes(marker);
  });
}
assert.ok(contains('dist-studio','studio-preview-button'),'Studio composer missing');
for(const dir of ['dist','dist-lite','dist-tauri'])assert.ok(!contains(dir,'studio-preview-button'),dir+' unexpectedly bundles Studio UI');
console.log('Studio composer is excluded from Full, Electron Lite and Tauri Lite builds.');
