// Opt-in live acceptance only. Use Studio's official read/run interface;
// never serialize profile storage, API keys, headers, or user's documents.
const path=require('node:path');
function openConfiguredConnection(appRoot,profileData,{safeStorage,session}){
 if(!profileData||!path.isAbsolute(profileData))throw Error('需要显式选择测试所用的 Studio 连接目录');
 const {createStudioAiTransport}=require(path.join(appRoot,'electron','studio-ai.cjs'));
 const {createElectronAiProxy}=require(path.join(appRoot,'electron','studio-ai-proxy.cjs'));
 const transport=createStudioAiTransport({getDataPath:()=>profileData,safeStorage,resolveRoute:createElectronAiProxy(session)});
 let chosen;
 async function select(){
  if(chosen)return chosen;
  const profiles=await transport.listProfiles();
  const candidates=profiles.filter(p=>p.mode==='cloud'&&new URL(p.baseUrl).origin==='https://api.openai.com'&&p.hasKey);
  if(candidates.length!==1)throw Error('没有唯一已配置的 OpenAI 连接；需在 Studio 的 AI 设置中选择测试连接');
  chosen=candidates[0];return chosen;
 }
 return {select,run:async(payload,report)=>{
  const profile=await select();if(payload.profileId!==profile.id)throw Error('测试连接不一致');
  return transport.run(payload,report);
 },cancel:id=>transport.cancel(id),cancelAll:()=>transport.cancelAll(),probe:async()=>transport.testProfile((await select()).id)};
}
module.exports={openConfiguredConnection};
if(process.env.QINGYUE_LIVE_PROBE==='1'){
 const fs=require('node:fs'),{app,safeStorage,session}=require('electron');
 // Electron binds its native credential service to the app profile. Do not
 // copy its Local State / key material into an unrelated testing profile.
 if(process.platform==='win32')app.setAppUserModelId('com.local.qingyue.studio');
 app.setPath('userData',process.env.QINGYUE_LIVE_PROFILE_DATA);
 app.whenReady().then(async()=>{
  const con=openConfiguredConnection(path.resolve(__dirname,'..'),process.env.QINGYUE_LIVE_PROFILE_DATA,{safeStorage,session});
  const selected=await con.select();await con.probe();return {ok:true,model:selected.model};
 }).catch(e=>({ok:false,error:e.message})).then(r=>{fs.writeFileSync(process.env.QINGYUE_LIVE_REPORT,JSON.stringify(r));app.exit(r.ok?0:1);});
}
