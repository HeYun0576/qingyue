import { scanDocument, arrangeDocument, DOCUMENT_TEMPLATES, BLOCK_TEMPLATES, type ParseDocument, type LayoutOperation, type DocumentCard } from './document-layout.mjs';
import { renderRichBlocks, disposeRichBlocks } from '../renderer/rich-renderer';
import './studio.css';

export function mountDocumentDesigner(host:HTMLElement,options:{source:string;parse:ParseDocument;render:(source:string)=>DocumentFragment;theme:()=>string;registerExit?:(guard:()=>('clean'|'dirty'|'busy'))=>void;apply:(source:string)=>void}):()=>void{
  let draft=options.source.replace(/\r\n?/g,'\n'),selected=0,cards:DocumentCard[]=[],disposed=false,revision=0,root:HTMLElement|null=null,drag=-1;
  const history:{source:string;selected:number}[]=[];
  host.innerHTML='<div class="studio-arranger"><p class="studio-hint">先编排草稿，再一次性应用；关闭将丢弃未应用的修改。标准 Markdown 不转换为私有格式。</p>'+
    '<div class="studio-arrange-grid"><aside class="studio-library"><h3><i class="codicon codicon-library"></i> 内容组件</h3><div id="studio-arrange-library" class="studio-library-actions"></div><h3>报告模板</h3><div id="studio-arrange-templates" class="studio-library-actions"></div><p class="studio-hint">插入位置为选中块之后；没有可编辑选择时追加至文末。</p></aside>'+
    '<section class="studio-controls"><h3><i class="codicon codicon-list-tree"></i> 文档结构</h3><div id="studio-arrange-list" class="studio-arrange-list" role="list" aria-label="文档内容块"></div><div class="studio-arrange-actions"><button class="button ghost" id="studio-arrange-up">上移</button><button class="button ghost" id="studio-arrange-down">下移</button><button class="button ghost" id="studio-arrange-remove">删除块</button><button class="button ghost" id="studio-arrange-undo">撤销草稿操作</button></div></section>'+
    '<section class="studio-controls"><h3><i class="codicon codicon-edit"></i> 选中块与预览</h3><label for="studio-arrange-text">块内容（Markdown 源码）</label><textarea id="studio-arrange-text" rows="7" spellcheck="false"></textarea><div class="studio-arrange-actions"><button class="button ghost" id="studio-arrange-replace">更新此块</button><button class="button ghost" id="studio-arrange-discard" disabled>放弃块内修改</button><button class="button ghost" id="studio-arrange-preview">预览选中块</button></div><p class="studio-hint">局部预览不加载外部资源或媒体；完整图文在主阅读区查看。</p><div id="studio-arrange-render" class="studio-preview"></div></section></div>'+
    '<p id="studio-arrange-status" class="studio-status" role="status"></p><div class="modal-actions"><button class="button primary" id="studio-arrange-apply" disabled>应用编排</button></div></div>';
  const el=<T extends HTMLElement=HTMLElement>(name:string)=>host.querySelector<T>('#studio-arrange-'+name)!;
  const text=el<HTMLTextAreaElement>('text'),list=el('list'),status=el('status'),apply=el<HTMLButtonElement>('apply');
  const report=(message:string,error=false)=>{status.textContent=message;status.classList.toggle('error',error);};
  const clearPreview=()=>{revision++;if(root){disposeRichBlocks(root);root=null;}el('render').replaceChildren();};
  const pending=()=>!!cards[selected]?.movable&&text.value!==cards[selected].raw;
  options.registerExit?.(()=>pending()||draft!==options.source.replace(/\r\n?/g,'\n')?'dirty':'clean');
  function guard(){if(!pending())return true;report('请先更新此块，或放弃块内修改。',true);return false;}
  function refresh(){
    cards=scanDocument(draft,options.parse);selected=Math.min(selected,cards.length-1);list.replaceChildren();
    cards.forEach((card,i)=>{
      const button=document.createElement('button');button.type='button';button.className='studio-arrange-item';button.dataset.index=String(i);button.draggable=card.movable;
      button.setAttribute('aria-pressed',String(i===selected));button.setAttribute('role','listitem');
      const meta=document.createElement('span'),label=document.createElement('strong');const kinds:Record<string,string>={heading_open:'标题',paragraph_open:'正文',bullet_list_open:'清单',ordered_list_open:'编号列表',blockquote_open:'引用',table_open:'表格',fence:'代码 / 富组件',hr:'分隔线'};meta.textContent=(card.movable?'☰  ':'🔒  ')+(card.info||kinds[card.kind]||card.kind)+' · 行 '+card.line;label.textContent=card.label;
      button.append(meta,label);
      button.addEventListener('click',()=>{if(i===selected||!guard())return;selected=i;select();});
      button.addEventListener('dragstart',event=>{if(!card.movable||!guard()){event.preventDefault();return;}drag=i;event.dataTransfer?.setData('text/plain','studio-block');if(event.dataTransfer)event.dataTransfer.effectAllowed='move';});
      button.addEventListener('dragend',()=>{drag=-1;});
      button.addEventListener('dragover',event=>{if(drag>=0&&card.movable)event.preventDefault();});
      button.addEventListener('drop',event=>{if(drag<0)return;event.preventDefault();const from=drag;drag=-1;change({type:'move',index:from,to:i});});
      list.append(button);
    });
    if(!cards.length)list.textContent='空白文档，选择组件或报告模板开始创作。';
    select();apply.disabled=draft===options.source.replace(/\r\n?/g,'\n');
    el<HTMLButtonElement>('undo').disabled=!history.length;
  }
  function select(){
    clearPreview();
    const card=cards[selected];
    list.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.index)===selected)));
    text.value=card?.raw||'';text.disabled=!card?.movable;
    el<HTMLButtonElement>('up').disabled=!card?.movable||!cards[selected-1]?.movable;
    el<HTMLButtonElement>('down').disabled=!card?.movable||!cards[selected+1]?.movable;
    el<HTMLButtonElement>('remove').disabled=!card?.movable;
    el<HTMLButtonElement>('replace').disabled=!card?.movable;
    el<HTMLButtonElement>('discard').disabled=true;
    apply.disabled=draft===options.source.replace(/\r\n?/g,'\n');
    el<HTMLButtonElement>('preview').disabled=!card;
    report(cards.length+' 个内容块 · '+(draft===options.source.replace(/\r\n?/g,'\n')?'尚无草稿修改':'有未应用的草稿修改'));
  }
  function change(operation:LayoutOperation){
    if(operation.type!=='replace'&&!guard())return;
    try{
      const next=arrangeDocument(draft,options.parse,operation);
      if(next.source===draft){select();return;}
      history.push({source:draft,selected});if(history.length>20)history.shift();
      draft=next.source;selected=next.selected;refresh();
    }catch(error){report(String(error),true);}
  }
  const add=(snippet:string)=>change({type:'insert',index:cards[selected]?.movable?selected:null,snippet});
  for(const template of BLOCK_TEMPLATES){const button=document.createElement('button');button.type='button';button.textContent='＋ '+template.name;button.addEventListener('click',()=>add(template.body));el('library').append(button);}
  for(const template of DOCUMENT_TEMPLATES){const button=document.createElement('button');button.type='button';const title=document.createElement('strong'),desc=document.createElement('small');title.textContent=template.name;desc.textContent=template.description;button.append(title,desc);button.classList.add('studio-template-card');button.title=template.description;button.addEventListener('click',()=>add(template.body));el('templates').append(button);}
  el('up').addEventListener('click',()=>change({type:'move',index:selected,to:selected-1}));
  el('down').addEventListener('click',()=>change({type:'move',index:selected,to:selected+1}));
  el('remove').addEventListener('click',()=>change({type:'delete',index:selected}));
  el('replace').addEventListener('click',()=>change({type:'replace',index:selected,snippet:text.value}));
  el('discard').addEventListener('click',()=>select());
  text.addEventListener('input',()=>{const hasPending=pending();el<HTMLButtonElement>('discard').disabled=!hasPending;apply.disabled=hasPending||draft===options.source.replace(/\r\n?/g,'\n');clearPreview();if(hasPending)report('块内修改尚未应用；点击“更新此块”后再编排。');});
  el('undo').addEventListener('click',()=>{if(!guard())return;const previous=history.pop();if(previous){draft=previous.source;selected=previous.selected;refresh();}});
  el('preview').addEventListener('click',async()=>{
    if(!guard())return;
    clearPreview();const started=revision;
    try{
      const card=cards[selected];if(!card)return;
      const target=document.createElement('article');target.className='markdown-body studio-rendered';
      target.append(options.render(card.raw));el('render').append(target);root=target;
      await renderRichBlocks(target,options.theme());
      if(disposed||started!==revision){disposeRichBlocks(target);return;}
      if(target.querySelector('.qy-rich-error'))report('该组件配置存在渲染错误，请修正后预览。',true);
    }catch(error){if(!disposed&&started===revision)report(String(error),true);}
  });
  apply.addEventListener('click',()=>{if(disposed||!guard())return;try{options.apply(draft);}catch(error){report(String(error),true);}});
  refresh();queueMicrotask(()=>{if(!disposed)el<HTMLButtonElement>('preview').click();});return ()=>{disposed=true;clearPreview();};
}
