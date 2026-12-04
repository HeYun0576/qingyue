import {documentTableRows} from './document-pagination';
import {visualTextTargets,applyVisualTextEdit,type VisualParse,type VisualTarget,type InlineMark,type InlineRun} from './visual-text.mjs';
import './studio.css';

export type VisualController={flush:()=>boolean;dispose:()=>void;contains:(target:Node|null)=>boolean;editing:()=>boolean;start:(key:string,offset?:number)=>boolean};
function element(tag:string,className?:string,text?:string){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;}
const labelFor:Record<VisualTarget['kind'],string>={heading:'标题',paragraph:'正文',list:'列表项',cell:'单元格',image:'图片说明',quote:'引用',task:'待办文字'};
function renderRuns(host:HTMLElement,runs:InlineRun[]){
  for(const run of runs){
    let child:Node=document.createTextNode(run.text);
    for(const mark of [...run.marks].reverse()){const el=document.createElement(mark);el.append(child);child=el;}
    host.append(child);
  }
}
function readRuns(host:HTMLElement):InlineRun[]{
  const runs:InlineRun[]=[];
  function walk(node:Node,style:InlineMark[]){
    if(node.nodeType===Node.TEXT_NODE){if(node.textContent)runs.push({text:node.textContent,marks:[...style]});return;}
    if(!(node instanceof HTMLElement))throw Error('不支持的编辑内容');
    if(node.tagName==='BR'&&host.textContent==='')return;
    const map:Record<string,InlineMark>={B:'strong',STRONG:'strong',I:'em',EM:'em',STRIKE:'s',S:'s',DEL:'s',CODE:'code'};
    let next=[...style];const mark=map[node.tagName];
    if(mark)next.push(mark);
    else if(node.tagName==='SPAN'){
      // Chromium may generate span wrappers when clearing/toggling formatting.
      const css=node.style;
      for(const property of Array.from({length:css.length},(_,i)=>css.item(i)))if(!['font-weight','font-style','text-decoration','text-decoration-line'].includes(property))throw Error('不支持此行内样式');
      if(css.fontWeight==='bold'||Number(css.fontWeight)>=600)next.push('strong');else if(css.fontWeight==='normal'||css.fontWeight==='400')next=next.filter(m=>m!=='strong');
      if(css.fontStyle==='italic')next.push('em');else if(css.fontStyle==='normal')next=next.filter(m=>m!=='em');
      if((css.textDecorationLine||css.textDecoration).includes('line-through'))next.push('s');
      else if((css.textDecorationLine||css.textDecoration)==='none')next=next.filter(m=>m!=='s');
    }else throw Error('仅支持单行文字、粗体、斜体、删除线和行内代码；请粘贴纯文本');
    for(const child of [...node.childNodes])walk(child,next);
  }
  for(const child of [...host.childNodes])walk(child,[]);
  return runs;
}
export function mountStudioVisualEditor(root:HTMLElement,options:{source:string;parse:VisualParse;isCurrent:()=>boolean;apply:(target:VisualTarget,runs:InlineRun[])=>void;save:()=>void;cancelled:()=>void;report:(message:string,error?:boolean)=>void;selected?:(target:VisualTarget|null)=>void;actions:HTMLElement;requestFocus:(key:string,offset?:number)=>void;next:()=>void}):VisualController{
  const targets=visualTextTargets(options.source,options.parse);
  const triggers:HTMLElement[]=[];const unbind:Array<()=>void>=[];
  const locations=new Map<string,{target:VisualTarget;host:HTMLElement;trigger:HTMLElement}>();
  let active:{host:HTMLElement;wrap:HTMLElement;field:HTMLElement;status:HTMLElement;original:DocumentFragment|null;trigger:HTMLElement;target:VisualTarget}|null=null;
  let disposed=false;
  function finish(){
    const a=active;if(!a)return;
    active=null;a.wrap.remove();options.actions.replaceChildren();options.actions.hidden=true;
    if(a.original)a.host.append(a.original);
    a.host.classList.remove('studio-visual-active');a.trigger.hidden=false;options.selected?.(null);
  }
  function flush(){
    if(!active)return true;
    const a=active;
    try{const runs=readRuns(a.field);options.apply(a.target,runs);finish();return true;}
    catch(error){a.status.textContent=String(error);a.status.classList.add('error');a.field.focus();return false;}
  }
  function cancel(){if(!active)return;finish();options.cancelled();}
  function begin(target:VisualTarget,host:HTMLElement,trigger:HTMLElement,offset?:number){
    if(disposed||active?.target.key===target.key||!flush())return;
    if(!host.isConnected||!options.isCurrent()){options.requestFocus(target.key,offset);return;}
    const wrap=element('span','studio-visual-editor qy-rich-export');wrap.setAttribute('role','group');wrap.setAttribute('aria-label','编辑'+labelFor[target.kind]);
    const controls=element('span','studio-visual-controls'),field=element('span','studio-visual-field'),status=element('span','studio-visual-status','点击其他内容自动应用 · Esc 取消');
    status.setAttribute('role','status');field.contentEditable='true';field.setAttribute('role','textbox');field.setAttribute('aria-label','可视化'+labelFor[target.kind]);field.spellcheck=false;
    renderRuns(field,target.runs);
    if(!['image','task'].includes(target.kind)){
      for(const [cmd,text,title] of [['bold','B','粗体'],['italic','I','斜体'],['strikeThrough','S','删除线'],['removeFormat','清除','清除格式']]){
        const button=document.createElement('button');button.type='button';button.className='studio-visual-format';button.textContent=text;button.title=title;button.setAttribute('aria-label',title);
        button.addEventListener('mousedown',event=>event.preventDefault());
        button.addEventListener('click',event=>{event.stopPropagation();field.focus();document.execCommand('styleWithCSS',false,'false');document.execCommand(cmd,false);});
        controls.append(button);
      }
    }
    const apply=document.createElement('button'),discard=document.createElement('button');apply.type=discard.type='button';apply.className='studio-visual-apply';apply.textContent='完成';discard.className='studio-visual-cancel';discard.textContent='取消';
    apply.addEventListener('click',event=>{event.stopPropagation();flush();});discard.addEventListener('click',event=>{event.stopPropagation();cancel();});
    controls.append(apply,discard);wrap.append(field);options.actions.replaceChildren(controls,status);options.actions.hidden=false;
    wrap.addEventListener('click',event=>event.stopPropagation());
    field.addEventListener('beforeinput',event=>{if(['insertParagraph','insertLineBreak','insertFromDrop'].includes(event.inputType))event.preventDefault();});
    field.addEventListener('drop',event=>event.preventDefault());
    field.addEventListener('paste',event=>{event.preventDefault();document.execCommand('insertText',false,(event.clipboardData?.getData('text/plain')||'').replace(/[\r\n]+/g,' '));});
    field.addEventListener('keydown',event=>{
      event.stopPropagation();
      if(event.isComposing)return;
      if(event.key==='Escape'){event.preventDefault();cancel();}
      else if(event.key==='Enter'||(event.key==='Tab'&&target.kind==='cell')){
        event.preventDefault();const keys=[...locations.keys()],at=keys.indexOf(target.key),next=keys[at+(event.shiftKey?-1:1)];
        if(flush()){if(next)options.requestFocus(next,0);else if(event.key==='Enter'&&!event.shiftKey&&!options.source.slice(target.end).trim()&&['heading','paragraph'].includes(target.kind))options.next();else options.report('已应用修改，可继续选择内容或插入新段落。');}
      }
      else if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();if(flush())options.save();}
    });
    let original:DocumentFragment|null=null;
    trigger.hidden=true;
    if(target.kind!=='image'){
      original=document.createDocumentFragment();
      for(const child of [...host.childNodes])if(child!==trigger)original.append(child);
    }
    host.classList.add('studio-visual-active');host.append(wrap);active={host,wrap,field,status,original,trigger,target};options.selected?.(target);field.focus({preventScroll:true});
    const selection=window.getSelection();if(selection){const range=document.createRange();range.selectNodeContents(field);range.collapse(false);
      if(offset!==undefined&&offset<0){range.selectNodeContents(field);}else if(offset!==undefined){const walker=document.createTreeWalker(field,NodeFilter.SHOW_TEXT);let remaining=Math.max(0,offset),text:Node|null;while((text=walker.nextNode())){const n=text.textContent?.length||0;if(remaining<=n){range.setStart(text,remaining);range.collapse(true);break;}remaining-=n;}}
      selection.removeAllRanges();selection.addRange(range);
    }
  }
  const tableRows=new Map<number,HTMLTableRowElement[]>();
  for(const target of targets){
    let host:HTMLElement|null=null;
    if(target.kind==='cell'){
      const rows=tableRows.get(target.line)??documentTableRows(root,target.line);
      tableRows.set(target.line,rows);
      host=rows?.[target.row??-1]?.cells[target.column??-1]||null;
    }else{
      const tags=target.kind==='heading'?'h1,h2,h3,h4,h5,h6':target.kind==='list'||target.kind==='task'?'li':'p';
      for(const item of root.querySelectorAll<HTMLElement>(tags)){
        if(Number(item.dataset.qyLine)===target.line){host=item;break;}
      }
    }
    if(!host||host.closest('.qy-rich-block,.mermaid-diagram,.footnotes')||host.querySelector('.studio-visual-trigger'))continue;
    if(target.kind==='task'){
      const input=host.querySelector<HTMLInputElement>('input.task-list-item-checkbox'),label=host.querySelector<HTMLElement>('label.task-list-item-label');
      if(!input||!label)continue;
      const toggle=()=>{
        if(!flush()||!options.isCurrent()){input.checked=!!target.checked;return;}
        try{options.apply({...target,toggle:input.checked},target.runs);}
        catch(error){input.checked=!!target.checked;options.report(String(error),true);}
      };
      input.addEventListener('change',toggle);unbind.push(()=>input.removeEventListener('change',toggle));
      host=label;
    }
    if(target.kind==='image'&&!host.querySelector('img'))continue;
    if(target.kind!=='image'){
      if(host.querySelector('a:not(.header-anchor),img,input,button,.katex,svg,math,ul,ol,table,pre'))continue;
      const copy=host.cloneNode(true) as HTMLElement;copy.querySelectorAll('.header-anchor').forEach(e=>e.remove());
      const compact=(s:string)=>s.replace(/\s+/g,' ').trim();
      if(compact(copy.textContent||'')!==compact(target.runs.map(r=>r.text).join('')))continue;
    }
    const button=document.createElement('button');button.type='button';button.className='studio-visual-trigger qy-rich-export';button.dataset.visualKey=target.key;button.textContent='编辑';button.title='原位编辑'+labelFor[target.kind];button.setAttribute('aria-label','原位编辑'+labelFor[target.kind]+'，第 '+target.line+' 行');
    button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();begin(target,host!,button);});
    const openOnClick=(event:MouseEvent)=>{
      const item=event.target instanceof Element?event.target:null;
      if(!item||item.closest('a,img,button,input,.studio-visual-editor')||event.button!==0)return;
      const selection=window.getSelection();
      if(selection&&!selection.isCollapsed&&host!.contains(selection.anchorNode))return;
      let offset:number|undefined;
      const caret=(document as Document&{caretRangeFromPoint?:(x:number,y:number)=>Range|null}).caretRangeFromPoint?.(event.clientX,event.clientY);
      if(caret&&host!.contains(caret.startContainer)){
        const range=document.createRange();range.selectNodeContents(host!);range.setEnd(caret.startContainer,caret.startOffset);
        const fragment=range.cloneContents();fragment.querySelectorAll('.header-anchor,.studio-visual-trigger').forEach(n=>n.remove());offset=fragment.textContent?.length||0;
      }
      event.preventDefault();event.stopPropagation();begin(target,host!,button,offset);
    };
    host.addEventListener('click',openOnClick);unbind.push(()=>host!.removeEventListener('click',openOnClick));
    host.classList.add('studio-visual-editable');host.dataset.studioVisualTarget=target.key;host.append(button);triggers.push(button);locations.set(target.key,{target,host,trigger:button});
  }
  root.dataset.studioVisualReady='true';
  if(!triggers.length)options.report('当前文档没有可直接编辑的简单内容块；可使用源码、组件或文档编排。');
  return {flush,contains:target=>!!target&&!!active&&(active.wrap.contains(target)||options.actions.contains(target)),editing:()=>!!active,start:(key,offset)=>{const entry=locations.get(key);if(!entry||disposed)return false;begin(entry.target,entry.host,entry.trigger,offset);return true;},dispose:()=>{disposed=true;finish();for(const release of unbind)release();for(const trigger of triggers){trigger.parentElement?.classList.remove('studio-visual-editable');if(trigger.parentElement)delete trigger.parentElement.dataset.studioVisualTarget;trigger.remove();}delete root.dataset.studioVisualReady;}};
}
export {applyVisualTextEdit};
