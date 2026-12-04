import {WORKSPACE_PORTRAITS as OPTIONS,workspacePortraitSvg} from './workspace-portraits';
import './workspace-avatar.css';

/** Local Studio profile: neither user photos nor selections leave the device. */
const STORAGE_KEY='qingyue-studio-avatar-v1';
const CUSTOM=/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/;
const defaultId=OPTIONS[0].id;
function valid(value:string){return value.length<=180_000&&(OPTIONS.some(item=>item.id===value)||CUSTOM.test(value));}
function current(){
 try {const value=localStorage.getItem(STORAGE_KEY)||defaultId;return valid(value)?value:defaultId;}
 catch{return defaultId;}
}
function paint(target:HTMLElement,value:string){
 const preset=OPTIONS.find(item=>item.id===value);
 if(!preset&&valid(value)){
  const image=document.createElement('img');image.src=value;image.alt='';target.replaceChildren(image);return;
 }
 target.innerHTML=workspacePortraitSvg(preset??OPTIONS[0]);
}
function rasterHeader(bytes:Uint8Array){
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if([137,80,78,71,13,10,26,10].every((x,i)=>bytes[i]===x))return 'image/png';
 const head=String.fromCharCode(...bytes);
 if(head.startsWith('RIFF')&&head.slice(8,12)==='WEBP')return 'image/webp';
 throw Error('请选择 PNG、JPEG 或 WebP 照片');
}
async function customAvatar(file:File) {
 if(file.size>4*1024*1024)throw Error('头像图片不能超过 4 MB');
 const mime=rasterHeader(new Uint8Array(await file.slice(0,12).arrayBuffer()));
 let bitmap:ImageBitmap;
 try{bitmap=await createImageBitmap(new Blob([file],{type:mime}));}
 catch{throw Error('无法打开这张图片，请检查文件是否完整');}
 try{
  if(bitmap.width*bitmap.height>16_000_000)throw Error('图片尺寸过大，请先缩小图片');
  const canvas=document.createElement('canvas');canvas.width=canvas.height=160;
  const context=canvas.getContext('2d');if(!context)throw Error('无法处理图片');
  const side=Math.min(bitmap.width,bitmap.height);
  context.drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,160,160);
  const uri=canvas.toDataURL('image/webp',.88);
  if(!valid(uri))throw Error('无法生成头像');return uri;
 }finally{bitmap.close();}
}
export function mountWorkspaceAvatar(button:HTMLButtonElement,open:()=>HTMLElement,active:()=>boolean){
 let value=current(),pending=0;paint(button,value);
 button.addEventListener('click',()=>{
  const host=open(),root=document.createElement('div');root.className='studio-avatar-chooser';
  root.innerHTML=`<div class="studio-avatar-hero"><div class="studio-avatar-preview" aria-hidden="true"></div><div><strong>当前头像</strong><p data-avatar-name></p><p class="studio-avatar-privacy">仅保存在这台设备，不会写入文档。</p></div></div>
   <div class="studio-avatar-section"><h3 id="studio-avatar-presets-label">内置头像</h3><div class="studio-avatar-presets" role="group" aria-labelledby="studio-avatar-presets-label"></div></div>
   <div class="studio-avatar-actions">
    <button type="button" class="button primary studio-avatar-upload"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4m-4 4 4-4 4 4M5 15v5h14v-5"/></svg>上传本地图片</button>
    <input hidden type="file" accept="image/png,image/jpeg,image/webp" aria-label="选择本地头像图片">
    <button type="button" class="button ghost studio-avatar-reset" data-studio-avatar-reset>恢复默认</button>
   </div><p class="studio-avatar-meta">PNG、JPEG 或 WebP · 最大 4 MB · 居中裁剪</p><p class="studio-avatar-status" role="status"></p>`;
  host.append(root);
  const preview=root.querySelector<HTMLElement>('.studio-avatar-preview')!,grid=root.querySelector<HTMLElement>('.studio-avatar-presets')!,status=root.querySelector<HTMLElement>('.studio-avatar-status')!,name=root.querySelector<HTMLElement>('[data-avatar-name]')!,reset=root.querySelector<HTMLButtonElement>('[data-studio-avatar-reset]')!;
  const sync=()=>{
   paint(preview,value);paint(button,value);
   name.textContent=OPTIONS.find(item=>item.id===value)?.title??'自定义头像';
   grid.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.studioAvatar===value)));
  };
  const commit=(next:string)=>{
   try {localStorage.setItem(STORAGE_KEY,next);value=next;sync();status.textContent='头像已在本机保存';}
   catch {status.textContent='无法保存头像，请检查本地存储空间';}
  };
  for(const item of OPTIONS){
   const choose=document.createElement('button');choose.type='button';choose.dataset.studioAvatar=item.id;
   const icon=document.createElement('span');paint(icon,item.id);
   const title=document.createElement('span');title.textContent=item.title;
   const check=document.createElement('span');check.className='studio-avatar-check';check.setAttribute('aria-hidden','true');
   check.innerHTML='<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m4 8 2.5 2.5L12 5"/></svg>';
   choose.append(icon,title,check);choose.onclick=()=>{pending++;commit(item.id);};grid.append(choose);
  }
  reset.onclick=()=>{pending++;commit(defaultId);};
  const file=root.querySelector<HTMLInputElement>('input')!;
  root.querySelector<HTMLButtonElement>('.studio-avatar-upload')!.onclick=()=>file.click();
  file.onchange=async()=>{
   const selected=file.files?.[0];file.value='';if(!selected)return;
   const id=++pending;status.textContent='正在处理本地图片…';
   const live=()=>id===pending&&root.isConnected&&active();
   try{const next=await customAvatar(selected);if(live())commit(next);}
   catch(error){if(live())status.textContent=(error as Error).message||'无法读取头像';}
  };
  sync();
 });
}
