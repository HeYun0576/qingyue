import { createChart, createDashboard, createCalculator, parseTable, tableFromRows, MAX_SOURCE, type Table, type RichBlock, type CalculatorFields } from './studio-spec.mjs';
import { renderRichBlocks, disposeRichBlocks } from '../renderer/rich-renderer';
import './studio.css';

const chartSample='月份,流量\n一月,12\n二月,18\n三月,25\n四月,22';
const dashboardSample='名称,数值,单位,进度\n在线设备,132,台,\n利用率,68,%,68\n可用率,99.9,%,99.9';

export function mountStudioComposer(host:HTMLElement, options:{theme:()=>string;insert:(block:RichBlock)=>void}):()=>void {
  host.innerHTML = '<div class="studio-composer"><p class="studio-hint">可视化创建富 Markdown 组件。预览与 Lite 使用相同渲染器；插入后仍是普通 .md 源码。</p>'+
    '<div class="studio-layout"><section class="studio-controls">'+
    '<div class="studio-field"><label for="studio-kind">组件类型</label><select id="studio-kind"><option value="chart">数据图表</option><option value="dashboard">指标卡片</option><option value="calculator">交互计算器</option></select></div>'+
    '<div class="studio-field"><label for="studio-title">组件标题</label><input id="studio-title" maxlength="120" placeholder="可选"></div>'+
    '<div id="studio-data-section"><div class="studio-data-actions"><button class="button ghost" id="studio-import">导入 CSV / JSON / Excel</button><button class="button ghost" id="studio-sample">使用示例</button></div>'+
    '<p id="studio-import-status" class="studio-hint" role="status"></p><div class="studio-field" id="studio-sheet-field" hidden><label for="studio-sheet">Excel 工作表</label><select id="studio-sheet"></select></div>'+
    '<div class="studio-field"><label for="studio-format">数据格式</label><select id="studio-format"><option value="auto">自动识别</option><option value="csv">CSV</option><option value="tsv">TSV</option><option value="json">JSON</option></select></div>'+
    '<label for="studio-data">数据（第一行为表头，JSON 可使用对象数组）</label><textarea id="studio-data" rows="6" spellcheck="false"></textarea>'+
    '<button class="button ghost" id="studio-read-data">读取数据及字段</button><p id="studio-data-summary" class="studio-hint"></p><div id="studio-table" class="studio-table"></div></div>'+
    '<div id="studio-chart-section"><div class="studio-field"><label for="studio-chart-type">图表类型</label><select id="studio-chart-type"><option value="bar">柱状图</option><option value="line">折线图</option><option value="pie">饼图</option><option value="donut">环形图</option><option value="scatter">散点图</option></select></div>'+
    '<div class="studio-field"><label for="studio-category">分类 / X 轴</label><select id="studio-category"></select></div><div class="studio-field"><label for="studio-value">数值 / Y 轴</label><select id="studio-value"></select></div></div>'+
    '<div id="studio-dashboard-section" hidden><p class="studio-hint">按列顺序填写：指标名称、数值、可选单位、可选进度（0–100）。最多 24 项。</p></div>'+
    '<div id="studio-calculator-section" hidden>'+['a','b'].map((id,i)=>'<fieldset><legend>输入 '+(i+1)+'</legend><div class="studio-input-grid">'+
      '<label>名称<input id="studio-'+id+'-label" value="'+(i===0?'并发用户数':'单用户带宽')+'"></label>'+
      '<label>单位<input id="studio-'+id+'-unit" value="'+(i===0?'人':'Mbps')+'"></label>'+
      '<label>最小值<input type="number" id="studio-'+id+'-min" value="'+(i===0?'100':'1')+'"></label>'+
      '<label>最大值<input type="number" id="studio-'+id+'-max" value="'+(i===0?'2000':'20')+'"></label>'+
      '<label>初始值<input type="number" id="studio-'+id+'-value" value="'+(i===0?'500':'8')+'"></label>'+
      '<label>步长<input type="number" id="studio-'+id+'-step" value="'+(i===0?'100':'1')+'"></label></div></fieldset>').join('')+
    '<div class="studio-field"><label for="studio-op">运算</label><select id="studio-op"><option value="*">输入 1 × 输入 2</option><option value="+">输入 1 + 输入 2</option><option value="-">输入 1 − 输入 2</option><option value="/">输入 1 ÷ 输入 2</option><option value="min">最小值</option><option value="max">最大值</option></select></div>'+
    '<div class="studio-input-grid"><label>结果名称<input id="studio-output-label" value="带宽需求"></label><label>单位<input id="studio-output-unit" value="Mbps"></label><label>小数位数<input type="number" id="studio-decimals" min="0" max="6" value="2"></label></div></div>'+
    '</section><section class="studio-preview-section"><h3>阅读效果预览</h3><div id="studio-preview" aria-live="polite" class="studio-preview"></div></section></div>'+
    '<p id="studio-status" role="status" class="studio-status"></p><div class="modal-actions"><button class="button ghost" id="studio-preview-button">生成预览</button><button class="button primary" id="studio-insert-button" disabled>插入文档末尾</button></div></div>';
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>host.querySelector<T>('#studio-'+id)!;
  const val=(id:string)=>el<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>(id).value;
  const set=(id:string,value:string)=>{el<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>(id).value=value;};
  const status=el('status'), preview=el('preview'), insert=el<HTMLButtonElement>('insert-button');
  let revision=0, disposed=false, current:RichBlock|null=null, root:HTMLElement|null=null;
  let excel:ExcelSheetData[]=[];
  let fields:string[]=[];
  const report=(message:string,error=false)=>{status.textContent=message;status.classList.toggle('error',error);};
  const clear=()=>{revision++;current=null;insert.disabled=true;if(root){disposeRichBlocks(root);root=null;}preview.replaceChildren();};
  const invalidate=()=>{clear();report('参数已更新，请重新生成预览。');};
  const resetExcel=()=>{excel=[];el('sheet-field').hidden=true;el('import-status').textContent='';};
  function setFields(table:Table) {
    const old=[val('category'),val('value')];
    if(fields.length!==table.columns.length||fields.some((v,i)=>v!==table.columns[i])){
      for(const id of ['category','value']){
        const select=el<HTMLSelectElement>(id);select.replaceChildren(...table.columns.map((name,i)=>new Option(name,String(i))));
      }
      set('category','0');set('value',table.columns.length>1?'1':'0');
      fields=[...table.columns];
    }else{set('category',old[0]);set('value',old[1]);}
    const grid=document.createElement('table'),head=document.createElement('thead'),body=document.createElement('tbody');
    function appendRow(parent:HTMLElement,row:string[],header=false){
      const tr=document.createElement('tr');
      for(const value of row){const td=document.createElement(header?'th':'td');td.textContent=value;tr.append(td);}
      parent.append(tr);
    }
    appendRow(head,table.columns,true);table.rows.slice(0,8).forEach(row=>appendRow(body,row));grid.append(head,body);
    el('table').replaceChildren(grid);el('data-summary').textContent=table.rows.length+' 行 × '+table.columns.length+' 列，预览前 8 行';
  }
  function readData(){const table=parseTable(val('data'),val('format'));setFields(table);return table;}
  function refreshKind(){
    const kind=val('kind');
    el('data-section').hidden=kind==='calculator';el('chart-section').hidden=kind!=='chart';el('dashboard-section').hidden=kind!=='dashboard';el('calculator-section').hidden=kind!=='calculator';
    invalidate();
  }
  function calculatorInput(id:string):CalculatorFields {
    return {label:val(id+'-label'),unit:val(id+'-unit'),min:val(id+'-min'),max:val(id+'-max'),value:val(id+'-value'),step:val(id+'-step')};
  }
  function build():RichBlock {
    const title=val('title').trim(),kind=val('kind');
    if(kind==='calculator')return createCalculator({title,inputs:[calculatorInput('a'),calculatorInput('b')],op:val('op'),label:val('output-label'),unit:val('output-unit'),decimals:val('decimals')});
    const table=readData();
    return kind==='dashboard'?createDashboard(table,title):createChart(table,{title,type:val('chart-type'),category:Number(val('category')),value:Number(val('value'))});
  }
  function fillSheet(index:number){
    const sheet=excel[index];if(!sheet)throw new Error('工作表不存在');
    const table=tableFromRows(sheet.rows.map(row=>row.map(cell=>cell.value)));
    set('data',JSON.stringify([table.columns,...table.rows]));set('format','json');setFields(table);
    el('import-status').textContent=sheet.name+(sheet.truncated?'（已达到原 Excel 读取上限，仅导入已加载数据）':'（已导入）');
  }
  el('kind').addEventListener('change',refreshKind);
  for(const input of host.querySelectorAll<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>('input,textarea,select')){
    if(input.id==='studio-kind'||input.id==='studio-sheet')continue;
    input.addEventListener('input',()=>{if(input.id==='studio-data'||input.id==='studio-format'){el('table').replaceChildren();el('data-summary').textContent='请重新读取数据。';}invalidate();});
  }
  el('sample').addEventListener('click',()=>{resetExcel();set('data',val('kind')==='dashboard'?dashboardSample:chartSample);set('format','csv');invalidate();try{readData();}catch(error){report(String(error),true);}});
  el('read-data').addEventListener('click',()=>{invalidate();try{readData();report('数据已读取，请设置组件并生成预览。');}catch(error){report(String(error),true);}});
  el('sheet').addEventListener('change',()=>{invalidate();try{fillSheet(Number(val('sheet')));}catch(error){report(String(error),true);}});
  el('import').addEventListener('click',async()=>{
    const button=el<HTMLButtonElement>('import');button.disabled=true;const started=revision;
    try{
      const path=await window.qingyue.openDialog();if(!path||disposed||started!==revision)return;
      const stat=await window.qingyue.statFile(path);if(disposed||started!==revision)return;
      const ext=path.toLowerCase().split('.').pop();
      if(!stat.isFile||!['csv','tsv','json','xlsx'].includes(ext||''))throw new Error('请选择 CSV、TSV、JSON 或 XLSX 文件');
      if(ext==='xlsx'){
        if(stat.size>20*1024*1024)throw new Error('Excel 文件超过 20 MiB');
        const workbook=await window.qingyue.readXlsx(path);if(disposed||started!==revision)return;
        resetExcel();excel=workbook.sheets;
        const select=el<HTMLSelectElement>('sheet');select.replaceChildren(...excel.map((sheet,i)=>new Option(sheet.name,String(i))));el('sheet-field').hidden=excel.length<2;
        invalidate();fillSheet(0);
      }else{
        if(stat.size>MAX_SOURCE)throw new Error('数据文本超过 1 MiB');
        const file=await window.qingyue.readFile(path);if(disposed||started!==revision)return;
        const table=parseTable(file.content,ext);resetExcel();set('data',file.content);set('format',ext!);invalidate();setFields(table);el('import-status').textContent=file.name+'（已导入）';
      }
      report('数据已导入，请生成预览。');
    }catch(error){if(!disposed&&started===revision)report(String(error),true);else if(!disposed)report(String(error),true);}
    finally{button.disabled=false;}
  });
  el('preview-button').addEventListener('click',async()=>{
    clear();const started=revision;
    try{
      const block=build();const target=document.createElement('div');target.className='markdown-body studio-rendered';
      const pre=document.createElement('pre'),code=document.createElement('code');code.className='language-'+block.kind;code.textContent=block.source;pre.append(code);target.append(pre);preview.append(target);root=target;
      report('正在渲染…');await renderRichBlocks(target,options.theme());
      if(disposed||started!==revision||root!==target){disposeRichBlocks(target);return;}
      const error=target.querySelector('.qy-rich-error');if(error)throw new Error(error.textContent||'渲染失败');
      current=block;insert.disabled=false;report('预览成功。插入后可由 Lite 打开和交互。');
    }catch(error){if(!disposed&&started===revision)report(String(error),true);}
  });
  insert.addEventListener('click',()=>{if(!current)return;try{options.insert(current);}catch(error){report(String(error),true);}});
  set('data',chartSample);set('format','csv');readData();report('选择组件并生成预览。');
  return ()=>{disposed=true;clear();};
}
