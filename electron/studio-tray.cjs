const fs = require('node:fs');
const path = require('node:path');

function createStudioTray({supported, getWindow, icon, createTray, buildMenu, requestQuit, preferencesFile, warn=console.warn}) {
  let tray, enabled=false, quitting=false, awaitingClose=false;
  const state=()=>({supported,enabled});
  function show() {
    const window=getWindow();
    if(!window||window.isDestroyed())return;
    if(window.isMinimized())window.restore();
    window.show();
    window.focus();
  }
  function quit() {
    if(awaitingClose){show();return;}
    quitting=true;
    show();
    requestQuit();
  }
  function dispose() {
    const previous=tray;tray=undefined;
    if(previous&&!previous.isDestroyed())previous.destroy();
  }
  function ensureTray() {
    if(tray&&!tray.isDestroyed())return;
    try{
      tray=createTray(icon);
      tray.setToolTip('轻阅 Studio');
      tray.setContextMenu(buildMenu([{label:'打开轻阅 Studio',click:show},{type:'separator'},{label:'退出轻阅 Studio',click:quit}]));
      tray.on('click',show);
      tray.on('double-click',show);
    }catch(error){
      dispose();
      throw Error('无法创建系统托盘图标，窗口不会隐藏。',{cause:error});
    }
  }
  function restore() {
    if(!supported)return state();
    try{
      if(JSON.parse(fs.readFileSync(preferencesFile(),'utf8'))?.closeToTray===true){
        ensureTray();
        enabled=true;
      }
    }catch(error){if(error.code!=='ENOENT')warn('Studio 托盘偏好未加载',error);}
    return state();
  }
  function update(value) {
    if(!supported||typeof value!=='boolean')throw Error('无效的 Studio 系统托盘设置');
    if(value)ensureTray();
    const file=preferencesFile(),temporary=file+'.tmp';
    try{
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(temporary,JSON.stringify({closeToTray:value}));
      fs.renameSync(temporary,file);
    }catch(error){
      if(!enabled)dispose();
      try{fs.rmSync(temporary,{force:true});}catch{/* keep original failure */}
      throw Error('未能保存系统托盘设置。',{cause:error});
    }
    enabled=value;
    if(!enabled){if(getWindow()?.isVisible()===false)show();dispose();}
    return state();
  }
  function beforeQuit() {quitting=true;}
  function cancelClose() {quitting=false;awaitingClose=false;}
  function onClose(event,{allowClose,rendererReady,flush}) {
    if(allowClose)return;
    if(supported&&enabled&&!quitting&&rendererReady&&!awaitingClose){
      try{ensureTray();}catch(error){warn('Studio 系统托盘不可用，改为正常退出',error);}
      if(tray&&!tray.isDestroyed()){
        event.preventDefault();
        getWindow().hide();
        return;
      }
    }
    if(!rendererReady)return;
    event.preventDefault();
    if(awaitingClose)return;
    awaitingClose=true;
    if(quitting)show();
    flush();
  }
  return {state,restore,update,show,quit,dispose,beforeQuit,cancelClose,onClose};
}
module.exports={createStudioTray};
