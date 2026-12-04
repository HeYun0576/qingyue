const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createStudioTray}=require('../electron/studio-tray.cjs');

function setup(t,{supported=true,fail=false,preferencesFile}={}) {
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'qingyue-tray-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const trace=[];
  const window={minimized:false,isVisible:()=>true,isDestroyed:()=>false,isMinimized(){return this.minimized;},restore(){this.minimized=false;trace.push('restore');},show:()=>trace.push('show'),focus:()=>trace.push('focus'),hide:()=>trace.push('hide')};
  const tray=new EventEmitter();
  Object.assign(tray,{setToolTip(value){this.label=value;},setContextMenu(value){this.menu=value;},isDestroyed(){return !!this.deleted;},destroy(){this.deleted=true;trace.push('dispose');}});
  const options={supported,getWindow:()=>window,icon:'studio-book.ico',createTray:icon=>{trace.push(icon);if(fail)throw Error('system tray unavailable');return tray;},buildMenu:items=>items,requestQuit:()=>trace.push('quit'),preferencesFile:preferencesFile??(()=>path.join(directory,'prefs.json')),warn:()=>trace.push('warn')};
  const controls=createStudioTray(options);
  const close=(modifiers={})=>controls.onClose({preventDefault:()=>trace.push('prevent')},{allowClose:false,rendererReady:true,flush:()=>trace.push('flush'),...modifiers});
  return {controls,options,tray,window,trace,close};
}

test('default-off closes normally; approved renderer response is not intercepted',t=>{
  const {controls,close,trace}=setup(t);
  assert.deepEqual(controls.restore(),{supported:true,enabled:false});
  close();
  assert.deepEqual(trace,['prevent','flush']);
  close({allowClose:true});
  assert.deepEqual(trace,['prevent','flush']);
});

test('enabled close hides only after the book tray works; reopen restores and focuses',t=>{
  const {controls,tray,window,close,trace}=setup(t);
  controls.update(true);
  close();
  assert.deepEqual(trace,['studio-book.ico','prevent','hide']);
  assert.equal(tray.label,'轻阅 Studio');
  window.minimized=true;
  tray.emit('click');
  assert.deepEqual(trace.slice(-3),['restore','show','focus']);
  tray.menu[0].click();
  assert.deepEqual(trace.slice(-2),['show','focus']);
});

test('explicit exit requests renderer save, repeated closes cannot start duplicate flush, cancel allows next close to hide',t=>{
  const {controls,tray,close,trace}=setup(t);
  controls.update(true);
  tray.menu[2].click();
  controls.beforeQuit();
  close();close();
  assert.equal(trace.filter(x=>x==='quit').length,1);
  assert.equal(trace.filter(x=>x==='flush').length,1);
  assert(!trace.includes('hide'));
  controls.cancelClose();
  close();
  assert.equal(trace.at(-1),'hide');
  controls.dispose();
  assert(tray.isDestroyed());
});

test('system quit bypasses hide; unavailable renderer is not left pending',t=>{
  const {controls,close,trace}=setup(t);
  controls.update(true);
  controls.beforeQuit();
  close({rendererReady:false});
  assert.deepEqual(trace,['studio-book.ico']);
});

test('setting persists across startup, and disable releases the tray',t=>{
  const {controls,options,tray,trace,close}=setup(t);
  controls.update(true);
  assert.deepEqual(createStudioTray(options).restore(),{supported:true,enabled:true});
  controls.update(false);
  assert(tray.isDestroyed());
  assert.equal(createStudioTray(options).restore().enabled,false);
  close();
  assert.deepEqual(trace.slice(-2),['prevent','flush']);
});

test('tray creation failure and unsupported platforms never hide the only window',t=>{
  const invalid=setup(t,{fail:true});
  assert.throws(()=>invalid.controls.update(true),/无法创建系统托盘图标/);
  assert.equal(invalid.controls.state().enabled,false);
  invalid.close();
  assert.deepEqual(invalid.trace.slice(-2),['prevent','flush']);
  const unsupported=setup(t,{supported:false});
  assert.deepEqual(unsupported.controls.restore(),{supported:false,enabled:false});
  assert.throws(()=>unsupported.controls.update(true),/无效/);
  unsupported.close();
  assert.deepEqual(unsupported.trace,['prevent','flush']);
});

test('the Windows configuration embeds and ships the same Studio icon without changing Lite/full branding',()=>{
  const config=require('../build/studio-builder.cjs');
  assert.equal(config.win.icon,'build/studio-icon.ico');
  assert.equal(config.nsis.installerIcon,config.win.icon);
  assert.equal(config.nsis.uninstallerIcon,config.win.icon);
  assert.equal(require('../package.json').build.win.icon,'build/icon.ico');
  assert.equal(config.appId,'com.local.qingyue.studio');
  for(const file of ['build/studio-icon.ico','build/studio-icon.png']){
    assert(config.files.includes(file));
    assert(fs.statSync(path.resolve(__dirname,'..',file)).size>0);
  }
  const data=fs.readFileSync(path.resolve(__dirname,'../build/studio-icon.ico'));
  assert.equal(data.readUInt16LE(2),1);
  const widthValues=Array.from({length:data.readUInt16LE(4)},(_,index)=>data[6+16*index]||256);
  for(const size of [16,24,32,48,256])assert(widthValues.includes(size));
});
