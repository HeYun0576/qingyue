import { DOCUMENT_TEMPLATES, BLOCK_TEMPLATES, TEMPLATE_CATEGORIES, scanDocument, composeTemplateBlocks, type DocumentTemplate, type BlockTemplate, type ParseDocument } from './document-layout.mjs';
import { renderRichBlocks, disposeRichBlocks } from '../renderer/rich-renderer';
import {refreshWorkspaceSnippet} from './workspace-blocks.mjs';
import {splitEmbeddedAssets,serializeEmbeddedAssets} from '../../electron/embedded-assets.mjs';
import './studio.css';

type TemplateRecord=DocumentTemplate;
type BuilderBlock=BlockTemplate;
type Options={
 theme:()=>string;
 render:(source:string)=>DocumentFragment;
 parse:ParseDocument;
 createDocument:(template:TemplateRecord)=>void;
 currentDocument:()=>{name:string;body:string}|null;
 openDocumentArranger:()=>void;
 registerExit?:(guard:()=>('clean'|'dirty'|'busy'))=>void;
};
const STORE_KEY='qingyue-studio-custom-templates-v1';
const MAX_CUSTOM=40,MAX_BODY=1024*1024;
const uid=()=>globalThis.crypto?.randomUUID?.()||'template-'+Math.random().toString(36).slice(2,12);
const fullBody=composeTemplateBlocks;
function readCustom():TemplateRecord[]{
 try{const raw=localStorage.getItem(STORE_KEY);if(!raw||raw.length>5*1024*1024)return [];const parsed=JSON.parse(raw);if(!Array.isArray(parsed))return [];
 return parsed.filter(item=>item&&typeof item.id==='string'&&item.id.startsWith('custom-')&&typeof item.name==='string'&&typeof item.category==='string'&&typeof item.description==='string'&&typeof item.body==='string'&&new TextEncoder().encode(item.body).length<=MAX_BODY).slice(0,MAX_CUSTOM).map(item=>({...item,structure:Array.isArray(item.structure)?item.structure.filter((value:unknown)=>typeof value==='string'):[],tags:Array.isArray(item.tags)?item.tags.filter((value:unknown)=>typeof value==='string'):[]}));
 }catch{return [];}
}
export function mountTemplateSidebar(host:HTMLElement,use:(item:TemplateRecord)=>void,insert:(body:string,name:string)=>void,drag:(e:DragEvent,value:string,name:string)=>void,end:()=>void,manage:()=>void){
 const filters=document.createElement('div');filters.className='studio-gallery-filters';
 const select=document.createElement('select'),search=document.createElement('input');
 select.setAttribute('aria-label','模板分类');search.type='search';search.placeholder='搜索模板';search.setAttribute('aria-label','搜索模板');
 for(const category of ['全部',...TEMPLATE_CATEGORIES.filter(c=>c!=='全部'),'我的模板'])select.add(new Option(category,category));
 const list=document.createElement('div');list.className='studio-sidebar-tiles';const status=document.createElement('small');status.setAttribute('role','status');
 const manageButton=document.createElement('button');manageButton.type='button';manageButton.className='button ghost';manageButton.textContent='管理我的模板';manageButton.onclick=manage;
 filters.append(select,search);host.append(filters,status,list,manageButton);
 const render=()=>{
  const q=search.value.trim().toLocaleLowerCase(),category=select.value;
  const entries=[...DOCUMENT_TEMPLATES,...readCustom()].filter(t=>(category==='全部'||(category==='我的模板'?t.id.startsWith('custom-'):t.category===category))&&(t.name+' '+t.description+' '+(t.tags||[]).join(' ')).toLocaleLowerCase().includes(q));
  list.replaceChildren();status.textContent=entries.length?entries.length+' 份文档模板':'没有匹配模板';
  for(const item of entries){
   const card=document.createElement('article');card.draggable=true;card.dataset.sidebarTemplate=item.id;
   const title=document.createElement('strong'),text=document.createElement('p'),outline=document.createElement('small');title.textContent=item.name;text.textContent=item.description;outline.textContent=(item.structure||[]).slice(0,4).join(' · ');
   const actions=document.createElement('div'),apply=document.createElement('button'),make=document.createElement('button');
   apply.type=make.type='button';apply.className='button ghost';make.className='button primary';apply.textContent='插入正文';make.textContent='新建文档';apply.onclick=()=>insert(item.body,item.name);make.onclick=()=>use(item);
   actions.append(apply,make);card.append(title,text,outline,actions);list.append(card);
   card.ondragstart=e=>{if((e.target as HTMLElement).closest('button')){e.preventDefault();return;}drag(e,item.body,item.name);};card.ondragend=end;
  }
 };
 select.onchange=search.oninput=render;render();
}
export function mountTemplateStudio(host:HTMLElement,options:Options):()=>void{
 host.innerHTML='<div class="studio-template-studio">'+
 '<header class="studio-template-header"><div><h2>模板中心</h2><p>选择完整文档模板直接开始，或组合标准模块，制作可反复使用的团队模板。</p></div><div class="studio-template-header-actions"><button type="button" class="button ghost" id="studio-template-arranger">整理当前文档</button><button type="button" class="button ghost" data-template-tab="use" aria-pressed="true">使用模板</button><button type="button" class="button primary" data-template-tab="build" aria-pressed="false">模板编排</button></div></header>'+
 '<section class="studio-template-gallery-view" id="studio-template-gallery-view"><div class="studio-template-gallery-layout"><aside class="studio-template-category-panel"><h3>模板分类</h3><div id="studio-template-categories"></div><p class="studio-template-note">套用会新建一份 Markdown 文档，不覆盖当前文档。模板中的示例数据请替换为自己的内容。</p></aside><main class="studio-template-gallery-main"><div class="studio-template-gallery-heading"><div><strong>标准文档模板</strong><span id="studio-template-count"></span></div><input id="studio-template-search" type="search" placeholder="搜索模板名称或用途" aria-label="搜索模板"></div><div class="studio-template-grid" id="studio-template-grid"></div></main><aside class="studio-template-preview-panel"><div class="studio-template-preview-heading"><div><strong id="studio-template-preview-title">完整文档预览</strong><span id="studio-template-preview-meta">选择模板查看整篇文档</span></div><button type="button" class="button primary" id="studio-template-use" disabled>使用此模板</button></div><div class="studio-template-preview-scroll" id="studio-template-preview-scroll"><article class="markdown-body studio-template-document" id="studio-template-preview"><div class="studio-template-empty">选择模板后，这里会显示完整文档，而不是单个内容块。</div></article></div><div class="studio-template-preview-footer" id="studio-template-preview-footer"></div></aside></div></section>'+
 '<section class="studio-template-builder-view" id="studio-template-builder-view" hidden><div class="studio-template-builder-toolbar"><div class="studio-template-builder-fields"><label>模板名称<input id="studio-template-name" maxlength="60" value="我的标准模板"></label><label>分类<select id="studio-template-category"><option>项目管理</option><option>产品研发</option><option>数据分析</option><option>教学研究</option><option>会议协作</option><option>个人知识</option><option>自定义</option></select></label><label class="studio-template-description-field">用途说明<input id="studio-template-description" maxlength="180" placeholder="说明适用场景和使用对象"></label></div><div class="studio-template-builder-actions"><button type="button" class="button ghost" id="studio-template-from-current">从当前文档导入</button><button type="button" class="button ghost" id="studio-template-reset">清空重编</button><button type="button" class="button ghost" id="studio-template-save">保存为我的模板</button><button type="button" class="button primary" id="studio-template-create">生成新文档</button></div></div><div class="studio-template-builder-layout"><aside class="studio-template-module-panel"><div class="studio-template-panel-title"><div><h3>标准模块库</h3><p>点击添加或拖入中间结构</p></div></div><input id="studio-template-module-search" type="search" placeholder="搜索模块"><div id="studio-template-module-categories" class="studio-template-module-categories"></div><div id="studio-template-modules" class="studio-template-modules"></div></aside><section class="studio-template-structure-panel"><div class="studio-template-panel-title"><div><h3>模板结构</h3><p>拖动排序，选中模块可编辑</p></div><span id="studio-template-block-count" class="studio-template-count">0 个模块</span></div><div id="studio-template-structure" class="studio-template-structure"></div><div class="studio-template-block-editor" id="studio-template-block-editor"><div class="studio-template-editor-empty">从左侧添加模块，或导入当前文档开始编排。</div></div></section><aside class="studio-template-builder-preview"><div class="studio-template-panel-title"><div><h3>整篇文档预览</h3><p>实时呈现最终生成的 Markdown 文档</p></div><span class="studio-template-live-tag">实时更新</span></div><div class="studio-template-preview-scroll"><article class="markdown-body studio-template-document" id="studio-template-builder-document"><div class="studio-template-empty">添加模块后，整篇文档会在这里呈现。</div></article></div></aside></div></section></div>';
 const $=<T extends HTMLElement=HTMLElement>(id:string)=>host.querySelector<T>('#studio-template-'+id)!;
 let custom=readCustom(),category='全部',selected:TemplateRecord|null=null,tab:'use'|'build'='use',blocks:BuilderBlock[]=[],selectedId:string|null=null,disposed=false,dirty=false,savedSnapshot='',galleryRevision=0,builderRevision=0,galleryTimer=0,builderTimer=0,moduleCategory='全部';
 const snapshot=()=>JSON.stringify({name:$<HTMLInputElement>('name').value,category:$<HTMLSelectElement>('category').value,description:$<HTMLInputElement>('description').value,blocks});
 const markDirty=()=>{dirty=snapshot()!==savedSnapshot;};
  const previewRoots=new WeakMap<HTMLElement,HTMLElement>();
  const discardDraft=()=>!dirty||window.confirm('替换当前模板编排？未保存的修改将丢失。');
 options.registerExit?.(()=>dirty?'dirty':'clean');
 function switchTab(next:'use'|'build'){tab=next;$('gallery-view').hidden=next!=='use';$('builder-view').hidden=next!=='build';host.querySelectorAll<HTMLButtonElement>('[data-template-tab]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.templateTab===next)));if(next==='build')renderBuilderPreview();}
 function renderPreview(target:HTMLElement,body:string,scroll:HTMLElement,isBuilder:boolean){
  const revision=isBuilder?++builderRevision:++galleryRevision;
  const timer=isBuilder?'builder':'gallery';window.clearTimeout(isBuilder?builderTimer:galleryTimer);
   const previous=previewRoots.get(target);if(previous)disposeRichBlocks(previous);
   const root=document.createElement('div');root.append(options.render(body));target.replaceChildren(root);previewRoots.set(target,root);
   const stale=()=>disposed||(isBuilder?revision!==builderRevision:revision!==galleryRevision);
   const handle=window.setTimeout(async()=>{if(stale())return;try{await renderRichBlocks(root,options.theme(),scroll);if(stale())disposeRichBlocks(root);}catch(error){if(!stale()){const warning=document.createElement('p');warning.className='studio-template-render-error';warning.textContent='富组件预览失败：'+String(error);root.append(warning);}}},90);
  if(timer==='builder')builderTimer=handle;else galleryTimer=handle;
 }
 function renderTemplatePreview(item:TemplateRecord|null){
  selected=item;$<HTMLButtonElement>('use').disabled=!item;$('preview-title').textContent=item?.name||'完整文档预览';$('preview-meta').textContent=item?item.category+' · '+item.description:'选择模板查看整篇文档';$('preview-footer').textContent=item?'完整文档 · '+item.body.length.toLocaleString()+' 字符 · '+(item.structure?.length||0)+' 个主要章节':'';
   if(!item){galleryRevision++;window.clearTimeout(galleryTimer);const root=previewRoots.get($('preview'));if(root)disposeRichBlocks(root);previewRoots.delete($('preview'));$('preview').innerHTML='<div class="studio-template-empty">选择模板后，这里会显示完整文档。</div>';return;}
  renderPreview($('preview'),item.body,$('preview-scroll'),false);
 }
 function renderCategories(){
  const root=$('categories');root.replaceChildren();['全部',...TEMPLATE_CATEGORIES.filter(value=>value!=='全部'),'我的模板'].forEach(value=>{const button=document.createElement('button');button.type='button';button.className='studio-template-category'+(category===value?' active':'');button.textContent=value;button.addEventListener('click',()=>{category=value;renderCategories();renderGallery();});root.append(button);});
 }
 function renderGallery(){
  const query=$<HTMLInputElement>('search').value.trim().toLowerCase();
  const items=[...DOCUMENT_TEMPLATES,...custom].filter(item=>(category==='全部'||(category==='我的模板'?item.id.startsWith('custom-'):item.category===category))&&(!query||(item.name+' '+item.description+' '+(item.tags||[]).join(' ')).toLowerCase().includes(query)));
  $('count').textContent=' · '+items.length+' 份';const grid=$('grid');grid.replaceChildren();
  items.forEach(item=>{
   const card=document.createElement('article');card.className='studio-template-card'+(selected?.id===item.id?' selected':'');
   const badge=document.createElement('span');badge.className='studio-template-card-category';badge.textContent=item.category;
   const title=document.createElement('h3');title.textContent=item.name;
   const desc=document.createElement('p');desc.textContent=item.description;
   const outline=document.createElement('div');outline.className='studio-template-card-structure';
   (item.structure||[]).slice(0,5).forEach((value,index)=>{const chip=document.createElement('span');chip.textContent=(index+1)+'. '+value;outline.append(chip);});
   const actions=document.createElement('div');actions.className='studio-template-card-actions';
   const preview=document.createElement('button');preview.type='button';preview.className='button ghost';preview.textContent='查看整篇';preview.addEventListener('click',()=>{renderTemplatePreview(item);renderGallery();});
   const use=document.createElement('button');use.type='button';use.className='button primary';use.textContent='直接套用';use.addEventListener('click',()=>{if(discardDraft())options.createDocument(item);});
   actions.append(preview,use);
   if(item.id.startsWith('custom-')){const edit=document.createElement('button');edit.type='button';edit.className='button ghost';edit.textContent='编辑';edit.addEventListener('click',()=>loadTemplate(item));const remove=document.createElement('button');remove.type='button';remove.className='button ghost danger';remove.textContent='删除';remove.addEventListener('click',()=>deleteTemplate(item.id));actions.append(edit,remove);}
   card.append(badge,title,desc,outline,actions);card.addEventListener('click',event=>{if((event.target as HTMLElement).closest('button'))return;renderTemplatePreview(item);renderGallery();});grid.append(card);
  });
  if(!items.length){const empty=document.createElement('div');empty.className='studio-template-empty';empty.textContent='没有找到匹配模板，试试其他关键词或分类。';grid.append(empty);}
 }
 function blocksFromTemplate(item:TemplateRecord):BuilderBlock[]{
   try{
    const cards=scanDocument(item.body,options.parse);
    // Reference definitions and editable-scene records must stay with their source.
    if(cards.some(card=>!card.movable))return [{id:uid(),name:'完整文档内容',category:'文档内容',description:'保留引用与创作场景的完整源文',body:item.body}];
    return cards.map((card,index)=>({id:uid(),name:card.label||'内容块 '+(index+1),category:'文档内容',description:'来自模板的标准内容块',body:card.raw}));
   }
  catch{return [{id:uid(),name:'完整文档内容',category:'文档内容',description:'原始模板内容',body:item.body}];}
 }
 function setFromTemplate(item:TemplateRecord){
  blocks=blocksFromTemplate(item);selectedId=blocks[0]?.id||null;$<HTMLInputElement>('name').value=item.name;$<HTMLSelectElement>('category').value=item.category;$<HTMLInputElement>('description').value=item.description;renderStructure();renderBlockEditor();renderBuilderPreview();savedSnapshot=snapshot();dirty=false;
 }
  function loadTemplate(item:TemplateRecord){if(!discardDraft())return;setFromTemplate(item);switchTab('build');}
 function deleteTemplate(id:string){if(!window.confirm('删除这份自定义模板？已创建的文档不会受影响。'))return;custom=custom.filter(item=>item.id!==id);localStorage.setItem(STORE_KEY,JSON.stringify(custom));if(selected?.id===id)renderTemplatePreview(null);renderGallery();}
 function renderModules(){
  const root=$('modules');root.replaceChildren();const cats=['全部',...new Set(BLOCK_TEMPLATES.map(item=>item.category))],categoryRoot=$('module-categories');categoryRoot.replaceChildren();
  cats.forEach(value=>{const button=document.createElement('button');button.type='button';button.textContent=value;button.className=value===moduleCategory?'active':'';button.addEventListener('click',()=>{moduleCategory=value;renderModules();});categoryRoot.append(button);});
  const query=$<HTMLInputElement>('module-search').value.trim().toLowerCase();
  BLOCK_TEMPLATES.filter(item=>(moduleCategory==='全部'||item.category===moduleCategory)&&(!query||(item.name+' '+item.description+' '+item.category).toLowerCase().includes(query))).forEach(item=>{
   const button=document.createElement('button');button.type='button';button.className='studio-template-module';button.draggable=true;button.dataset.moduleId=item.id;
   const title=document.createElement('strong');title.textContent=item.name;const desc=document.createElement('span');desc.textContent=item.description;const add=document.createElement('b');add.textContent='＋';button.append(title,desc,add);button.addEventListener('click',()=>addModule(item.id));button.addEventListener('dragstart',event=>{event.dataTransfer?.setData('application/x-qy-template-module',item.id);if(event.dataTransfer)event.dataTransfer.effectAllowed='copy';});root.append(button);
  });
 }
 function renderStructure(){
  const root=$('structure');root.replaceChildren();$('block-count').textContent=blocks.length+' 个模块';
  blocks.forEach((block,index)=>{
   const card=document.createElement('article');card.className='studio-template-block-card'+(selectedId===block.id?' selected':'');card.draggable=true;card.dataset.blockId=block.id;
   const handle=document.createElement('span');handle.className='studio-template-drag-handle';handle.textContent='⠿';handle.title='拖动排序';
   const select=document.createElement('button');select.type='button';select.className='studio-template-block-select';const title=document.createElement('strong');title.textContent=block.name;const desc=document.createElement('span');desc.textContent=block.category+' · '+block.body.trim().split('\n')[0].slice(0,48);select.append(title,desc);select.addEventListener('click',()=>{selectedId=block.id;renderStructure();renderBlockEditor();});
   const actions=document.createElement('div');actions.className='studio-template-block-controls';
   for(const [glyph,label,action,disabled] of [['↑','上移模块',()=>moveBlock(index,Math.max(0,index-1)),index===0],['↓','下移模块',()=>moveBlock(index,Math.min(blocks.length-1,index+1)),index===blocks.length-1],['⧉','复制模块',()=>copyBlock(index),false],['×','删除模块',()=>removeBlock(block.id),false]] as const){
    const button=document.createElement('button');button.type='button';button.textContent=glyph;button.title=label;button.setAttribute('aria-label',label);button.disabled=disabled;button.addEventListener('click',action);actions.append(button);
   }
   card.append(handle,select,actions);card.addEventListener('dragstart',event=>{event.dataTransfer?.setData('application/x-qy-template-block',block.id);if(event.dataTransfer)event.dataTransfer.effectAllowed='move';});card.addEventListener('dragover',event=>{event.preventDefault();card.classList.add('drop-target');});card.addEventListener('dragleave',()=>card.classList.remove('drop-target'));card.addEventListener('drop',event=>{event.preventDefault();event.stopPropagation();card.classList.remove('drop-target');const moduleId=event.dataTransfer?.getData('application/x-qy-template-module'),blockId=event.dataTransfer?.getData('application/x-qy-template-block');if(moduleId)addModule(moduleId,index);else if(blockId)moveBlockById(blockId,index);});root.append(card);
  });
  if(!blocks.length){const empty=document.createElement('div');empty.className='studio-template-empty';empty.textContent='从左侧拖入标准模块，开始搭建文档结构。';root.append(empty);}
 }
 function renderBlockEditor(){
  const root=$('block-editor');root.replaceChildren();const block=blocks.find(item=>item.id===selectedId);
  if(!block){const empty=document.createElement('div');empty.className='studio-template-editor-empty';empty.textContent='选择一个模块，编辑它的名称和 Markdown 内容。';root.append(empty);return;}
  const nameLabel=document.createElement('label');nameLabel.textContent='模块名称';const name=document.createElement('input');name.maxLength=80;name.value=block.name;name.addEventListener('input',()=>{block.name=name.value;markDirty();renderStructure();});nameLabel.append(name);
  const bodyLabel=document.createElement('label');bodyLabel.textContent='模块内容（Markdown）';const body=document.createElement('textarea');body.rows=7;body.value=block.body;body.spellcheck=false;body.addEventListener('input',()=>{block.body=body.value;markDirty();scheduleBuilderPreview();});bodyLabel.append(body);
  const note=document.createElement('p');note.className='studio-template-note';note.textContent='可使用标题、表格、任务清单、流程图、图表、公式和引用等 Markdown 内容。';root.append(nameLabel,bodyLabel,note);
 }
 function renderBuilderPreview(){
  const scroll=host.querySelector<HTMLElement>('.studio-template-builder-preview .studio-template-preview-scroll')!;
  try{renderPreview($('builder-document'),fullBody(blocks),scroll,true);}
  catch(error){builderRevision++;window.clearTimeout(builderTimer);const root=previewRoots.get($('builder-document'));if(root)disposeRichBlocks(root);const warning=document.createElement('p');warning.className='studio-template-render-error';warning.textContent='文档预览失败：'+String(error);$('builder-document').replaceChildren(warning);}
 }
 function scheduleBuilderPreview(){window.clearTimeout(builderTimer);builderTimer=window.setTimeout(()=>{if(!disposed)renderBuilderPreview();},220);}
 function addModule(id:string,index=blocks.length){const item=BLOCK_TEMPLATES.find(block=>block.id===id);if(!item)return;const block={id:uid(),name:item.name,category:item.category,description:item.description,body:item.body};blocks.splice(Math.max(0,Math.min(index,blocks.length)),0,block);selectedId=block.id;markDirty();renderStructure();renderBlockEditor();renderBuilderPreview();}
 function copyBlock(index:number){
  const item=blocks[index];if(!item)return;
  try{
   const {body,assets}=splitEmbeddedAssets(item.body);
   // Independent local identifiers let both copies reopen as native scenes.
   const raw=refreshWorkspaceSnippet(body.replace(/\r\n?/g,'\n'),source=>options.parse(serializeEmbeddedAssets(source,assets)),()=>crypto.randomUUID().replaceAll('-',''));
   const block={...item,id:uid(),body:serializeEmbeddedAssets(raw,assets)};
   const next=[...blocks];next.splice(index+1,0,block);
   if(new TextEncoder().encode(fullBody(next)).length>MAX_BODY)throw Error('模板内容超过 1 MiB');
   blocks=next;selectedId=block.id;markDirty();renderStructure();renderBlockEditor();renderBuilderPreview();
  }catch(error){window.alert(String(error));}
 }
 function moveBlock(from:number,to:number){if(from===to||!blocks[from])return;const [item]=blocks.splice(from,1);blocks.splice(Math.max(0,Math.min(to,blocks.length)),0,item);selectedId=item.id;markDirty();renderStructure();renderBlockEditor();renderBuilderPreview();}
 function moveBlockById(id:string,to:number){const from=blocks.findIndex(block=>block.id===id);if(from>=0)moveBlock(from,to);}
 function removeBlock(id:string){const index=blocks.findIndex(block=>block.id===id);if(index<0)return;blocks.splice(index,1);selectedId=blocks[Math.min(index,blocks.length-1)]?.id||null;markDirty();renderStructure();renderBlockEditor();renderBuilderPreview();}
 function saveTemplate(){
   const body=fullBody(blocks);if(!blocks.length||!body.trim())throw new Error('请至少添加一个有效模块');if(new TextEncoder().encode(body).length>MAX_BODY)throw new Error('模板内容超过 1 MiB');
  const name=$<HTMLInputElement>('name').value.trim().slice(0,60)||'未命名模板';
  const item:TemplateRecord={id:'custom-'+uid(),name,category:$<HTMLSelectElement>('category').value,description:$<HTMLInputElement>('description').value.trim().slice(0,180)||'自定义文档模板',body,structure:blocks.map(block=>block.name),tags:['自定义']};
  const next=[...custom.filter(value=>value.name!==name),item];if(next.length>MAX_CUSTOM)throw new Error('最多保存 '+MAX_CUSTOM+' 份自定义模板，请先整理旧模板');
  const raw=JSON.stringify(next);if(raw.length>5*1024*1024)throw new Error('自定义模板库超过 5 MiB');localStorage.setItem(STORE_KEY,raw);custom=next;savedSnapshot=snapshot();dirty=false;renderGallery();renderTemplatePreview(item);return item;
 }
  function createFromBuilder(){const body=fullBody(blocks);if(!body.trim())throw new Error('请先添加模板模块');if(new TextEncoder().encode(body).length>MAX_BODY)throw new Error('模板内容超过 1 MiB');options.createDocument({id:'draft-'+uid(),name:$<HTMLInputElement>('name').value.trim()||'新建文档',category:$<HTMLSelectElement>('category').value,description:$<HTMLInputElement>('description').value.trim()||'由模板编排生成',body,structure:blocks.map(block=>block.name)});}
 function importCurrent(){
  const current=options.currentDocument();if(!current){window.alert('请先打开一份 Markdown 文档。');return;}
   if(!discardDraft())return;
  const item:TemplateRecord={id:'current-'+uid(),name:current.name.replace(/\.md$/i,'')+'（副本模板）',category:'自定义',description:'从当前文档导入，可继续调整模块顺序和内容。',body:current.body};
  setFromTemplate(item);savedSnapshot='';markDirty();switchTab('build');
 }
 $('arranger').addEventListener('click',options.openDocumentArranger);
 host.querySelectorAll<HTMLButtonElement>('[data-template-tab]').forEach(button=>button.addEventListener('click',()=>switchTab(button.dataset.templateTab as 'use'|'build')));
 $('search').addEventListener('input',renderGallery);$('use').addEventListener('click',()=>{if(selected&&discardDraft())options.createDocument(selected);});
 $('module-search').addEventListener('input',renderModules);$('structure').addEventListener('dragover',event=>event.preventDefault());$('structure').addEventListener('drop',event=>{event.preventDefault();const moduleId=event.dataTransfer?.getData('application/x-qy-template-module'),blockId=event.dataTransfer?.getData('application/x-qy-template-block');if(moduleId)addModule(moduleId);else if(blockId)moveBlockById(blockId,blocks.length-1);});
 $('name').addEventListener('input',markDirty);$('category').addEventListener('change',markDirty);$('description').addEventListener('input',markDirty);$('from-current').addEventListener('click',importCurrent);
 $('reset').addEventListener('click',()=>{if(dirty&&!window.confirm('清空当前编排内容？未保存的修改将丢失。'))return;blocks=[];selectedId=null;$<HTMLInputElement>('name').value='我的标准模板';$<HTMLInputElement>('description').value='';markDirty();renderStructure();renderBlockEditor();renderBuilderPreview();});
 $('save').addEventListener('click',()=>{try{const item=saveTemplate();$('preview-meta').textContent='已保存到我的模板 · '+item.category;switchTab('use');}catch(error){window.alert(String(error));}});
 $('create').addEventListener('click',()=>{try{createFromBuilder();}catch(error){window.alert(String(error));}});
 renderCategories();renderGallery();renderModules();renderTemplatePreview(DOCUMENT_TEMPLATES[0]);setFromTemplate(DOCUMENT_TEMPLATES[0]);
  return ()=>{disposed=true;window.clearTimeout(galleryTimer);window.clearTimeout(builderTimer);for(const target of [$('preview'),$('builder-document')]){const root=previewRoots.get(target);if(root)disposeRichBlocks(root);}};
}
