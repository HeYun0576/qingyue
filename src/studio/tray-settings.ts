type TrayState={supported:boolean;enabled:boolean};
export const traySettingsMarkup=`<section class="settings-section" id="studio-tray-settings" aria-labelledby="studio-tray-title" hidden>
  <div class="settings-section-header"><span class="settings-section-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="6" width="16" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.65"/><path d="M13 14h4" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"/></svg></span><div class="settings-section-copy"><h3 id="studio-tray-title">窗口与退出</h3><p>选择关闭窗口时是否继续在后台运行。</p></div><button class="button ghost" type="button" id="studio-tray-quit" disabled>退出 Studio</button></div>
  <div class="startup-settings">
    <label class="checkbox-setting"><input type="checkbox" id="studio-tray-toggle" aria-describedby="studio-tray-hint" disabled><span>关闭窗口时最小化到托盘</span></label>
    <p class="startup-hint" id="studio-tray-hint">默认关闭。开启后，点击窗口「×」会隐藏到 Windows 通知区域。通过书本图标恢复窗口，右键选择「退出轻阅 Studio」可完全退出。</p>
    <p class="startup-hint" id="studio-tray-feedback" role="status"></p>
  </div>
</section>`;
export async function mountStudioTraySettings(root:HTMLElement){
  const {getStudioTray,setStudioTray,quitStudio}=window.qingyue;
  if(!getStudioTray||!setStudioTray||!quitStudio)return;
  const toggle=root.querySelector<HTMLInputElement>('#studio-tray-toggle')!;
  const quit=root.querySelector<HTMLButtonElement>('#studio-tray-quit')!;
  const note=root.querySelector<HTMLElement>('#studio-tray-feedback')!;
  let state:TrayState;
  try{state=await getStudioTray();}catch{return;}
  if(!state||state.supported!==true||typeof state.enabled!=='boolean')return;
  root.hidden=false;
  toggle.checked=state.enabled;toggle.disabled=false;quit.disabled=false;
  toggle.addEventListener('change',async()=>{
    const next=toggle.checked;toggle.disabled=true;note.textContent='';
    try{const saved=await setStudioTray(next);if(!saved||saved.supported!==true||typeof saved.enabled!=='boolean')throw Error('无效托盘响应');state=saved;note.textContent='已保存';}catch{note.textContent='未能保存设置；原设置不变。';}
    finally{toggle.checked=state.enabled;toggle.disabled=false;}
  });
  quit.addEventListener('click',async()=>{
    note.textContent='';
    try{await quitStudio();}catch{note.textContent='未能退出，请从窗口关闭按钮或系统托盘退出。';}
  });
}
