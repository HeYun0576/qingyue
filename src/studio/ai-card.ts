import './ai-card.css';
import {isStudioAiDemoMeeting} from '../../electron/ai-meeting.mjs';
import {studioAiTurnRoute,studioAiHasScopedKeep,studioAiEditScope,studioAiCodeRequest,isStudioLocalClear,studioAiLineRange,studioAiLineScopeLabel,studioAiFlowchartRequest,STUDIO_AI_FLOWCHART_SCOPE_LABEL,STUDIO_AI_SEMANTIC_SCOPE_LABEL,studioAiChartColumnTask,type StudioAiIntentMode} from './ai-chat-intent.mjs';
import {studioLiteralRequest} from './ai-literal-edits.mjs';
import {isStudioLocalCheck,parseStudioLocalExport,splitStudioEditExport,studioLocalExportLabels,type StudioLocalExport} from './ai-local-export.mjs';

export type StudioAiScope='current'|'document';
export type StudioAiProfile={id:string;name:string;mode:'local'|'cloud';baseUrl:string;model:string;hasKey:boolean;keyStorage:'none'|'session'|'secure';keyByteLength?:number};
export type StudioAiProfileInput={id?:string;name:string;mode:StudioAiProfile['mode'];baseUrl:string;model:string;apiKey?:string};
export type StudioAiDiscoveryInput=Pick<StudioAiProfileInput,'id'|'mode'|'baseUrl'|'apiKey'>;
export type StudioAiEvent={label:string;detail?:string;input?:string;output?:string;preview?:{before?:string;after?:string};line?:number;status?:'working'|'success'|'error'|'cancelled'|'skipped'};
export type StudioAiUndoResult={ok:boolean;message:string};
export type StudioAiResult={message:string;outcomeLabel?:string;changed?:boolean;line?:number;undo?:()=>Promise<StudioAiUndoResult>;textOnlyChat?:true};
export type StudioAiChartSelection={key:string;category:number;value:number};
export type StudioAiChartTable={key:string;line:number;columns:string[];numeric:readonly boolean[]};
export type StudioAiChatMessage={role:'user'|'assistant';content:string};
type TurnInput={semantic?:true;chartColumns?:StudioAiChartSelection;prompt:string;profileId:string;scope:StudioAiScope;selectedScopeLabel:string;profileIdentity:string;signal:AbortSignal;emit:(event:StudioAiEvent)=>void};
type Capability={label:string;detail?:string;available?:boolean};
export type StudioAiModelsApi={
 listProfiles:()=>Promise<StudioAiProfile[]>;
 saveProfile:(input:StudioAiProfileInput)=>Promise<StudioAiProfile>;
 deleteProfile:(id:string)=>Promise<boolean>;
 testProfile:(id:string)=>Promise<{ok:true}>;
 discoverModels:(input:StudioAiDiscoveryInput)=>Promise<string[]>;
};
export type StudioAiCardOptions={
 models:ReturnType<typeof createStudioAiModels>;
 openSettings:(trigger:HTMLButtonElement)=>void;
 run:(input:TurnInput)=>Promise<StudioAiResult>;
 chat:(input:{prompt:string;history:StudioAiChatMessage[];profileId:string;signal:AbortSignal;emit:(event:StudioAiEvent)=>void})=>Promise<StudioAiResult>;
 locate:(line:number)=>void;
 scopeLabel:(prompt?:string)=>string;
 boundElement?:()=>boolean;
 documentKey:()=>string|null|undefined;
 capabilities?:()=>Capability[];
 localImage?:()=>{label:string;clear:()=>void}|undefined;
 chartTable?:()=>StudioAiChartTable|undefined;
 localEdit?:(prompt:string,signal:AbortSignal,emit:(event:StudioAiEvent)=>void,selectedScopeLabel:string)=>Promise<StudioAiResult>;
 localClear?:(signal:AbortSignal,emit:(event:StudioAiEvent)=>void)=>Promise<StudioAiResult>;
 localCheck?:(signal:AbortSignal,emit:(event:StudioAiEvent)=>void)=>Promise<StudioAiResult>;
 localExport?:(format:StudioLocalExport,signal:AbortSignal,emit:(event:StudioAiEvent)=>void)=>Promise<StudioAiResult>;
};

type LoggedEvent=StudioAiEvent&{time:number};
type Turn={reveal?:string;chatIdentity?:string;chatProfileId?:string;chatText?:string;prompt:string;where:string;scope:string;events:LoggedEvent[];status:'running'|'complete'|'error'|'cancelled';expanded?:boolean;result?:StudioAiResult;reverted?:boolean;undoNotice?:string;cancelNote?:string};
const histories=new Map<string,Turn[]>();
const draftsByDocument=new Map<string,{text:string;mode:StudioAiIntentMode}>();

const presets=[
 ['ollama','Ollama','local','http://127.0.0.1:11434/v1'],
 ['lmstudio','LM Studio','local','http://127.0.0.1:1234/v1'],
 ['llama','llama.cpp','local','http://127.0.0.1:8080/v1'],
 ['local','本地自定义','local',''],
 ['deepseek','DeepSeek','cloud','https://api.deepseek.com/v1'],
 ['openai','OpenAI','cloud','https://api.openai.com/v1'],
 ['modelscope','魔搭 ModelScope','cloud','https://api-inference.modelscope.cn/v1'],
 ['qwen','千问（百炼）','cloud','https://dashscope.aliyuncs.com/compatible-mode/v1'],
 ['kimi','Kimi','cloud','https://api.moonshot.cn/v1'],
 ['glm','GLM（智谱）','cloud','https://open.bigmodel.cn/api/paas/v4'],
 ['gemini','Google Gemini 兼容接口（需验证）','cloud','https://generativelanguage.googleapis.com/v1beta/openai'],
 ['claude','Claude 兼容接口（需验证）','cloud',''],
 ['meta','Meta Llama 托管接口','cloud',''],
 ['custom','其他 OpenAI 兼容接口','cloud','']
] as const;
export const DEMO_MEETING_LABEL='模拟成稿 · 不发送原正文';
export const DOCUMENT_SCOPE_LABEL='当前文档（本轮最多 48 个内容块）';
export const chartScopeLabel=(table:StudioAiChartTable,selection:StudioAiChartSelection)=>'第 '+table.line+' 行表格 · 仅「'+table.columns[selection.category]+'」和「'+table.columns[selection.value]+'」两列';
const labels={working:'进行中',success:'成功',error:'失败',cancelled:'已停止',skipped:'未执行'} as const;
const turnStateLabels={running:'正在处理',complete:'已完成',error:'未能完成',cancelled:'已停止'} as const;
function turnReceipt(turn:Turn){
 const summary=turn.reverted?'已撤销正文':turn.result?.outcomeLabel??turnStateLabels[turn.status];
 const out=['轻阅studio · 操作记录','', '用户要求：'+turn.prompt,'执行方：'+turn.where,'范围：'+turn.scope,'状态：'+summary];
 if(turn.result?.message)out.push('结果：'+turn.result.message);
 else if(turn.status==='error'){
  const why=[...turn.events].reverse().find(event=>event.status==='error')?.detail;
  if(why)out.push('结果：'+why);
 }
 if(turn.undoNotice)out.push('撤销结果：'+turn.undoNotice);
 out.push('','执行步骤');
 for(const [i,event] of turn.events.entries()){
  out.push((i+1)+'. '+event.label+(event.status?' · '+labels[event.status]:'')+(event.line?' · 正文第 '+event.line+' 行':''));
  if(event.detail)out.push('   说明：'+event.detail);
  if(event.input)out.push('   输入：'+event.input);
  if(event.output)out.push('   输出：'+event.output);
  if(event.preview?.before!==undefined)out.push('   修改前：'+event.preview.before);
  if(event.preview?.after!==undefined)out.push('   修改后：'+event.preview.after);
 }
 return out.join('\n');
}

const btn=(caption:string,fn:()=>void)=>{const e=document.createElement('button');e.type='button';e.textContent=caption;e.onclick=fn;return e;};
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,cls:string,content?:string)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(content)e.textContent=content;return e;};

const portrait=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none" aria-hidden="true">
 <path d="M6 18a13 13 0 0 1 13-13h10a13 13 0 0 1 13 13v12a13 13 0 0 1-13 13H19A13 13 0 0 1 6 30Z" fill="#DFDCFF"/>
 <path d="M24 12v5" stroke="#6254D4" stroke-width="2.5" stroke-linecap="round"/><circle cx="24" cy="11" r="2.5" fill="#6254D4"/>
 <path d="M12.5 24a7.5 7.5 0 0 1 7.5-7.5h8a7.5 7.5 0 0 1 7.5 7.5v3a7.5 7.5 0 0 1-7.5 7.5h-5.8l-4.9 3v-3.3a7.5 7.5 0 0 1-4.8-7Z" fill="#594AC0"/>
 <path d="M20 23v3m8-3v3" stroke="#FFF" stroke-width="2.8" stroke-linecap="round"/><path d="M22 29c1.3 1 2.7 1 4 0" stroke="#E4DFFF" stroke-width="1.4" stroke-linecap="round"/>
 <path d="M38 5.8v6.4m-3.2-3.2h6.4" stroke="#8673F2" stroke-width="1.5" stroke-linecap="round"/>
 </svg>`;
const errorMessage=(e:unknown)=>(e instanceof Error?e.message:'操作失败，请重试。').replace(/^Error invoking remote method 'studio-ai:[a-z-]+': (?:Error: )?/,'').slice(0,600);
const location=(p:StudioAiProfile)=>{try{return new URL(p.baseUrl).host;}catch{return p.baseUrl;}};
const route=(p:StudioAiProfile)=>{
 if(p.mode==='cloud')return '云端';
 try{const host=new URL(p.baseUrl).hostname;return host==='localhost'||host==='[::1]'||/^127\./.test(host)?'本机':'局域网';}catch{return '局域网';}
};
const profileLabel=(p:StudioAiProfile)=>route(p)+' · '+p.name+' / '+p.model;
const chatProfileIdentity=(p:StudioAiProfile)=>JSON.stringify([studioAiProfileIdentity(p),p.name,p.keyByteLength,p.hasKey]);
export const studioAiProfileIdentity=(p:StudioAiProfile)=>JSON.stringify([p.id,p.mode,p.baseUrl,p.model]);
const modelPreference='qingyue-studio-ai-profile';
export function createStudioAiModels(api:StudioAiModelsApi){
 let profiles:StudioAiProfile[]=[],preferred:string|null=null,loaded=false,busy=false,error='',pending:Promise<void>|undefined;
 const listeners=new Set<()=>void>();
 try{preferred=localStorage.getItem(modelPreference);}catch{}
 const notify=()=>listeners.forEach(listener=>listener());
 const choose=(id:string)=>{preferred=id;try{localStorage.setItem(modelPreference,id);}catch{}notify();};
 function load(){
  if(loaded)return Promise.resolve();
  if(pending)return pending;
  error='';
  pending=Promise.resolve().then(api.listProfiles).then(list=>{
   profiles=list;loaded=true;
   if(preferred===null)choose(list.length===1?list[0].id:'');
  }).catch(e=>{error=errorMessage(e);}).finally(()=>{pending=undefined;notify();});
  notify();
  return pending;
 }
 return {
  load,choose,
  get profiles(){return profiles;},get loaded(){return loaded;},get busy(){return busy;},get error(){return error;},
  selected:()=>profiles.find(p=>p.id===preferred),
  subscribe(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn);};},
  acquire(){if(busy)return false;busy=true;notify();return true;},
  release(){busy=false;notify();},
  async save(input:StudioAiProfileInput){
   const item=await api.saveProfile(input);
   profiles=profiles.some(p=>p.id===item.id)?profiles.map(p=>p.id===item.id?item:p):[...profiles,item];
   clearChatHistory(item.id);choose(item.id);return item;
  },
  async remove(id:string){
   await api.deleteProfile(id);profiles=profiles.filter(p=>p.id!==id);clearChatHistory(id);
   if(preferred===id)choose('');else notify();
  },
  test:api.testProfile,discover:api.discoverModels,
 };
}
function clearChatHistory(id:string){
 for(const turns of histories.values())for(const turn of turns){
  if(turn.chatProfileId===id)turn.chatIdentity=undefined;
 }
}
export function mountStudioAiSettings(host:HTMLElement,models:ReturnType<typeof createStudioAiModels>){
 host.innerHTML=`<div class="studio-ai-profile-strip"><div class="studio-ai-group-copy"><h4>当前连接</h4><p>本轮创作使用的模型。</p></div><div class="studio-ai-model-active"><select aria-label="当前模型" data-ai-profile></select><p class="studio-ai-destination" data-ai-destination></p></div></div>
 <p class="studio-ai-destination" data-ai-busy hidden>AI 正在处理正文，完成或停止后即可修改连接。</p>
 <div class="studio-ai-load-error" role="alert" hidden><span></span><button type="button" class="button ghost" data-ai-retry>重新读取</button></div>
  <form class="studio-ai-config" data-ai-profile-form>
   <div class="studio-ai-settings-grid" role="group" aria-labelledby="studio-ai-service-label"><div class="studio-ai-group-copy"><h4 id="studio-ai-service-label">服务与网络</h4><p>服务地址和访问方式。</p></div><div class="studio-ai-fields">
   <label>预设<select data-ai-preset aria-label="连接预设"></select></label>
   <label>显示名称<input data-ai-name required maxlength="80" autocomplete="off"></label>
   <label>连接类型<select data-ai-mode><option value="local">本机 / 局域网</option><option value="cloud">云端兼容</option></select></label>
   <label>服务地址<input data-ai-url type="url" required maxlength="512" autocomplete="off" placeholder="例如 http://127.0.0.1:11434/v1"></label>
   <small class="studio-ai-network-note" data-ai-network>网络 · 跟随系统</small>
   </div></div>
   <div class="studio-ai-settings-grid" role="group" aria-labelledby="studio-ai-model-label"><div class="studio-ai-group-copy"><h4 id="studio-ai-model-label">模型与凭据</h4><p>云端发送正文前会提示授权。</p></div><div class="studio-ai-fields">
   <label class="studio-ai-secret">API Key<span class="studio-ai-secret-field"><input data-ai-key type="password" maxlength="4096" autocomplete="new-password" placeholder="本地可留空；不回显已保存的 Key"><span class="studio-ai-key-mask" data-ai-key-mask aria-hidden="true" hidden></span></span></label>
   <div class="studio-ai-model-picker">
    <label>模型 ID<input data-ai-model required maxlength="160" autocomplete="off" placeholder="从服务列表选择，或输入完整 ID"></label>
    <button type="button" class="button ghost" data-ai-discover>获取模型</button>
   </div>
   <div class="studio-ai-candidates" data-ai-candidates hidden>
    <label data-ai-search-label hidden>筛选模型<input data-ai-search type="search" autocomplete="off" placeholder="按模型名称筛选"></label>
    <label>服务返回的模型<select data-ai-choice aria-label="服务返回的模型"></select></label>
   </div>
   <small class="studio-ai-list-note">获取模型只查询列表，不发送正文。</small>
   <button type="button" data-ai-suggest class="studio-ai-link" hidden>填入千问完整 ID：Qwen/Qwen3.8-27B</button>
   <span class="studio-ai-saved-mask" data-ai-saved-mask aria-hidden="true" hidden></span>
   <small data-ai-key-note aria-live="polite">新连接先保存，再测试。测试只发送无隐私的短示例。</small>
   </div></div>
   <div class="studio-ai-settings-footer">
   <div class="studio-ai-actions"><button type="submit" class="button primary">保存连接</button><button type="button" class="button ghost" data-ai-new-profile>新建连接</button><button type="button" class="button ghost" data-ai-test>测试连接</button><button type="button" class="button ghost" data-ai-delete>移除</button></div>
   <div data-ai-config-status role="status"></div></div>
  </form>
 `;
 const q=<T extends HTMLElement>(key:string)=>host.querySelector<T>('[data-ai-'+key+']')!;
 const config=q<HTMLFormElement>('profile-form'),profile=q<HTMLSelectElement>('profile'),preset=q<HTMLSelectElement>('preset'),mode=q<HTMLSelectElement>('mode'),url=q<HTMLInputElement>('url'),name=q<HTMLInputElement>('name'),model=q<HTMLInputElement>('model'),key=q<HTMLInputElement>('key'),note=q<HTMLElement>('key-note'),status=q<HTMLElement>('config-status');
 const test=q<HTMLButtonElement>('test'),remove=q<HTMLButtonElement>('delete'),retry=q<HTMLButtonElement>('retry'),loadError=retry.parentElement!;
 const keyMask=q<HTMLElement>('key-mask'),savedMask=q<HTMLElement>('saved-mask');
 let savedKeyNote='',savedKeyLength=0;
 const bytes=(s:string)=>new TextEncoder().encode(s).length;
 function paintKey(){
  const length=bytes(key.value);
  keyMask.hidden=length===0;keyMask.textContent='*'.repeat(length);
  keyMask.scrollLeft=keyMask.scrollWidth;
  savedMask.hidden=length>0||savedKeyLength===0;savedMask.textContent=length?'':'*'.repeat(savedKeyLength);
  note.textContent=length?'已输入 '+length+' 字节。'+(length!==key.value.length?' 服务密钥通常只包含 ASCII 字符。':''):savedKeyNote;
 }
 const discover=q<HTMLButtonElement>('discover'),suggest=q<HTMLButtonElement>('suggest'),search=q<HTMLInputElement>('search'),choice=q<HTMLSelectElement>('choice'),candidates=q<HTMLElement>('candidates');
 let editingId:string|undefined, ownBusy=false, generation=0, listed:string[]=[];
 const qwenModel='Qwen/Qwen3.8-27B';
 const isModelscope=()=>mode.value==='cloud'&&url.value.trim().replace(/\/+$/,'')==='https://api-inference.modelscope.cn/v1';
 function updateSuggestion(){
  suggest.hidden=!isModelscope()||!['','qwen3.8-27b'].includes(model.value.trim().toLowerCase());
 }
 function clearCandidates(){
  generation++;listed=[];search.value='';candidates.hidden=true;choice.replaceChildren();updateSuggestion();
 }
 function renderCandidates(){
  const needle=search.value.toLowerCase().trim(),hits=listed.filter(id=>id.toLowerCase().includes(needle));
  choice.replaceChildren(new Option(hits.length?'请选择模型':'没有匹配的模型',''),...hits.map(id=>new Option(id,id)));
  choice.value=hits.includes(model.value)?model.value:'';
 }
 suggest.onclick=()=>{model.value=qwenModel;updateSuggestion();model.focus();};
 search.oninput=renderCandidates;
 choice.onchange=()=>{if(choice.value){model.value=choice.value;updateSuggestion();}};
 model.oninput=()=>{updateSuggestion();if(!candidates.hidden)renderCandidates();};
 for(const field of [mode,url,key])field.addEventListener('input',()=>{paintKey();clearCandidates();enable();});
 const tell=(message:string,isError=false)=>{status.textContent=message;status.classList.toggle('error',isError);};
 const enable=()=>{
  profile.disabled=!models.loaded||models.busy;
  config.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('input,button,select').forEach(field=>{field.disabled=!models.loaded||models.busy;});
  test.disabled||=!editingId;remove.disabled||=!editingId;
  discover.disabled||=!url.value.trim();
  retry.disabled=models.busy;
 };
 function edit(item?:StudioAiProfile){
  editingId=item?.id;preset.value=item?'':'ollama';
  mode.value=item?.mode??'local';url.value=item?.baseUrl??presets[0][3];name.value=item?.name??presets[0][1];model.value=item?.model??'';key.value='';clearCandidates();
  const length=item?.keyByteLength;
  const count=typeof length==='number'&&Number.isInteger(length)&&length>0&&length<=4096?length:0;
  savedKeyLength=count;
  savedKeyNote=item?.hasKey?'Key 已保存'+(count?' · '+count+' 字节':'')+'（'+(item.keyStorage==='secure'?'系统安全存储':'仅本次会话')+'）。留空保留；更改服务地址时请重新填写。':'本地服务通常可留空。测试只发送短示例，不发送正文。';paintKey();enable();
 }
 function refresh(){
  const selected=models.selected();
  profile.replaceChildren(new Option(models.loaded?'请选择模型':'正在读取…',''),...models.profiles.map(p=>new Option(profileLabel(p),p.id)));
  profile.value=selected?.id??'';
  q('destination').textContent=selected?'连接到 '+location(selected):'先添加连接，再选择用于聊天的模型。';
  q('busy').hidden=!models.busy||ownBusy;
  loadError.hidden=!models.error;loadError.querySelector('span')!.textContent=models.error;enable();
 }
 preset.append(new Option('已有连接',''),...presets.map(p=>new Option(p[1],p[0])));
 preset.onchange=()=>{
  const p=presets.find(p=>p[0]===preset.value);
  if(!p){edit(models.selected());return;}
  editingId=undefined;name.value=p[1];mode.value=p[2];url.value=p[3];model.value='';key.value='';clearCandidates();savedKeyLength=0;savedKeyNote='获取列表或手动填写完整模型 ID，再保存。';paintKey();tell('');enable();
 };
 retry.onclick=()=>void models.load().then(()=>edit(models.selected()));
 profile.onchange=()=>{models.choose(profile.value);edit(models.selected());tell('');};
 q<HTMLButtonElement>('new-profile').onclick=()=>{edit();tell('');name.focus();};
 async function action(work:()=>Promise<void>, reportError=true){
  if(ownBusy||!models.loaded||models.busy)return;
  ownBusy=true;
  if(!models.acquire()){ownBusy=false;return;}
  try{await work();}catch(e){if(reportError)tell(errorMessage(e),true);}
  finally{ownBusy=false;models.release();}
 }
 discover.onclick=()=>{
  const baseUrl=url.value.trim();
  if(!baseUrl||!url.reportValidity())return;
  const apiKey=key.value.trim(),input={id:editingId,mode:mode.value as StudioAiProfile['mode'],baseUrl,...(apiKey?{apiKey}:{})};
  clearCandidates();const stamp=generation;
  void action(async()=>{
   tell('正在获取模型列表，不发送正文…');
   try{
    const ids=await models.discover(input);
    if(stamp!==generation)return;
    if(!ids.length){tell('服务未返回可选模型，可手动填写完整模型 ID。');return;}
    listed=ids;candidates.hidden=false;q('search-label').hidden=ids.length<12;renderCandidates();
    tell('已获取 '+ids.length+' 个模型，请选择后保存。');
   }catch(e){if(stamp===generation)tell(errorMessage(e),true);}
  },false);
 };
 config.onsubmit=e=>{
  e.preventDefault();
  const value=key.value.trim(),input={id:editingId,name:name.value.trim(),mode:mode.value as StudioAiProfile['mode'],baseUrl:url.value.trim(),model:isModelscope()&&model.value.trim().toLowerCase()==='qwen3.8-27b'?qwenModel:model.value.trim(),...(value?{apiKey:value}:{})};
  const stamp=generation;
  void action(async()=>{
   tell('正在保存连接…');
   try{
    const item=await models.save(input);
    if(stamp!==generation){edit(models.selected());return;}
    edit(item);tell('已保存并设为聊天模型。');
   }catch(e){
    // Do not force a user to retype a masked draft after a transient failure.
    // Closing the settings clears the input and invalidates its notification.
    if(stamp!==generation){edit(models.selected());return;}
    const safe=e instanceof Error&&value&&e.message.includes(value)?new Error(e.message.split(value).join('[密钥已隐藏]')):e;
    tell(errorMessage(safe),true);
   }
  },false);
 };
 test.onclick=()=>{const id=editingId;if(id)void action(async()=>{tell('正在测试，不发送正文…');await models.test(id);tell('连接测试通过。');});};
 remove.onclick=()=>{const id=editingId;if(id&&window.confirm('移除这条模型连接？不会改动文档。'))void action(async()=>{await models.remove(id);edit(models.selected());tell('已移除连接。');});};
 models.subscribe(refresh);refresh();
 const reset=()=>{if(!ownBusy){edit(models.selected());tell('');}else{key.value='';paintKey();clearCandidates();tell('');}};
 return {open:()=>{reset();void models.load().then(()=>{if(!ownBusy)edit(models.selected());});},reset};
}

export function mountStudioAiCard(host:HTMLElement,options:StudioAiCardOptions){
 host.classList.add('studio-ai-card');
 host.setAttribute('aria-label','AI 创作聊天');
 host.innerHTML=`<div class="studio-ai-chat-head">
  <span class="studio-ai-avatar" role="img" aria-label="AI 创作助手">${portrait}</span>
  <button type="button" class="studio-ai-gear" data-ai-settings aria-label="AI 创作设置" title="AI 创作设置" aria-haspopup="dialog" aria-controls="settings-modal"><span class="codicon codicon-gear" aria-hidden="true"></span></button>
 </div>
 <div class="studio-ai-history-heading" data-ai-history-heading hidden><span>本篇对话</span><button type="button" class="studio-ai-link" data-ai-expand>展开全部</button></div>
 <div class="studio-ai-log" data-ai-log aria-label="AI 创作对话" tabindex="0"></div>
 <div class="studio-ai-live" data-ai-live role="status" aria-live="polite"></div>
 <form class="studio-ai-compose" data-ai-form>
   <div class="studio-ai-local-asset" data-ai-local-asset hidden><span data-ai-local-asset-label></span><button type="button" data-ai-local-asset-clear aria-label="取消选中的本机图片" title="取消选中的本机图片">×</button></div>
   <details class="studio-ai-chart-columns" data-ai-chart-columns hidden><summary>用这张表画图 · 选择列</summary>
    <div class="studio-ai-chart-fields"><select data-ai-chart-category aria-label="分类或 X 列"></select><select data-ai-chart-value aria-label="数值或 Y 列"></select></div>
    <small data-ai-chart-fields-status>只把你选的两列交给模型。</small>
    <button type="button" class="studio-ai-link" data-ai-chart-close>退出选列</button>
   </details>
   <textarea data-ai-prompt aria-describedby="studio-ai-send-target" aria-label="聊天输入" maxlength="4000" rows="2"></textarea>
   <div class="studio-ai-compose-footer">
    <details class="studio-ai-capabilities" data-ai-capabilities><summary title="可调用能力" aria-label="可调用能力"><span class="codicon codicon-tools" aria-hidden="true"></span></summary><ul></ul></details>
    <select data-ai-intent aria-label="本轮对话方式" title="自动判断，也可指定编辑正文或仅聊天"><option value="auto">自动判断</option><option value="edit">编辑正文</option><option value="chat">仅聊天</option></select>
    <button type="button" class="studio-ai-send" data-ai-stop aria-label="停止" title="停止" hidden><span class="codicon codicon-debug-stop" aria-hidden="true"></span></button>
    <button type="submit" class="studio-ai-send primary" data-ai-send aria-label="发送" title="发送（Ctrl + Enter）"><span class="codicon codicon-arrow-up" aria-hidden="true"></span></button>
   </div>
   <div class="studio-ai-target" id="studio-ai-send-target" data-ai-target></div>
 </form>`;
 const q=<T extends HTMLElement>(key:string)=>host.querySelector<T>('[data-ai-'+key+']')!;
 const settings=q<HTMLButtonElement>('settings');
 const historyHeading=q<HTMLElement>('history-heading'),expand=q<HTMLButtonElement>('expand');
 const log=q<HTMLElement>('log'),live=q<HTMLElement>('live'),form=q<HTMLFormElement>('form'),prompt=q<HTMLTextAreaElement>('prompt'),send=q<HTMLButtonElement>('send'),stop=q<HTMLButtonElement>('stop');
 const caps=q<HTMLDetailsElement>('capabilities'),target=q<HTMLElement>('target'),models=options.models;
 const mode=q<HTMLSelectElement>('intent');
 const attachment=q<HTMLElement>('local-asset'),attachmentLabel=q<HTMLElement>('local-asset-label'),attachmentClear=q<HTMLButtonElement>('local-asset-clear');
 const chartForm=q<HTMLDetailsElement>('chart-columns'),category=q<HTMLSelectElement>('chart-category'),value=q<HTMLSelectElement>('chart-value'),chartStatus=q<HTMLElement>('chart-fields-status');
 let chartTable:StudioAiChartTable|undefined,tableKey='';
 const pickedColumns=():StudioAiChartSelection|undefined=>{
  if(!chartTable||chartForm.hidden||!chartForm.open||!category.value||!value.value)return undefined;
  const x=Number(category.value),y=Number(value.value);
  if(x===y||!chartTable.numeric[y]||!chartTable.columns[x])return undefined;
  return {key:chartTable.key,category:x,value:y};
 };
 function updateChartTable(){
  if(active)return;
  chartTable=historyId?options.chartTable?.():undefined;
  if(chartForm.hidden===!!chartTable)chartForm.hidden=!chartTable;
  if(tableKey!==(chartTable?.key??'')){
   tableKey=chartTable?.key??'';chartForm.open=false;
   const cols=chartTable?.columns??[];
   const items=(numerical:boolean)=>cols.map((name,i)=>new Option(cols.indexOf(name)===cols.lastIndexOf(name)?name:name+' · 第 '+(i+1)+' 列',String(i))).filter((_,i)=>!numerical||chartTable?.numeric[i]);
   category.replaceChildren(new Option('分类 / X',''),...items(false));
   value.replaceChildren(new Option('数值 / Y',''),...items(true));
  }
  const selected=pickedColumns();
  const note=selected?'发给模型：仅「'+chartTable!.columns[selected.category]+'」和「'+chartTable!.columns[selected.value]+'」':'选择不同的两列，不会发送其他列。';
  if(chartStatus.textContent!==note)chartStatus.textContent=note;
 }
 chartForm.ontoggle=updateScope;
 q<HTMLButtonElement>('chart-close').onclick=()=>{chartForm.open=false;updateScope();prompt.focus();};
 category.onchange=value.onchange=updateScope;

 attachmentClear.onclick=()=>{if(!active){options.localImage?.()?.clear();updateScope();}};
 let alive=true,historyId='',undoing=false,composing=false;
 let active:{controller:AbortController;turn:Turn;doc:string;local:boolean}|null=null;
 const localCommand=():StudioLocalExport|'check'|'clear'|undefined=>mode.value==='chat'?undefined:options.localClear&&isStudioLocalClear(prompt.value)?'clear':options.localCheck&&isStudioLocalCheck(prompt.value)?'check':options.localExport?parseStudioLocalExport(prompt.value):undefined;
 const turns=()=>histories.get(historyId)??[];
 const explain=(text:string)=>{const prior=turns().at(-1);return studioAiTurnRoute(text,{followEdit:!!prior?.result?.changed&&!prior.reverted,mode:mode.value as StudioAiIntentMode,bound:!!options.boundElement?.(),columns:!chartForm.hidden&&chartForm.open});};
 const editExport=(text:string)=>mode.value!=='chat'&&options.localExport?splitStudioEditExport(text):undefined;
 // One projection is used for the footer, submit button, receipt and actual
 // dispatch. A precise local edit must never switch to a model on a failure.
 function projectTurn(text:string){
  const format=localCommand(),chain0=editExport(text),parsed=explain(chain0?.edit??text);
  const plain=!format&&parsed.kind==='chat',chain=plain?undefined:chain0;
  const literal=!format&&!plain&&options.localEdit&&!studioAiHasScopedKeep(parsed.text)?studioLiteralRequest(parsed.text):undefined;
  const semantic=!format&&!literal&&parsed.kind==='semantic';
  const range=!plain&&(literal?(literal.kind==='text'&&literal.line!==undefined?{start:literal.line,end:literal.line}:undefined):studioAiLineRange(parsed.text));
  const code=!plain&&!literal&&!range&&studioAiCodeRequest(parsed.text);
  const flow=!plain&&(literal?literal.kind==='flow':!range&&!code&&studioAiFlowchartRequest(parsed.text));
  const meeting=!format&&!plain&&!literal&&!range&&!flow&&!code&&isStudioAiDemoMeeting(parsed.text);
  const columnBound=!format&&!plain&&!literal&&(semantic||!range&&!code&&!meeting)&&!chartForm.hidden&&chartForm.open;
  const chartColumns=columnBound?pickedColumns():undefined;
  const columnIssue=columnBound&&(semantic||flow||!studioAiChartColumnTask(parsed.text)?'本轮限于选列画图；要改其他内容，请先退出选列':!chartColumns?'请选择分类列和数值列':'');
  const scope:StudioAiScope=semantic||range||flow||code||literal?'current':meeting||plain||format?'document':studioAiEditScope(parsed.text,options.boundElement?.(),!!chartColumns);
  const label=format==='clear'?'当前文档 · 需确认清空':format==='check'?'当前文档 · 只读检查':format?'当前文档 · '+studioLocalExportLabels[format]:plain?'聊天 · 无正文':literal?.kind==='clarify'?'本轮需明确目标':semantic?STUDIO_AI_SEMANTIC_SCOPE_LABEL:range?studioAiLineScopeLabel(range):flow?STUDIO_AI_FLOWCHART_SCOPE_LABEL:code?'仅目标代码块':meeting?DEMO_MEETING_LABEL:chartColumns&&chartTable?chartScopeLabel(chartTable,chartColumns):scope==='document'?DOCUMENT_SCOPE_LABEL:options.scopeLabel(parsed.text);
  return {format,parsed,plain,chain,literal,semantic,scope,label,chartColumns:semantic?undefined:chartColumns,columnIssue,local:!!(format||literal)};
 }
 const sendError=()=>!!active||undoing||models.busy||!historyId;
 const ready=()=>{
  const {parsed,local,format,columnIssue}=projectTurn(prompt.value);
  send.disabled=sendError()||!parsed.text&&!format||!local&&!models.selected()||!!columnIssue;
  send.setAttribute('aria-label',format?'发送':parsed.kind==='edit'?'发送并编辑':'发送');
  send.title=(parsed.kind==='edit'&&!format?'发送并编辑':'发送')+'（Enter 发送；Shift + Enter 换行）';
  mode.disabled=category.disabled=value.disabled=!!active;
  send.hidden=!!active;stop.hidden=!active||active.local;
 };
 function rememberDraft(){
  if(!historyId||!histories.has(historyId))return;
  if(prompt.value.trim())draftsByDocument.set(historyId,{text:prompt.value,mode:mode.value as StudioAiIntentMode});
  else draftsByDocument.delete(historyId);
 }
 function switchDoc(){
  const id=options.documentKey()??'';
  if(id===historyId)return;
  rememberDraft();
  if(active)active.controller.abort();
  const draft=draftsByDocument.get(id);
  historyId=id;mode.value=draft?.mode??'auto';prompt.value=draft?.text??'';live.textContent='';
  if(id&&!histories.has(id)){
   histories.set(id,[]);
   if(histories.size>24){
    const oldest=histories.keys().next().value!;
    histories.delete(oldest);draftsByDocument.delete(oldest);
   }
  }
  render();
 }
 function updateScope(){
  const profile=models.selected();
  updateChartTable();
  const {format,parsed,chain,literal,semantic,local,columnIssue,label:scopeText}=projectTurn(prompt.value);
  const label=!historyId?'请先打开 Markdown 文档':format==='clear'?'本机清空正文 · 需确认，不发送给模型':format==='check'?'本机排版检查 · 不发送给模型':format?'本地导出 '+studioLocalExportLabels[format]+' · 不发送给模型':literal?'本机编辑 · '+scopeText+' · 不发送给模型':models.error?'读取模型失败，请在设置中重试':!models.loaded?'正在读取模型连接…':!profile?'请先在设置中选择模型':parsed.kind==='chat'?'聊天 · 不发送正文或素材':columnIssue?'编辑正文 · '+columnIssue:semantic?scopeText+'；需要编辑时仅使用定位到的内容':scopeText===DEMO_MEETING_LABEL?scopeText:'编辑正文 · '+scopeText;
  const dest=profile&&route(profile)!=='本机'?' → '+profile.name+'（'+location(profile)+'）':'';
  const display=label+(profile&&!local?dest:'')+(chain&&parsed.kind==='edit'?'；修改后本机导出 '+studioLocalExportLabels[chain.format]:'');
  if(target.textContent!==display)target.textContent=display;
  const hint=historyId?'发消息，或告诉 AI 怎么改…':'打开文档后开始对话';
  if(prompt.placeholder!==hint)prompt.placeholder=hint;
  const chosen=historyId?options.localImage?.():undefined;
  attachment.hidden=!chosen;
  if(chosen){const text='仅本机插入：'+chosen.label;attachmentLabel.textContent=text;attachmentLabel.title=text;}
  else attachmentLabel.textContent='';
  attachmentClear.disabled=!!active;
  ready();
 }
 settings.onclick=()=>options.openSettings(settings);
 function eventRow(event:LoggedEvent){
  const item=el('li','studio-ai-step');
  const head=el('div','studio-ai-step-heading');head.append(el('time','',new Date(event.time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',second:'2-digit'})),el('strong','',event.label));
  if(event.status){
   const badge=el('small','studio-ai-badge',labels[event.status]);badge.dataset.status=event.status;head.append(badge);
  }
  item.append(head);
  if(event.detail)item.append(el('p','studio-ai-event-detail',event.detail));
  if(event.input||event.output){
   const results=el('dl','studio-ai-event-data');
   if(event.input)results.append(el('dt','','输入'),el('dd','',event.input));
   if(event.output)results.append(el('dt','','输出'),el('dd','',event.output));
   item.append(results);
  }
  if(event.preview){
   const preview=el('dl','studio-ai-change-preview');
   for(const [key,title,text] of [['before',event.preview.after?'修改前':'已移除',event.preview.before],['after',event.preview.before?'修改后':'已新增',event.preview.after]] as const){
    if(text===undefined)continue;
    const side=el('div','studio-ai-change-pane');side.dataset.side=key;
    side.append(el('dt','',title),el('dd','',text));preview.append(side);
   }
   item.append(preview);
  }
  if(event.line!==undefined&&Number.isInteger(event.line)&&event.line>=1){const target=event.line;const button=btn('定位 · '+target+' 行',()=>options.locate(target));button.className='studio-ai-link';item.append(button);}
  return item;
 }
 function render(scroll=false){
  if(!alive)return;
  const scrollPosition=log.scrollTop,fromBottom=scroll||log.scrollHeight-log.clientHeight-scrollPosition<40;
  log.replaceChildren();
  const items=turns();
  historyHeading.hidden=!items.length;
  expand.hidden=!items.some(item=>!item.chatText);
  expand.textContent=items.length&&items.filter(item=>!item.chatText).every(item=>item.expanded===true)?'折叠过程':'展开全部';
  if(!items.length){
   const empty=el('div','studio-ai-empty');
   const icon=el('span','studio-ai-avatar');icon.innerHTML=portrait;icon.setAttribute('aria-hidden','true');
   empty.append(icon,el('strong','',historyId?'今天想创作什么？':'打开文档，开始创作'),el('p','',historyId?'选中一段，告诉 AI 怎么改。\n修改直接发生在正文里。':'打开 Markdown 或新建文档后，即可开始对话。'));
   log.append(empty);
  }
  for(let i=0;i<items.length;i++){
   const turn=items[i],section=el('article','studio-ai-turn');
   section.dataset.status=turn.status;
   section.append(el('div','studio-ai-request',turn.prompt));
   if(!turn.chatText)section.append(el('div','studio-ai-meta',turn.where));
   const response=el('div','studio-ai-response');
   const avatar=el('span','studio-ai-avatar');avatar.innerHTML=portrait;avatar.setAttribute('aria-hidden','true');
   const reply=el('div','studio-ai-reply');response.append(avatar,reply);section.append(response);
   if(turn.result)reply.append(el('p','studio-ai-result',turn.result.message));
   else if(turn.reveal!==undefined){const typed=el('p','studio-ai-result',turn.reveal);typed.dataset.aiRevealing='true';reply.append(typed);}
   else if(turn.status==='running')reply.append(el('p','studio-ai-result','正在处理…'));
   else if(turn.status==='error'){
    const failure=[...turn.events].reverse().find(step=>step.status==='error');
    reply.append(el('p','studio-ai-result studio-ai-result-error',failure?.detail||'本轮未能完成，展开记录可查看详情。'));
   }else if(turn.status==='cancelled'){
    reply.append(el('p','studio-ai-result studio-ai-result-stopped',turn.cancelNote??'已停止。未提交的改动没有写入正文。'));
   }
   if(turn.undoNotice)reply.append(el('p','studio-ai-result studio-ai-undo-notice',turn.undoNotice));
   const details=el('details','studio-ai-timeline');details.dataset.aiTurn=String(i);details.open=turn.expanded??turn.status==='running';
   const phase={running:'正在处理',complete:turn.reverted?'已撤销正文':turn.result?.outcomeLabel||(turn.result?.changed?'已更新正文':'未修改正文'),error:'未能完成',cancelled:'已停止'}[turn.status];
   const overview=el('summary','',''+phase+' · '+turn.events.length+' 步');
   overview.addEventListener('click',()=>{turn.expanded=!details.open;expand.textContent=items.every(item=>item.expanded===true)?'折叠过程':'展开全部';});
   details.append(overview);
   const events=el('ol','studio-ai-steps');
   for(const event of turn.events)events.append(eventRow(event));
   details.append(events);
   if(turn.status!=='running'){
    const copy=btn('复制本轮记录',()=>void copyReceipt(turn));
    copy.className='studio-ai-button studio-ai-copy-receipt';
    details.append(copy);
   }
   if(!turn.chatText)reply.append(details);
   if(turn.result){
    const toolbox=el('div','studio-ai-actions');
    if(turn.result.line!==undefined&&!turn.reverted){const line=turn.result.line;const locate=btn('定位正文',()=>options.locate(line));locate.className='studio-ai-button';toolbox.append(locate);}
    if(turn.result.undo&&!turn.reverted){
     const undo=btn(turn.result.outcomeLabel==='已编辑并导出'?'撤销正文': '撤销本次',()=>void undoTurn(turn));undo.className='studio-ai-button';undo.disabled=!!active||undoing;toolbox.append(undo);
    }
    if(toolbox.childElementCount)reply.append(toolbox);
   }
   log.append(section);
  }
  log.scrollTop=fromBottom?log.scrollHeight:scrollPosition;
  ready();
 }
 async function copyReceipt(turn:Turn){
  const doc=historyId;
  if(!alive||turn.status==='running'||!turns().includes(turn))return;
  try{
   await navigator.clipboard.writeText(turnReceipt(turn));
   if(alive&&historyId===doc)live.textContent='已复制本轮记录';
  }catch{
   if(alive&&historyId===doc)live.textContent='无法写入剪贴板。展开记录后可选择文字手动复制。';
  }
 }
 async function undoTurn(turn:Turn){
  if(!alive||active||undoing||turn.reverted||historyId!==options.documentKey()||!turn.result?.undo)return;
  const origin=historyId,action=turn.result.undo;
  undoing=true;turn.undoNotice=undefined;render();
  try{
   const result=await action();
   turn.undoNotice=result.message+(result.ok&&turn.result?.outcomeLabel==='已编辑并导出'?' 已导出的文件不受影响。':'');
   if(result.ok){
    turn.reverted=true;
    turn.events.push({label:'撤销本轮',detail:turn.undoNotice,status:'success',time:Date.now()});
   }
  }catch(error){turn.undoNotice=errorMessage(error);}
  finally{
   undoing=false;
   if(alive){if(historyId===origin)live.textContent=turn.undoNotice||'';render();updateScope();}
  }
 }
 expand.onclick=()=>{
  const items=turns(),expandAll=!items.every(turn=>turn.expanded===true);
  for(const turn of items)turn.expanded=expandAll||turn.status==='running';
  render();
 };
 prompt.oninput=updateScope;
 mode.onchange=updateScope;
 if(!options.capabilities)caps.hidden=true;
 caps.ontoggle=()=>{
  if(!caps.open)return;
  const list=caps.querySelector('ul')!;
  const capabilities=options.capabilities?.()??[];
  list.replaceChildren(...capabilities.map(c=>el('li','',c.label+(c.detail?'：'+c.detail:'')+(c.available===false?'（未接入）':''))));
 };
 stop.onclick=()=>active?.controller.abort();
 prompt.addEventListener('compositionstart',()=>{composing=true;});
 prompt.addEventListener('compositionend',()=>{composing=false;updateScope();});
 prompt.addEventListener('blur',()=>{composing=false;});
 prompt.onkeydown=e=>{
  if(e.key!=='Enter'||e.shiftKey||e.altKey||e.isComposing||composing||e.keyCode===229)return;
  e.preventDefault();e.stopPropagation();
  if(!e.repeat&&!send.disabled)form.requestSubmit();
 };
 // The send/stop buttons hide during the opposite state. Move focus before a
 // keyboard target disappears, but never steal it from the document or settings.
 function resumeComposer(){
  if(!alive||!form.isConnected||form.closest('[hidden],[inert]')||!document.hasFocus())return;
  const focused=document.activeElement;
  if(!focused||focused===document.body||focused===send||focused===stop)prompt.focus({preventScroll:true});
 }
 function closeTask(task:NonNullable<typeof active>){
  if(active===task){active=null;models.release();}
  if(alive){render();updateScope();resumeComposer();}
 }
 form.onsubmit=event=>{event.preventDefault();void submit();};
 async function submit(){
  switchDoc();const text=prompt.value.trim(),p=models.selected(),doc=historyId;
  if(!alive||sendError()||!text)return;
  updateChartTable();
  const {format,parsed,plain,chain,literal,semantic,scope:selectedScope,label:scopeText,chartColumns,columnIssue,local}=projectTurn(text);
  if(!parsed.text&&!format||!p&&!local||columnIssue)return;
  const identity=plain||semantic?chatProfileIdentity(p!):undefined;
  const history:StudioAiChatMessage[]=plain||semantic?turns().filter(t=>t.chatIdentity===identity&&t.status==='complete'&&t.chatText&&t.result?.message).slice(-4).flatMap(t=>[
   {role:'user',content:t.chatText!.slice(0,2000)},{role:'assistant',content:t.result!.message.slice(0,2000)}
  ]):[];
  if(!models.acquire())return;
  const controller=new AbortController(),turn:Turn={prompt:text,where:local?'本机工具 · 不调用模型':profileLabel(p!),scope:scopeText,events:[],status:'running',...(plain?{chatIdentity:identity,chatProfileId:p!.id,chatText:parsed.text}:{})};
  turns().push(turn);
  if(turns().length>24)turns().shift();
  const task={controller,turn,doc,local,mode:mode.value as StudioAiIntentMode};
  draftsByDocument.delete(doc);active=task;prompt.value='';live.textContent=plain?'正在回复…':format==='clear'?'等待清空确认…':format==='check'?'正在检查当前文档…':format?'正在准备本地导出…':'正在处理创作要求…';resumeComposer();render(true);
  const stopNow=()=>{
   delete turn.reveal;
   const panelClosed=controller.signal.reason==='studio-ai-panel-closed';
   const preserveInput=panelClosed&&!task.local&&!turn.result?.changed&&!prompt.value.trim();
   if(preserveInput)draftsByDocument.set(doc,{text,mode:task.mode});
   if(panelClosed)turn.cancelNote=(plain?'已停止回复：AI 侧卡已关闭。':'已停止：AI 侧卡已关闭。未提交的改动没有写入正文。')+(preserveInput?'上次指令已放回输入框。':'');
   for(const step of turn.events)if(step.status==='working')step.status='cancelled';
   turn.status=turn.result?.changed?'complete':'cancelled';
   if(turn.result?.changed)turn.result={...turn.result,message:'正文已更新，剩余导出已停止。',outcomeLabel:'已编辑 · 导出停止'};
   turn.events.push({label:panelClosed?'关闭侧卡，停止任务':'停止任务',detail:turn.result?.changed?'正文改动保留；未完成的导出已停止。':format?'已停止本机任务。':'已请求取消，未提交的改动不会应用。',status:'cancelled',time:Date.now()});
   if(alive&&historyId===doc)live.textContent='已停止';
   closeTask(task);
  };
  controller.signal.addEventListener('abort',stopNow,{once:true});
  try{
   const emit=(event:StudioAiEvent)=>{
    if(!alive||active!==task||controller.signal.aborted||historyId!==doc)return;
    const openIndex=turn.events.findIndex(step=>step.status==='working'&&step.label===event.label&&step.line===event.line);
    if(openIndex>=0)turn.events[openIndex]={...turn.events[openIndex],...event};
    else turn.events.push({...event,time:Date.now()});
    live.textContent=event.label;render();
   };
   let result=format==='clear'?await options.localClear!(controller.signal,emit):format==='check'?await options.localCheck!(controller.signal,emit):format?await options.localExport!(format,controller.signal,emit):literal?await options.localEdit!(parsed.text,controller.signal,emit,scopeText):plain?await options.chat({prompt:parsed.text,history,profileId:p!.id,signal:controller.signal,emit}):await options.run({prompt:parsed.text,profileId:p!.id,scope:selectedScope,...(semantic?{semantic:true as const}:{chartColumns}),selectedScopeLabel:scopeText,profileIdentity:studioAiProfileIdentity(p!),signal:controller.signal,emit});
   if(controller.signal.aborted||active!==task)return;
   // Only a document-free semantic chat can join ordinary chat history. Edits,
   // read/clarification receipts and snippets never enter a subsequent chat.
   const semanticChat=semantic&&result.textOnlyChat===true&&!result.changed;
   if(semanticChat){
    if(history.length){
     result=await options.chat({prompt:parsed.text,history,profileId:p!.id,signal:controller.signal,emit});
     if(controller.signal.aborted||active!==task)return;
    }
    turn.chatIdentity=identity;turn.chatProfileId=p!.id;turn.chatText=parsed.text;turn.scope='聊天 · 无正文';
   }
   if(chain&&result.changed){
    const edited=result;
    turn.result=edited;task.local=true;render();
    try{
     const exported=await options.localExport!(chain.format,controller.signal,emit);
     if(controller.signal.aborted||active!==task)return;
     result={...edited,message:'正文已更新。'+exported.message,outcomeLabel:exported.outcomeLabel==='已导出'?'已编辑并导出':'已编辑 · 导出取消'};
    }catch(error){
     if(controller.signal.aborted||active!==task)return;
     const message=errorMessage(error);
     emit({label:'导出失败',detail:message,status:'error'});
     result={...edited,message:'正文已更新，导出未完成：'+message,outcomeLabel:'已编辑 · 导出失败'};
    }
   }else if(chain){
    emit({label:'跳过导出',detail:'正文没有成功更新，未打开保存窗口。',status:'skipped'});
   }
   if((plain||semanticChat)&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches&&result.message.length>8){
    const points=Array.from(result.message), start=performance.now(), duration=Math.min(2400,Math.max(420,points.length*13));
    turn.reveal='';render();
    while(alive&&active===task&&!controller.signal.aborted&&historyId===doc){
     await new Promise<void>(resolve=>window.setTimeout(resolve,25));
     if(!alive||active!==task||controller.signal.aborted||historyId!==doc)return;
     const count=Math.min(points.length,Math.max(1,Math.floor((performance.now()-start)/duration*points.length)));
     turn.reveal=points.slice(0,count).join('');
     const el=log.querySelector<HTMLElement>('[data-ai-revealing]');
     const stayingAtBottom=log.scrollHeight-log.clientHeight-log.scrollTop<44;
     if(el)el.textContent=turn.reveal;
     if(stayingAtBottom)log.scrollTop=log.scrollHeight;
     if(count===points.length)break;
    }
    delete turn.reveal;
   }
   for(const step of turn.events)if(step.status==='working')step.status='success';
   turn.status='complete';turn.result=result;live.textContent=plain||semanticChat?'已回复':result.outcomeLabel||(result.changed?'正文已更新':'任务完成，未修改正文');
  }catch(e){
   if(controller.signal.aborted||active!==task)return;
   for(const step of turn.events)if(step.status==='working')step.status='error';
   const message=errorMessage(e);
   turn.status='error';turn.events.push({label:'任务失败',detail:message,status:'error',time:Date.now()});live.textContent='未能完成：'+message;
   if(!prompt.value)prompt.value=text;
  }finally{
   controller.signal.removeEventListener('abort',stopNow);
   if(active===task)closeTask(task);
  }
 }
 const unsub=models.subscribe(updateScope);
 switchDoc();updateScope();render();void models.load();
 const refresh=()=>{switchDoc();updateScope();};
 const interval=window.setInterval(refresh,450);
 document.addEventListener('pointerup',refresh);
 document.addEventListener('keyup',refresh);
 return ()=>{rememberDraft();alive=false;unsub();if(active)active.controller.abort(active.doc===options.documentKey()?'studio-ai-panel-closed':undefined);window.clearInterval(interval);document.removeEventListener('pointerup',refresh);document.removeEventListener('keyup',refresh);};
}
