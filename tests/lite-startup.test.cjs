const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire,wrap}=require('node:module');

test('Lite main-process registration does not load excluded Studio or Office modules',()=>{
  const filename=path.join(__dirname,'..','electron','main.cjs'),load=createRequire(filename),registered=[];
  const electron={
    app:{isPackaged:false,requestSingleInstanceLock:()=>false,quit(){},on(){}},
    protocol:{registerSchemesAsPrivileged(){}},
    ipcMain:{handle(channel){registered.push(channel);},on(){}},
  };
  const requireLite=id=>{
    if(id==='electron')return electron;
    if(id==='./edition.cjs')return {...load(id),isLite:true,isPackagedStudio:false};
    assert.ok(!/studio-|office\.cjs|^saxes$/.test(id),'Lite tried to load an excluded module: '+id);
    return load(id);
  };
  const runtime=Object.create(process);runtime.argv=[];runtime.env={QINGYUE_EDITION:'lite'};
  const main=vm.runInNewContext(wrap(fs.readFileSync(filename,'utf8')),{process:runtime,Buffer,console,setTimeout,clearTimeout,URL});
  const module={exports:{}};
  main(module.exports,requireLite,module,filename,path.dirname(filename));
  assert.ok(registered.includes('file:read'));
  assert.ok(registered.includes('file:write'));
  assert.ok(registered.includes('app:renderer-ready'));
});
