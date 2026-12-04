import {advancedTablePlan,mapAdvancedTable,matchAdvancedTable,suggestAdvancedColumns} from './advanced-tables.mjs';
import {parseTable,tableFromRows,xlsxChartRows,xlsxChartFormulaNote,MAX_SOURCE,type Table} from './studio-spec.mjs';
import './studio.css';

export function mountAdvancedTableEditor(host:HTMLElement,kind:string,source:string,changed:(dirty:boolean)=>void){
 const plan=advancedTablePlan(kind,source);
 host.replaceChildren();host.hidden=!plan;
 if(!plan)return null;
 const tables:Table[]=plan.parts.map(t=>({columns:[...t.columns],rows:t.rows.map(row=>[...row])}));
 type Item={table:Table;title:string;rowNumbers?:number[];formulaNote?:string};
 type Issue={part:number;row:number;column:number};
 let active=0,page=0,dirty=false,revision=0,alive=true,sheets:ExcelSheetData[]=[],acceptedSheet='';
 let pending:Item|null=null,pendingSheet:string|undefined,indices:number[]=[],pagePreview=0,issue:Issue|null=null;
 function getIssue(e:unknown):Issue|null{
  const c=(e as {cell?:Issue}|null)?.cell;
  return c&&[c.part,c.row,c.column].every(i=>Number.isSafeInteger(i)&&i>=0)?c:null;
 }
 const make=<K extends keyof HTMLElementTagNameMap>(name:K,text?:string)=>{const n=document.createElement(name);if(text)n.textContent=text;return n;};
 const control=(text:string)=>{const b=make('button',text);b.type='button';b.className='button ghost';return b;};
 const toolbar=make('div');toolbar.className='studio-data-table-tools';
 const tabs=make('div');tabs.className='studio-data-table-tabs';tabs.setAttribute('role','group');tabs.setAttribute('aria-label','要编辑的数据表');
 const chooser=control('导入 CSV / Excel'),template=control('下载 CSV 模板'),append=control('＋ 行'),reset=control('撤销未应用的数据修改');
 const note=make('p');note.className='studio-hint';
 const msg=make('p');msg.className='studio-data-table-status';msg.setAttribute('role','status');msg.hidden=true;
 const wrap=make('div');wrap.className='studio-data-table-scroll';wrap.tabIndex=0;wrap.setAttribute('aria-label','可滚动数据表');
 const nav=make('div');nav.className='studio-data-table-nav';
 const prev=control('上一页'),next=control('下一页'),position=make('span');
 const book=make('select');book.setAttribute('aria-label','Excel 工作表');book.hidden=true;
 const staging=make('section');staging.className='studio-import-stage';staging.hidden=true;staging.setAttribute('aria-label','导入列映射');
 const helper=make('details'),summary=make('summary','粘贴表格数据'),paste=make('textarea'),apply=control('读取粘贴数据');
 paste.setAttribute('aria-label','粘贴 CSV、TSV 或 JSON 数据');
 helper.append(summary,paste,apply);toolbar.append(chooser,template,append,reset,book);nav.append(prev,position,next);
 host.append(tabs,toolbar,msg,staging,note,wrap,nav,helper);
 const setMessage=(s:string,error=false)=>{msg.hidden=!s;msg.textContent=s;msg.classList.toggle('error',error);};
 const mark=()=>{dirty=true;revision++;reset.hidden=false;changed(true);};
 const limit=24;
 function render(){
  const data=tables[active],part=plan!.parts[active];
  note.textContent=part.note||'直接编辑单元格。导入时按表头名称匹配。';
  paste.placeholder=data.columns.join('\t')+'\n…';
  const table=make('table'),head=make('thead'),header=make('tr'),body=make('tbody');
  header.append(make('th','行'));
  for(const title of data.columns){const cell=make('th',title);cell.scope='col';header.append(cell);}
  header.append(make('th','操作'));head.append(header);table.append(head,body);
  for(const [i,row] of data.rows.entries()){
   if(i<page*limit||i>=(page+1)*limit)continue;
   const tr=make('tr'),index=make('th',String(i+1));index.scope='row';tr.append(index);
   row.forEach((value,j)=>{
    const cell=make('td'),field=make('input');field.value=value;field.maxLength=4000;
    field.setAttribute('aria-label',`第 ${i+1} 行 ${data.columns[j]}`);
    field.dataset.advancedCell=i+':'+j;
    if(issue?.part===active&&issue.row===i&&issue.column===j)field.setAttribute('aria-invalid','true');
    field.oninput=()=>{row[j]=field.value;if(issue){issue=null;field.removeAttribute('aria-invalid');setMessage('');}mark();};cell.append(field);tr.append(cell);
   });
   const cell=make('td'),remove=control('删除');remove.setAttribute('aria-label','删除第 '+(i+1)+' 行');
   remove.onclick=()=>{data.rows.splice(i,1);page=Math.min(page,Math.max(0,Math.ceil(data.rows.length/limit)-1));mark();render();};cell.append(remove);tr.append(cell);body.append(tr);
  }
  wrap.replaceChildren(table);
  prev.disabled=page===0;next.disabled=(page+1)*limit>=data.rows.length;
  append.disabled=data.rows.length>=1000;
  position.textContent=data.rows.length+' 行 · '+(page+1)+' / '+Math.max(1,Math.ceil(data.rows.length/limit))+' 页';
 }
 reset.hidden=true;
 plan.parts.forEach((part,index)=>{
  const b=control(part.title);b.setAttribute('aria-pressed',String(index===0));
  b.onclick=()=>{if(pending||active===index)return;active=index;revision++;page=0;book.hidden=true;sheets=[];acceptedSheet='';paste.value='';issue=null;setMessage('');render();[...tabs.children].forEach((node,i)=>node.setAttribute('aria-pressed',String(i===active)));};tabs.append(b);
 });
 tabs.hidden=plan.parts.length<2;
 const focusCell=(el:HTMLInputElement|null)=>{el?.focus({preventScroll:true});el?.scrollIntoView({block:'nearest',inline:'nearest'});};
 function locationLabel(item:Item,row:number){return item.rowNumbers?.[row]!==undefined?'工作表第 '+item.rowNumbers[row]+' 行':'数据第 '+(row+1)+' 行';}
 function setPending(item:Item|null){
  pending=item;if(!item)pendingSheet=undefined;issue=null;pagePreview=0;revision++;staging.hidden=!item;
  for(const node of [wrap,nav,helper,note])node.hidden=!!item;
  for(const node of tabs.querySelectorAll('button'))node.disabled=!!item;
  append.hidden=template.hidden=!!item;reset.hidden=!!item||!dirty;
  if(!item)staging.replaceChildren();else {indices=suggestAdvancedColumns(item.table.columns,tables[active].columns);renderMapping();}
 }
 function adopt(ordered:Table,sheet?:string){
  if(sheet!==undefined){acceptedSheet=sheet;if(!book.hidden)book.value=sheet;}
  tables[active]=ordered;page=0;setPending(null);mark();render();
 }
 function check(candidate:Table){
  // Graph node/link drafts must be allowed to change together before validation.
  if(kind!=='graph')plan!.write(tables.map((x,i)=>i===active?candidate:x));
 }
 function stage(item:Item,sheet?:string){
  pendingSheet=sheet;
  let exact:Table|null=null;
  try{exact=matchAdvancedTable(item.table,tables[active].columns);}catch{}
  if(exact)try{check(exact);adopt(exact,sheet);setMessage('已读入 '+item.title+(item.formulaNote?' · '+item.formulaNote:''));return;}catch(e){
   setPending(item);changed(true);showImportIssue(e);return;
  }
  setPending(item);changed(true);
  setMessage('请核对列的对应关系。确认前不会替换原数据。'+(item.formulaNote?' '+item.formulaNote+'。':''));
  const selects=staging.querySelectorAll<HTMLSelectElement>('select');(selects[Math.max(0,indices.indexOf(-1))])?.focus({preventScroll:true});
 }
 function showImportIssue(e:unknown){
  const item=pending,c=getIssue(e);
  if(!item){setMessage(String(e),true);return;}
  if(c&&c.part===active&&item.table.rows[c.row]&&indices[c.column]>=0){
   issue=c;pagePreview=Math.floor(c.row/5);renderMapping();
   const col=indices[c.column];
   setMessage(locationLabel(item,c.row)+' · '+item.table.columns[col]+'：'+(e instanceof Error?e.message:String(e))+(item.formulaNote?'。'+item.formulaNote+'。':''),true);
   focusCell(staging.querySelector(`[data-import-cell="${c.row}:${col}"]`));
  }else setMessage((e instanceof Error?e.message:String(e))+'。原表格未改动。',true);
 }
 function renderMapping(){
  const item=pending;if(!item)return;
  const input=item.table,columns=tables[active].columns;
  const title=make('div');title.className='studio-import-heading';
  const caption=make('div');caption.append(make('strong','确认导入列'),make('small',item.title+' · '+input.rows.length+' 条数据'));
  const actions=make('div');actions.className='studio-import-actions';
  const cancel=control('取消'),confirm=control('应用到图表');confirm.className='button primary';
  cancel.onclick=()=>{if(!book.hidden)book.value=acceptedSheet;setPending(null);changed(dirty);setMessage('已取消导入，原表格未改动。');render();chooser.focus();};
  title.append(caption,actions);actions.append(cancel,confirm);
  const controls=make('div');controls.className='studio-import-fields';
  const refreshPreview=()=>{
   const valid=indices.every(i=>i>=0)&&new Set(indices).size===indices.length;
   confirm.disabled=!valid;
   const table=make('table'),thead=make('thead'),tr=make('tr'),tbody=make('tbody');tr.append(make('th','原表位置'));
   for(const column of columns){const head=make('th',column);head.scope='col';tr.append(head);}
   thead.append(tr);table.append(thead,tbody);
   for(let row=pagePreview*5;row<Math.min(input.rows.length,(pagePreview+1)*5);row++){
    const line=make('tr'),number=make('th',locationLabel(item,row));number.scope='row';line.append(number);
    for(const [j,col] of indices.entries()){
     const td=make('td');
     if(col<0)td.textContent='—';
     else if(issue?.row===row&&issue.column===j){
      const field=make('input');field.value=input.rows[row][col];field.maxLength=4096;field.dataset.importCell=row+':'+col;
      field.setAttribute('aria-label',locationLabel(item,row)+' '+input.columns[col]);field.setAttribute('aria-invalid','true');
      field.oninput=()=>{input.rows[row][col]=field.value;field.removeAttribute('aria-invalid');};td.append(field);
     }else{td.textContent=input.rows[row][col]||'—';td.title=input.rows[row][col];}
     line.append(td);
    }
    tbody.append(line);
   }
   preview.replaceChildren(table);
   location.textContent='第 '+(pagePreview+1)+' / '+Math.ceil(input.rows.length/5)+' 页';
   back.disabled=pagePreview===0;forward.disabled=(pagePreview+1)*5>=input.rows.length;
  };
  const selects=columns.map((column,i)=>{
   const label=make('label'),select=make('select');
   select.setAttribute('aria-label',column+'的来源列');
   select.append(new Option('选择来源列',''),...input.columns.map((name,n)=>new Option(name,String(n))));
   select.value=indices[i]>=0?String(indices[i]):'';
   select.onchange=()=>{indices[i]=select.value===''?-1:Number(select.value);issue=null;syncSelects();refreshPreview();};
   label.append(make('span',column),select);controls.append(label);return select;
  });
  function syncSelects(){for(const [pos,select] of selects.entries())for(const option of select.options)option.disabled=option.value!==''&&indices.some((i,k)=>k!==pos&&i===Number(option.value));}
  const preview=make('div');preview.className='studio-import-preview studio-data-table-scroll';preview.style.setProperty('--studio-import-table-min',113+60*columns.length+'px');
  const pager=make('div');pager.className='studio-data-table-nav';const back=control('上 5 行'),forward=control('下 5 行'),location=make('span');
  back.onclick=()=>{pagePreview--;refreshPreview();};forward.onclick=()=>{pagePreview++;refreshPreview();};
  pager.append(back,location,forward);
  confirm.onclick=()=>{
   try{const ordered=mapAdvancedTable(input,columns,indices);check(ordered);adopt(ordered,pendingSheet);setMessage('已应用 '+item.title+'，更新预览后即可插入。'+(item.formulaNote?' '+item.formulaNote+'。':''));}
   catch(e){showImportIssue(e);}
  };
  staging.replaceChildren(title,controls,preview,pager);syncSelects();refreshPreview();
 }
 apply.onclick=()=>{try{stage({table:parseTable(paste.value),title:'粘贴数据'});}catch(e){setMessage(String(e)+'。原表格未改动。',true);}};
 append.onclick=()=>{const rows=tables[active].rows;rows.push(tables[active].columns.map(()=>''));page=Math.floor((rows.length-1)/limit);mark();render();wrap.querySelector<HTMLInputElement>('tbody tr:last-child input')?.focus();};
 reset.onclick=()=>{for(const [i,part] of plan.parts.entries())tables[i]={columns:[...part.columns],rows:part.rows.map(row=>[...row])};dirty=false;revision++;page=0;reset.hidden=true;changed(false);setMessage('已撤销未应用的数据修改。');render();};
 prev.onclick=()=>{page--;render();};next.onclick=()=>{page++;render();};
 template.onclick=async()=>{
  const columns=[...tables[active].columns],label=plan!.parts[active].title;
  const name=label+'导入模板.csv';
  template.disabled=true;
  try{
   const path=await window.qingyue.saveAsDialog(name);
   if(!path||!alive||!host.isConnected)return;
   if(!/\.csv$/i.test(path))throw Error('请使用 .csv 扩展名保存模板');
   const quote=(value:string)=>'"'+(/^[=+@-]/.test(value)?"'":'')+value.replaceAll('"','""')+'"';
   await window.qingyue.writeBinary({path,data:new TextEncoder().encode('\uFEFF'+columns.map(quote).join(',')+'\r\n')});
   if(alive)setMessage('已保存 CSV 表头模板。');
  }catch(e){if(alive)setMessage(String(e),true);}
  finally{if(alive)template.disabled=false;}
 };
 function readSheet(sheet:ExcelSheetData){
  const rows=xlsxChartRows(sheet);
  const rowNumbers=rows.flatMap((r,i)=>r.some(x=>String(x??'').trim())?[i+1]:[]).slice(1);
  return {table:tableFromRows(rows),title:sheet.name,rowNumbers,formulaNote:xlsxChartFormulaNote(sheet)};
 }
 book.onchange=()=>{
  const selected=book.value;revision++;
  if(!selected){acceptedSheet='';setPending(null);changed(dirty);render();return;}
  try{const item=readSheet(sheets[Number(selected)]);stage(item,selected);}
  catch(e){
   book.value=pendingSheet??acceptedSheet;
   setMessage((e instanceof Error?e.message:String(e))+'。原表格'+(acceptedSheet?'和工作表选择':'')+'未改动。',true);
  }
 };
 chooser.onclick=async()=>{
  if(chooser.disabled)return;
  const started=revision,current=()=>alive&&host.isConnected&&started===revision;chooser.disabled=true;
  try{
   const path=await (window.qingyue.openChartDataDialog?.()??window.qingyue.openDialog());
   if(!current()||!path)return;
   const f=await window.qingyue.statFile(path),ext=path.split('.').pop()?.toLowerCase();
   if(!current())return;
   if(!f.isFile||!['csv','tsv','json','xlsx'].includes(ext||''))throw Error('请选择 CSV、TSV、JSON 或 XLSX');
   if(ext==='xlsx'){
    if(f.size>20*1024*1024)throw Error('Excel 文件超过 20 MiB');
    const workbook=await window.qingyue.readXlsx(path);if(!current())return;
    const nextSheets=workbook.sheets;
    if(!nextSheets.length)throw Error('没有可读取的工作表');
    const single=nextSheets.length===1?readSheet(nextSheets[0]):null;
    sheets=nextSheets;acceptedSheet='';
    book.replaceChildren(new Option('选择工作表',''),...sheets.map((s,i)=>new Option(s.name,String(i))));
    book.hidden=sheets.length<2;
    if(single){stage(single);}
    else {if(pending){setPending(null);changed(dirty);render();}setMessage('请选择工作表，当前数据尚未替换。');}
   }else{
    if(f.size>MAX_SOURCE)throw Error('数据文件超过 1 MiB');
    const file=await window.qingyue.readFile(path);if(!current())return;
    const table=parseTable(file.content,ext);
    book.hidden=true;sheets=[];acceptedSheet='';stage({table,title:file.name});
   }
  }catch(e){if(current())setMessage(String(e)+'。原表格未改动。',true);}
  finally{if(alive)chooser.disabled=false;}
 };
 render();
 return {get dirty(){return dirty||!!pending;},commit:()=>{
  if(pending){staging.querySelector<HTMLSelectElement>('select')?.focus();throw Error('请先应用或取消导入列映射');}
  try{return plan.write(tables);}catch(e){
   const c=getIssue(e);
   if(c&&tables[c.part]?.rows[c.row]){
    active=c.part;issue=c;page=Math.floor(c.row/limit);render();
    [...tabs.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===active)));
    const label='数据第 '+(c.row+1)+' 行 · '+tables[active].columns[c.column]+'：'+(e instanceof Error?e.message:String(e));
    setMessage(label,true);focusCell(wrap.querySelector(`[data-advanced-cell="${c.row}:${c.column}"]`));throw Error(label);
   }
   throw e;
  }
 },dispose:()=>{alive=false;revision++;}};
}
