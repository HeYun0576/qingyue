import { BUILTIN_ASSETS, ASSET_CATEGORIES, assetSvgDataUri } from './asset-library.mjs';
import { prepareImage } from '../assets/images';
import './studio.css';
type UserAsset={id:string;name:string;mimeType:string;size:number;createdAt:number};
type Choice={kind:'builtin';asset:typeof BUILTIN_ASSETS[number]}|{kind:'user';asset:UserAsset};
type Options={
 listUserAssets:()=>Promise<UserAsset[]>;
 readUserAsset:(id:string)=>Promise<{id:string;name:string;mimeType:string;bytes:Uint8Array}>;
 importAsset:()=>Promise<UserAsset|null>;
 deleteAsset:(id:string)=>Promise<boolean>;
 insertDocument:(choice:Choice)=>Promise<void>;
 hasDocument:()=>boolean;
 documentAssetsCount:()=>number;
 openDocumentAssets:()=>void;
};
export function mountStudioAssetLibrary(host:HTMLElement,options:Options):()=>void{
 host.innerHTML='<div class="studio-asset-library"><header class="studio-asset-library-header"><div><h2>素材库</h2><p>集中管理常用图片、插画和图解。内置素材与我的素材可以跨文档复用；插入时会复制到当前文档，文档本身不依赖素材库路径。</p></div><button type="button" class="button primary" id="studio-asset-import">导入图片</button></header><div class="studio-asset-library-toolbar"><div class="studio-asset-tabs" role="tablist"><button type="button" data-asset-tab="builtin" aria-pressed="true">内置素材</button><button type="button" data-asset-tab="mine" aria-pressed="false">我的素材</button><button type="button" data-asset-tab="document" aria-pressed="false">当前文档图片</button></div><div class="studio-asset-filters"><input id="studio-asset-search" type="search" placeholder="搜索素材名称、用途或标签" aria-label="搜索素材"><select id="studio-asset-category" aria-label="素材分类"></select></div></div><div class="studio-asset-library-body"><main class="studio-asset-grid-wrap"><div class="studio-asset-grid" id="studio-asset-grid"></div><div class="studio-asset-status" id="studio-asset-status" role="status"></div></main><aside class="studio-asset-detail" id="studio-asset-detail"><div class="studio-asset-detail-empty"><span class="studio-asset-detail-icon">✦</span><strong>选择一项素材</strong><p>查看预览和用途，然后插入到当前 Markdown 文档。</p></div></aside></div><footer class="studio-asset-library-footer"><strong>资源关系：</strong>内置素材 / 我的素材是可复用原件；当前文档图片是已嵌入 .md 的副本；白板素材是白板中的可编辑矢量模块。</footer></div>';
 const $=<T extends HTMLElement=HTMLElement>(id:string)=>host.querySelector<T>('#studio-asset-'+id)!;
 const formatSize=(n:number)=>n<1024?n+' B':n<1024*1024?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB';
 let tab:'builtin'|'mine'|'document'='builtin',category='全部',users:UserAsset[]=[],selected:Choice|null=null,disposed=false,request=0,userRequest=0,thumbObserver:IntersectionObserver|null=null;
 const cache=new Map<string,string>();
 const status=(message:string,error=false)=>{if(disposed)return;$('status').textContent=message;$('status').classList.toggle('error',error);};
 function setTab(next:'builtin'|'mine'|'document'){
  if(disposed)return;request+=1;
  tab=next;selected=null;host.querySelectorAll<HTMLButtonElement>('[data-asset-tab]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.assetTab===next)));
  $<HTMLInputElement>('search').value='';$('category').hidden=next!=='builtin';$<HTMLInputElement>('search').placeholder=next==='document'?'当前文档资源管理':'搜索素材名称、用途或标签';
  $('detail').innerHTML='<div class="studio-asset-detail-empty"><span class="studio-asset-detail-icon">✦</span><strong>选择一项素材</strong><p>查看预览和用途，然后插入到当前 Markdown 文档。</p></div>';renderGrid();
 }
 async function loadThumbnail(asset:UserAsset,image:HTMLImageElement){try{let uri=cache.get(asset.id);if(!uri){const file=await options.readUserAsset(asset.id);if(disposed)return;uri=(await prepareImage(file.bytes,file.name,'balanced')).uri;if(disposed||!users.some(item=>item.id===asset.id))return;cache.set(asset.id,uri);}if(!disposed&&image.isConnected)image.src=uri;}catch(error){if(!disposed&&image.isConnected)image.alt='预览不可用';}}
 function renderGrid(){
  if(disposed)return;
  thumbObserver?.disconnect();thumbObserver=null;
  const root=$('grid');root.replaceChildren();
  if(tab==='document'){
   const count=options.documentAssetsCount(),panel=document.createElement('div');panel.className='studio-asset-document-panel';
   const number=document.createElement('strong');number.className='studio-asset-document-count';number.textContent=String(count);
   const title=document.createElement('h3');title.textContent='当前文档已嵌入的图片';
   const description=document.createElement('p');description.textContent=options.hasDocument()?'这些图片已经随当前 Markdown 文档保存。移动或分享文档时不依赖素材库原件。':'请先打开一份 Markdown 文档，再管理它内部的图片资源。';
   const manage=document.createElement('button');manage.type='button';manage.className='button primary';manage.textContent='管理当前文档图片';manage.disabled=!options.hasDocument();manage.addEventListener('click',options.openDocumentAssets);
   panel.append(number,title,description,manage);root.append(panel);status(count+' 个已嵌入资源；文档资源与全局素材库独立。');return;
  }
  const query=$<HTMLInputElement>('search').value.trim().toLowerCase();
  if(tab==='builtin'){
   const items=BUILTIN_ASSETS.filter(asset=>(category==='全部'||asset.category===category)&&(!query||(asset.name+' '+asset.description+' '+asset.tags.join(' ')).toLowerCase().includes(query)));
   items.forEach(asset=>{
    const card=document.createElement('button');card.type='button';card.className='studio-asset-card'+(selected?.kind==='builtin'&&selected.asset.id===asset.id?' selected':'');
    const image=document.createElement('img');image.src=assetSvgDataUri(asset);image.alt='';image.loading='lazy';
    const text=document.createElement('span');text.className='studio-asset-card-text';
    const name=document.createElement('strong');name.textContent=asset.name;
    const meta=document.createElement('small');meta.textContent=asset.category+' · '+asset.description;
    text.append(name,meta);card.append(image,text);card.addEventListener('click',()=>selectAsset({kind:'builtin',asset}));root.append(card);
   });
   status('内置素材 '+items.length+' 项 · SVG 矢量图，可放大且可复用。');
  }else{
   const items=users.filter(asset=>(asset.name+' '+asset.mimeType).toLowerCase().includes(query));
   items.forEach(asset=>{
    const card=document.createElement('button');card.type='button';card.className='studio-asset-card'+(selected?.kind==='user'&&selected.asset.id===asset.id?' selected':'');
    const thumb=document.createElement('img');thumb.className='studio-asset-user-thumb';thumb.alt=asset.name;thumb.loading='lazy';
    const cached=cache.get(asset.id);if(cached)thumb.src=cached;
    const text=document.createElement('span');text.className='studio-asset-card-text';
    const name=document.createElement('strong');name.textContent=asset.name;
    const meta=document.createElement('small');meta.textContent=formatSize(asset.size)+' · '+asset.mimeType.replace('image/','').toUpperCase();
    text.append(name,meta);card.append(thumb,text);card.addEventListener('click',()=>selectAsset({kind:'user',asset}));root.append(card);
    if(!cached){if(typeof IntersectionObserver!=='undefined'){if(!thumbObserver)thumbObserver=new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.isIntersecting)continue;const image=entry.target as HTMLImageElement;thumbObserver?.unobserve(image);const item=users.find(value=>value.id===image.dataset.assetId);if(item)void loadThumbnail(item,image);}},{root,rootMargin:'140px'});thumb.dataset.assetId=asset.id;thumbObserver.observe(thumb);}else void loadThumbnail(asset,thumb);}
   });
   status('我的素材 '+items.length+' 项 · 保存在本机应用数据目录，可跨文档复用。');
   if(!items.length){const empty=document.createElement('div');empty.className='studio-asset-empty';empty.textContent='还没有导入图片。点击右上角“导入图片”，将常用图片集中保存到素材库。';root.append(empty);}
  }
  if(!root.children.length&&tab==='builtin'){const empty=document.createElement('div');empty.className='studio-asset-empty';empty.textContent='没有找到匹配素材，试试其他关键词或分类。';root.append(empty);}
 }
 async function selectAsset(choice:Choice){
  if(disposed)return;
  selected=choice;renderGrid();const version=++request,detail=$('detail');detail.replaceChildren();
  const isCurrent=()=>!disposed&&version===request;
  const image=document.createElement('img');image.className='studio-asset-detail-image';image.alt=choice.asset.name;
  const title=document.createElement('h3');title.textContent=choice.asset.name;
  const description=document.createElement('p');description.className='studio-asset-detail-description';description.textContent=choice.kind==='builtin'?choice.asset.description:'用户导入的图片素材';
  const meta=document.createElement('p');meta.className='studio-asset-detail-meta';
  const insert=document.createElement('button');insert.type='button';insert.className='button primary';insert.textContent='插入到当前文档';insert.disabled=!options.hasDocument();insert.title=options.hasDocument()?'插入时会复制到当前文档':'请先打开一份 Markdown 文档';
  insert.addEventListener('click',async()=>{if(!isCurrent())return;try{insert.disabled=true;await options.insertDocument(choice);if(isCurrent())status('已插入当前文档；素材库原件仍可继续复用。');}catch(error){if(isCurrent())status(String(error),true);}finally{if(isCurrent())insert.disabled=!options.hasDocument();}});
  detail.append(image,title,description,meta,insert);
  if(choice.kind==='builtin'){image.src=assetSvgDataUri(choice.asset);meta.textContent=choice.asset.category+' · SVG 矢量素材';}
  else{
   meta.textContent=formatSize(choice.asset.size)+' · '+choice.asset.mimeType;
   const remove=document.createElement('button');remove.type='button';remove.className='button ghost danger';remove.textContent='从我的素材中删除';
   remove.addEventListener('click',async()=>{
    if(!isCurrent()||!window.confirm('删除这张素材原件？已经插入文档的副本不会受影响。'))return;
    try{
     remove.disabled=true;await options.deleteAsset(choice.asset.id);if(disposed)return;
     userRequest+=1;users=users.filter(item=>item.id!==choice.asset.id);cache.delete(choice.asset.id);
     if(selected?.kind==='user'&&selected.asset.id===choice.asset.id){selected=null;request+=1;detail.innerHTML='<div class="studio-asset-detail-empty"><strong>素材已删除</strong><p>已嵌入文档的图片副本不会受到影响。</p></div>';}
     renderGrid();
    }catch(error){if(isCurrent())status(String(error),true);}finally{if(isCurrent())remove.disabled=false;}
   });
   detail.append(remove);
   try{let uri=cache.get(choice.asset.id);if(!uri){const file=await options.readUserAsset(choice.asset.id);if(!isCurrent())return;uri=(await prepareImage(file.bytes,file.name,'balanced')).uri;if(!isCurrent())return;cache.set(choice.asset.id,uri);}if(isCurrent())image.src=uri;}
   catch(error){if(isCurrent())status('图片预览失败：'+String(error),true);}
  }
 }
 async function loadUsers(){const version=++userRequest;try{const items=await options.listUserAssets();if(disposed||version!==userRequest)return false;users=items;renderGrid();return true;}catch(error){if(!disposed&&version===userRequest)status('读取我的素材失败：'+String(error),true);return false;}}
 const importButton=$<HTMLButtonElement>('import');
 importButton.addEventListener('click',async()=>{if(disposed||importButton.disabled)return;importButton.disabled=true;try{const item=await options.importAsset();if(disposed||!item)return;if(!await loadUsers()||disposed)return;setTab('mine');const found=users.find(asset=>asset.id===item.id);if(found)void selectAsset({kind:'user',asset:found});status('已导入 '+item.name+'；可在不同文档中重复使用。');}catch(error){status(String(error),true);}finally{if(!disposed)importButton.disabled=false;}});
 $('search').addEventListener('input',renderGrid);$('category').replaceChildren(...ASSET_CATEGORIES.map(value=>{const option=document.createElement('option');option.value=value;option.textContent=value;return option;}));
 $('category').addEventListener('change',()=>{category=$<HTMLSelectElement>('category').value;renderGrid();});
 host.querySelectorAll<HTMLButtonElement>('[data-asset-tab]').forEach(button=>button.addEventListener('click',()=>setTab(button.dataset.assetTab as 'builtin'|'mine'|'document')));
 renderGrid();void loadUsers();
 return ()=>{disposed=true;request+=1;userRequest+=1;thumbObserver?.disconnect();thumbObserver=null;cache.clear();};
}
