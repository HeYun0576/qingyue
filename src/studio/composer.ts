import { createChart, createDashboard, createAdvancedCalculator, parseTable, tableFromRows, createExistingBlock, simpleChartTable, replaceSimpleChartData, MAX_SOURCE, type Table, type RichBlock, type AdvancedInput, type AdvancedOutput, type EditableComponent } from './studio-spec.mjs';
import { renderRichBlocks, disposeRichBlocks } from '../renderer/rich-renderer';
import './studio.css';
import {ADVANCED_CHARTS,TOPOLOGY_SAMPLE,createAdvancedChart,createTopology,topologyTables} from './advanced-charts.mjs';

const chartSample='月份,流量,去年同期\n一月,12,10\n二月,18,13\n三月,25,20\n四月,22,19';
const dashboardSample='名称,数值,单位,进度\n在线设备,132,台,\n利用率,68,%,68\n可用率,99.9,%,99.9';

export function mountStudioComposer(host:HTMLElement, options:{theme:()=>string;components:EditableComponent[];initialLine?:number;initialChart?:string;contextual?:boolean;registerExit?:(guard:()=>('clean'|'dirty'|'busy'))=>void;canvas?:{scroll:HTMLElement;document:HTMLElement;docked:()=>boolean;locate:(line:number)=>HTMLElement|null};insert:(block:RichBlock,target?:EditableComponent)=>void;close?:()=>void}):()=>void {
  host.innerHTML = '<div class="studio-composer"><div class="studio-composer-context"><div><strong>当前文档 · 富组件编辑</strong><span>草稿预览会同步显示在文档画布中的实际位置；确认后再写入 Markdown。</span></div><button type="button" class="button ghost" id="studio-return-document">返回文档</button></div><p class="studio-hint">可视化创建富 Markdown 组件。插入后仍是标准 Markdown 源码，可在 Lite 中继续阅读和交互。</p>'+
    '<div class="studio-layout"><aside class="studio-library"><h3><i class="codicon codicon-library"></i> 组件库</h3><input class="studio-library-search" id="studio-library-query" type="search" placeholder="查找图表或组件" aria-label="查找图表或组件"><div class="studio-library-actions"><button type="button" data-new-kind="chart">＋ 数据图表</button><button type="button" data-new-kind="special">＋ 高级图形</button><button type="button" data-new-kind="graph">＋ 关系拓扑</button><button type="button" data-new-kind="dashboard">＋ 指标卡片</button><button type="button" data-new-kind="calculator">＋ 交互计算器</button></div><div class="studio-chart-gallery" id="studio-chart-gallery" aria-label="选择图表类型"><button type="button" data-studio-chart="bar" title="柱状图" aria-pressed="false"><svg viewBox="0 0 30 30" aria-hidden="true"><path d="M5 21V12h5v9 M13 21V5h5v16 M21 21V9h5v12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg><span>柱状图</span></button><button type="button" data-studio-chart="line" title="折线图" aria-pressed="false"><svg viewBox="0 0 30 30" aria-hidden="true"><path d="M3 20L10 12L17 16L26 5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg><span>折线图</span></button><button type="button" data-studio-chart="area" title="面积图" aria-pressed="false"><svg viewBox="0 0 30 30" aria-hidden="true"><path d="M3 20L10 12L17 16L26 5L26 21H3Z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg><span>面积图</span></button><button type="button" data-studio-chart="pie" title="饼图" aria-pressed="false"><svg viewBox="0 0 30 30" aria-hidden="true"><path d="M15 3A12 12 0 1 0 27 15H15Z M18 2V12H28A10 10 0 0 0 18 2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg><span>饼图</span></button><button type="button" data-studio-chart="donut" title="环形图" aria-pressed="false"><svg viewBox="0 0 30 30" aria-hidden="true"><path d="M15 3a12 12 0 1 0 0 24a12 12 0 1 0 0-24 M15 9a6 6 0 1 0 0 12a6 6 0 1 0 0-12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg><span>环形图</span></button><button type="button" data-studio-chart="scatter" title="散点图" aria-pressed="false"><svg viewBox="0 0 30 30" aria-hidden="true"><path d="M5 20h1M10 14h1M15 18h1M19 8h1M26 5h1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg><span>散点图</span></button><button type="button" data-studio-chart="combo" title="柱线组合" aria-pressed="false"><svg viewBox="0 0 30 30" aria-hidden="true"><path d="M4 23V13h5v10 M13 23V9h5v14 M22 23V15h5v8 M3 9l8-4 8 3 8-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg><span>柱线组合</span></button></div><h3>当前文档组件</h3><div id="studio-components" class="studio-component-list"></div><label class="studio-compact-existing">已有组件<select id="studio-existing-select" aria-label="选择已有组件"><option value="">新建组件</option></select></label><p class="studio-hint">选择已有组件可在原位置更新；复杂配置不会被自动简化。</p></aside><section class="studio-controls"><h3><i class="codicon codicon-settings"></i> 数据与属性</h3><div id="studio-new-section">'+
    '<div class="studio-field"><label for="studio-kind">组件类型</label><select id="studio-kind"><option value="chart">数据图表</option><option value="special">高级图形</option><option value="graph">关系拓扑</option><option value="dashboard">指标卡片</option><option value="calculator">交互计算器</option></select></div>'+
    '<div class="studio-field"><label for="studio-title">组件标题</label><input id="studio-title" maxlength="120" placeholder="可选"></div>'+
    '<div id="studio-special-section" hidden><div class="studio-field"><label for="studio-special-type">高级图形</label><select id="studio-special-type"></select></div><p id="studio-special-hint" class="studio-hint"></p><p class="studio-hint">按提示准备列顺序，也可导入 Excel/CSV/JSON 后选择“使用示例”了解结构。示例会替换当前数据。</p></div>'+
    '<div id="studio-graph-section" hidden><div class="studio-field"><label for="studio-graph-layout">拓扑布局</label><select id="studio-graph-layout"><option value="force">力导向</option><option value="circular">环形</option></select></div><label for="studio-graph-nodes">节点表 · ID、名称、大小（可选 8–80）</label><textarea id="studio-graph-nodes" rows="7" spellcheck="false"></textarea><label for="studio-graph-links">连线表 · 来源 ID、去向 ID、数值（可选）</label><textarea id="studio-graph-links" rows="6" spellcheck="false"></textarea><p class="studio-hint">支持粘贴 Excel/TSV、CSV、JSON 二维表。最多 500 节点、1000 连线；连线表留空可生成独立节点。</p><button class="button ghost" id="studio-graph-sample">加载拓扑示例</button></div>'+
    '<div id="studio-data-section"><div class="studio-data-actions"><button class="button ghost" id="studio-import">导入 CSV / JSON / Excel</button><button class="button ghost" id="studio-sample">使用示例</button></div>'+
    '<p id="studio-import-status" class="studio-hint" role="status"></p><div class="studio-field" id="studio-sheet-field" hidden><label for="studio-sheet">Excel 工作表</label><select id="studio-sheet"></select></div>'+
    '<div class="studio-field"><label for="studio-format">数据格式</label><select id="studio-format"><option value="auto">自动识别</option><option value="csv">CSV</option><option value="tsv">TSV</option><option value="json">JSON</option></select></div>'+
    '<label for="studio-data">数据（第一行为表头，JSON 可使用对象数组）</label><textarea id="studio-data" rows="6" spellcheck="false"></textarea>'+
    '<button class="button ghost" id="studio-read-data">读取数据及字段</button><p id="studio-data-summary" class="studio-hint"></p><div id="studio-table" class="studio-table"></div></div>'+
    '<div id="studio-chart-section"><div class="studio-field"><label for="studio-chart-type">图表类型</label><select id="studio-chart-type"><option value="bar">柱状图</option><option value="line">折线图</option><option value="pie">饼图</option><option value="donut">环形图</option><option value="scatter">散点图</option><option value="area">面积图</option><option value="combo">柱线组合图（同量纲）</option></select></div>'+
    '<div class="studio-field"><label for="studio-category">分类 / X 轴</label><select id="studio-category"></select></div><div class="studio-field"><label for="studio-value">首个数值系列</label><select id="studio-value"></select></div><label for="studio-extra-values">附加系列（Ctrl 多选，最多共 8 个）</label><select id="studio-extra-values" multiple size="3"></select><details><summary>数据筛选、排序和聚合</summary><div class="studio-field"><label for="studio-filter">筛选列</label><select id="studio-filter"></select></div><div class="studio-input-grid"><label>筛选方式<select id="studio-filter-mode"><option value="contains">包含</option><option value="equals">等于</option></select></label><label>筛选内容<input id="studio-filter-query"></label></div><div class="studio-field"><label for="studio-sort">按首个系列排序</label><select id="studio-sort"><option value="none">原顺序</option><option value="asc">升序</option><option value="desc">降序</option></select></div><div class="studio-field"><label for="studio-aggregate">同类数据聚合</label><select id="studio-aggregate"><option value="none">不聚合</option><option value="sum">求和</option><option value="average">平均</option><option value="min">最小</option><option value="max">最大</option></select></div></details><details><summary>样式设置</summary><label>系列颜色（逗号分隔 #RRGGBB）<input id="studio-colors" placeholder="#3370ff,#0d9488"></label><div class="studio-checks"><label><input id="studio-legend" type="checkbox" checked>显示图例</label><label><input id="studio-stack" type="checkbox">柱状图堆叠</label><label><input id="studio-smooth" type="checkbox">折线平滑</label></div></details></div>'+
    '<div id="studio-dashboard-section" hidden><p class="studio-hint">按列顺序填写：指标名称、数值、可选单位、可选进度（0–100）。最多 24 项。</p></div>'+
    '<div id="studio-calculator-section" hidden><p class="studio-hint">支持最多 12 个输入及结果。用参数 ID 编写四则公式、括号、min(a,b)、max(a,b)；不会执行代码。</p><div id="studio-advanced-inputs"></div><button class="button ghost" id="studio-add-input">＋ 输入参数</button><div id="studio-advanced-outputs"></div><button class="button ghost" id="studio-add-output">＋ 计算结果</button><p class="studio-hint">除数为零等运行时无效结果显示为 —，请合理设置参数范围。</p></div>'+
    '</div><div id="studio-edit-section" hidden><p id="studio-edit-label" class="studio-hint"></p><div class="studio-field"><label for="studio-edit-title">标题</label><input id="studio-edit-title" maxlength="120"></div><div id="studio-edit-chart-style" hidden><label>颜色（逗号分隔 #RRGGBB）<input id="studio-edit-colors"></label><div class="studio-field"><label for="studio-edit-legend">图例</label><select id="studio-edit-legend"><option value="keep">保持原配置</option><option value="show">显示</option><option value="hide">隐藏</option></select></div></div><button class="button ghost" id="studio-apply-properties">应用属性到配置</button><div id="studio-edit-table-section" hidden><label for="studio-edit-table">数据表（JSON 二维表 / TSV / CSV，可粘贴数据，保留列名）</label><textarea id="studio-edit-table" rows="7" spellcheck="false"></textarea><button class="button ghost" id="studio-apply-data">应用数据到配置</button></div><div id="studio-edit-graph-section" hidden><div class="studio-field"><label for="studio-edit-graph-layout">拓扑布局</label><select id="studio-edit-graph-layout"><option value="force">力导向</option><option value="circular">环形</option></select></div><label for="studio-edit-graph-nodes">节点表</label><textarea id="studio-edit-graph-nodes" rows="7" spellcheck="false"></textarea><label for="studio-edit-graph-links">连线表（可留空）</label><textarea id="studio-edit-graph-links" rows="6" spellcheck="false"></textarea><button class="button ghost" id="studio-apply-graph">应用节点及连线到配置</button><p class="studio-hint">仅对可完整转换的简式 graph 启用；复杂拓扑继续使用完整配置编辑。</p></div><details open><summary>完整组件配置（保留高级属性）</summary><textarea id="studio-edit-source" rows="14" spellcheck="false" aria-label="组件配置 JSON"></textarea></details><p class="studio-hint">应用属性或数据后重新预览，确认更新才写入文档。</p></div></section><section class="studio-preview-section"><div class="studio-panel-heading"><h3><i class="codicon codicon-preview"></i> 效果预览</h3><span class="studio-panel-tag">与 Lite 同源</span></div><div id="studio-preview" aria-live="polite" class="studio-preview"><div class="studio-preview-placeholder"><i class="codicon codicon-graph" aria-hidden="true"></i><strong>在这里预览你的作品</strong><p>选择组件，导入或填写数据，然后生成预览。</p></div></div><section id="studio-style-presets" class="studio-style-presets"><h3>图表样式</h3><div class="studio-palette-list"><button type="button" data-studio-palette="#3267dc,#77a4ed,#18a999" title="现代简洁"><span aria-hidden="true"><i style="background:#3267dc"></i><i style="background:#77a4ed"></i><i style="background:#18a999"></i></span><small>现代简洁</small></button><button type="button" data-studio-palette="#244886,#647b9d,#b98a54" title="商务清晰"><span aria-hidden="true"><i style="background:#244886"></i><i style="background:#647b9d"></i><i style="background:#b98a54"></i></span><small>商务清晰</small></button><button type="button" data-studio-palette="#7167c9,#a896e6,#58a89d" title="柔和色彩"><span aria-hidden="true"><i style="background:#7167c9"></i><i style="background:#a896e6"></i><i style="background:#58a89d"></i></span><small>柔和色彩</small></button><button type="button" data-studio-palette="#2563eb,#e58b39,#0d9488" title="对比强调"><span aria-hidden="true"><i style="background:#2563eb"></i><i style="background:#e58b39"></i><i style="background:#0d9488"></i></span><small>对比强调</small></button></div></section></section></div>'+
    '<p id="studio-status" role="status" class="studio-status"></p><div class="modal-actions"><button class="button ghost" id="studio-preview-button">生成预览</button><button class="button primary" id="studio-insert-button" disabled>插入文档末尾</button></div></div>';
  if(options.contextual){
    host.querySelector<HTMLElement>('.studio-library')!.hidden=true;
    host.querySelector<HTMLElement>('#studio-kind')!.closest<HTMLElement>('.studio-field')!.hidden=true;
    const cancel=document.createElement('button');cancel.type='button';cancel.className='button ghost';cancel.textContent='取消';cancel.addEventListener('click',()=>options.close?.());
    host.querySelector('#studio-preview-button')!.before(cancel);
  }
  let canvasDraft:HTMLElement|null=null;
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>(host.querySelector<T>('#studio-'+id)||canvasDraft?.querySelector<T>('#studio-'+id))!;
  const val=(id:string)=>el<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>(id).value;
  const set=(id:string,value:string)=>{el<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>(id).value=value;};
  const status=el('status'), preview=el('preview'), insert=el<HTMLButtonElement>('insert-button');
  let revision=0, disposed=false, current:RichBlock|null=null, root:HTMLElement|null=null;
  let excel:ExcelSheetData[]=[];
  let fields:string[]=[];let target:EditableComponent|undefined;
  // One preview instance: wide layout moves the actual rendering into the
  // document canvas; compact layout returns it to the same workbench.
  // The temporary host never participates in Markdown source serialization.
  const panel=preview.closest<HTMLElement>('.studio-preview-section')!;
  const anchor=document.createComment('component-preview-home');panel.before(anchor);
  const palette=el('style-presets'),paletteAnchor=document.createComment('component-style-home');palette.before(paletteAnchor);
  const heading=panel.querySelector('h3')!,tag=panel.querySelector('.studio-panel-tag')!;
  const originalHeading=heading.innerHTML,originalTag=tag.textContent||'';
  const properties=host.querySelector<HTMLElement>('.studio-layout>.studio-controls')!;
  let original:HTMLElement|null=null,originalHidden=false,portalFrame=0;
  const showOriginal=()=>{if(original){original.hidden=originalHidden;delete original.dataset.studioDraftHidden;}original=null;};
  function restoreCanvas(){
    showOriginal();anchor.after(panel);paletteAnchor.after(palette);canvasDraft?.remove();canvasDraft=null;
    heading.innerHTML=originalHeading;tag.textContent=originalTag;
  }
  function syncCanvas(reveal=false){
    if(disposed)return;
    if(!options.canvas?.docked()){if(canvasDraft)restoreCanvas();return;}
    const desired=target?options.canvas.locate(target.startLine):null;
    if(original!==desired){showOriginal();original=desired;if(original){originalHidden=original.hidden;original.hidden=true;original.dataset.studioDraftHidden='true';}}
    if(!canvasDraft){
      canvasDraft=document.createElement('section');canvasDraft.className='studio-canvas-draft qy-rich-export';canvasDraft.setAttribute('aria-label','未应用的组件草稿预览');
      canvasDraft.append(panel);properties.append(palette);
      heading.textContent='组件草稿预览';tag.textContent='未应用 · 不改动原文';
    }
    if(original){if(original.nextElementSibling!==canvasDraft)original.after(canvasDraft);}
    else if(canvasDraft.parentElement!==options.canvas.scroll)options.canvas.scroll.append(canvasDraft);
    if(reveal){
      if(portalFrame)cancelAnimationFrame(portalFrame);
      portalFrame=requestAnimationFrame(()=>{portalFrame=0;if(canvasDraft?.isConnected)canvasDraft.scrollIntoView({block:'center',behavior:'auto'});});
    }
  }
  const resized=()=>requestAnimationFrame(()=>syncCanvas(false));
  window.addEventListener('resize',resized);
  const observer=options.canvas?new MutationObserver(()=>{if(options.canvas?.docked()&&(!canvasDraft?.isConnected||target&&(!original||!original.isConnected)))syncCanvas(false);}):null;
  if(options.canvas)observer?.observe(options.canvas.document,{childList:true});
  const componentList=el('components'),existingSelect=el<HTMLSelectElement>('existing-select');
  el<HTMLSelectElement>('special-type').replaceChildren(...ADVANCED_CHARTS.map(p=>new Option(p.name,p.id)));
  const specialPreset=()=>ADVANCED_CHARTS.find(p=>p.id===val('special-type'))||ADVANCED_CHARTS[0];
  const updateSpecialHint=()=>{el('special-hint').textContent=specialPreset().hint;};
  updateSpecialHint();set('graph-nodes',TOPOLOGY_SAMPLE.nodes);set('graph-links',TOPOLOGY_SAMPLE.links);
  const report=(message:string,error=false)=>{status.textContent=message;status.classList.toggle('error',error);};
  const placeholder=preview.firstElementChild!.cloneNode(true);
  const clear=()=>{revision++;current=null;insert.disabled=true;if(root){disposeRichBlocks(root);root=null;}preview.replaceChildren();if(!disposed)preview.append(placeholder.cloneNode(true));};
  let changed=false,initialized=false,previewTimer=0,dataCustomized=false;
  const queuePreview=()=>{window.clearTimeout(previewTimer);if(initialized&&!disposed&&!target)previewTimer=window.setTimeout(()=>{if(!disposed)el<HTMLButtonElement>('preview-button').click();},450);};
  const invalidate=()=>{if(initialized)changed=true;clear();report(target?'参数已更新，请重新生成预览。':'参数已更新，正在准备预览…');queuePreview();};
  options.registerExit?.(()=>changed?'dirty':'clean');
  const resetExcel=()=>{excel=[];el('sheet-field').hidden=true;el('import-status').textContent='';};
  function setFields(table:Table) {
    const old=[val('category'),val('value')];
    if(fields.length!==table.columns.length||fields.some((v,i)=>v!==table.columns[i])){
      for(const id of ['category','value','extra-values','filter']){
        const select=el<HTMLSelectElement>(id);select.replaceChildren(...table.columns.map((name,i)=>new Option(name,String(i))));
      }
      set('category','0');set('value',table.columns.length>1?'1':'0');
      const filter=el<HTMLSelectElement>('filter');filter.prepend(new Option('不筛选',''));filter.value='';
      for(const option of el<HTMLSelectElement>('extra-values').options)option.selected=false;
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
  const scatterSample='X,数值\n1,12\n2,18\n3,25\n4,22';
  function loadSampleForKind(){
    const kind=val('kind');
    const sample=kind==='dashboard'?dashboardSample:kind==='special'?specialPreset().sample:val('chart-type')==='scatter'?scatterSample:chartSample;
    resetExcel();set('data',sample);set('format','csv');dataCustomized=false;
    try{setFields(parseTable(sample,'csv'));}catch(error){report('示例数据加载失败：'+String(error),true);}
  }
  function refreshKind(){
    const kind=val('kind');
    syncGallery();
    el('data-section').hidden=kind==='calculator'||kind==='graph';el('chart-section').hidden=kind!=='chart';el('dashboard-section').hidden=kind!=='dashboard';el('calculator-section').hidden=kind!=='calculator';el('special-section').hidden=kind!=='special';el('graph-section').hidden=kind!=='graph';
    if(!dataCustomized&&['chart','special','dashboard'].includes(kind))loadSampleForKind();
    invalidate();
  }
  const inputHost=el('advanced-inputs'),outputHost=el('advanced-outputs');
  function addCalculatorRow(kind:'input'|'output',defaults:Record<string,string>={}){
    const container=kind==='input'?inputHost:outputHost;
    if(container.children.length>=12){report('最多 12 项',true);return;}
    const fieldset=document.createElement('fieldset');fieldset.className='studio-calculator-row';
    const legend=document.createElement('legend');legend.textContent=kind==='input'?'输入参数':'计算结果';fieldset.append(legend);
    const grid=document.createElement('div');grid.className='studio-input-grid';fieldset.append(grid);
    const fields=kind==='input'?[['id','参数 ID','text'],['label','名称','text'],['unit','单位','text'],['min','最小值','number'],['max','最大值','number'],['value','初始值','number'],['step','步长','number']]:[['label','结果名称','text'],['unit','单位','text'],['decimals','小数位数','number'],['formula','计算公式','text']];
    const used=[...inputHost.querySelectorAll<HTMLInputElement>('[data-field="id"]')].map(i=>i.value);
    const nextId='abcdefghijkl'.split('').find(id=>!used.includes(id))||'x';
    const base:Record<string,string>=kind==='input'?{id:nextId,label:'参数 '+nextId,unit:'',min:'0',max:'100',value:'10',step:'1'}:{label:'计算结果',unit:'',decimals:'2',formula:used[0]||'0'};
    for(const [id,label,type] of fields){
      const wrapper=document.createElement('label');wrapper.textContent=label;
      const field=document.createElement('input');field.type=type;field.dataset.field=id;field.value=defaults[id]??base[id]??'';field.setAttribute('aria-label',label);
      if(type==='number')field.step='any';
      if(id==='formula'){field.maxLength=256;wrapper.classList.add('studio-formula-field');}
      field.addEventListener('input',invalidate);wrapper.append(field);grid.append(wrapper);
    }
    const remove=document.createElement('button');remove.type='button';remove.className='button ghost';remove.textContent='删除此项';remove.addEventListener('click',()=>{fieldset.remove();invalidate();});fieldset.append(remove);
    container.append(fieldset);invalidate();
  }
  function calculatorRows<T>(container:HTMLElement):T[]{
    return [...container.querySelectorAll<HTMLElement>('.studio-calculator-row')].map(row=>Object.fromEntries([...row.querySelectorAll<HTMLInputElement>('[data-field]')].map(input=>[input.dataset.field!,input.value])) as T);
  }
  el('add-input').addEventListener('click',()=>addCalculatorRow('input'));
  el('add-output').addEventListener('click',()=>addCalculatorRow('output'));
  addCalculatorRow('input',{id:'a',label:'并发用户数',unit:'人',min:'100',max:'2000',value:'500',step:'100'});
  addCalculatorRow('input',{id:'b',label:'单用户带宽',unit:'Mbps',min:'1',max:'20',value:'8',step:'1'});
  addCalculatorRow('output',{label:'带宽需求',unit:'Mbps',decimals:'2',formula:'a*b'});
  function build():RichBlock {
    if(target)return createExistingBlock(target.kind,val('edit-source'));
    const title=val('title').trim(),kind=val('kind');
    if(kind==='calculator')return createAdvancedCalculator({title,inputs:calculatorRows<AdvancedInput>(inputHost),outputs:calculatorRows<AdvancedOutput>(outputHost)});
    if(kind==='graph')return createTopology({title,layout:val('graph-layout'),nodes:val('graph-nodes'),links:val('graph-links')});
    const table=readData();
    if(kind==='special')return createAdvancedChart(table,{type:val('special-type'),title});
    const first=Number(val('value')),extra=[...el<HTMLSelectElement>('extra-values').selectedOptions].map(option=>Number(option.value));
    const values=[first,...extra.filter(i=>i!==first)];const filter=val('filter');
    return kind==='dashboard'?createDashboard(table,title):createChart(table,{title,type:val('chart-type'),category:Number(val('category')),value:first,values,filter:filter===''?undefined:{column:Number(filter),mode:val('filter-mode'),query:val('filter-query')},aggregate:val('aggregate'),sort:val('sort'),legend:el<HTMLInputElement>('legend').checked,colors:val('colors').split(',').map(v=>v.trim()).filter(Boolean),stack:el<HTMLInputElement>('stack').checked,smooth:el<HTMLInputElement>('smooth').checked});
  }
  function fillSheet(index:number){
    const sheet=excel[index];if(!sheet)throw new Error('工作表不存在');
    const table=tableFromRows(sheet.rows.map(row=>row.map(cell=>cell.value)));
    dataCustomized=true;set('data',JSON.stringify([table.columns,...table.rows]));set('format','json');setFields(table);
    el('import-status').textContent=sheet.name+(sheet.truncated?'（已达到原 Excel 读取上限，仅导入已加载数据）':'（已导入）');
  }

  function maySwitch(){return !changed||window.confirm('当前组件还有未应用的修改，是否放弃草稿并切换组件？');}
  function newKind(kind:string){
    if(!maySwitch())return false;
    target=undefined;el('new-section').hidden=false;el('edit-section').hidden=true;
    set('kind',kind);insert.textContent='插入到文档';refreshKind();
    componentList.querySelectorAll('button').forEach(b=>b.classList.remove('active'));existingSelect.value='';changed=false;syncCanvas(true);return true;
  }
  function syncExistingFields(){
    if(!target)return;
    el('edit-chart-style').hidden=true;el('edit-table-section').hidden=true;el('edit-graph-section').hidden=true;
    try{
      const data=JSON.parse(val('edit-source'));
      set('edit-title',typeof data.title==='string'?data.title:typeof data.title?.text==='string'?data.title.text:'');
      const chart=target.kind==='echarts'||target.kind==='graph'&&!Array.isArray(data.nodes);
      el('edit-chart-style').hidden=!chart;set('edit-colors',Array.isArray(data.color)&&data.color.every((v:unknown)=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v))?data.color.join(','):'');set('edit-legend','keep');
      const table=target.kind==='echarts'?simpleChartTable(val('edit-source')):null;
      if(table){el('edit-table-section').hidden=false;set('edit-table',JSON.stringify([table.columns,...table.rows],null,2));}
      const graph=target.kind==='graph'?topologyTables(val('edit-source')):null;
      if(graph){el('edit-graph-section').hidden=false;set('edit-graph-layout',graph.layout);set('edit-graph-nodes',graph.nodes);set('edit-graph-links',graph.links);}
    }catch{set('edit-title','');set('edit-colors','');set('edit-legend','keep');}
  }
  function chooseExisting(component:EditableComponent){
    if(target===component)return;
    window.clearTimeout(previewTimer);
    if(!maySwitch()){existingSelect.value=target?String(target.startLine):'';return;}
    target=component;el('new-section').hidden=true;el('edit-section').hidden=false;existingSelect.value=String(component.startLine);syncGallery();
    el('edit-label').textContent=component.label+' · 第 '+component.startLine+'–'+component.endLine+' 行';
    set('edit-source',component.source);syncExistingFields();insert.textContent='更新原位置';
    componentList.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.classList.toggle('active',Number(b.dataset.line)===component.startLine));
    invalidate();changed=false;syncCanvas(true);
    if(initialized){window.clearTimeout(previewTimer);previewTimer=window.setTimeout(()=>{if(!disposed)el<HTMLButtonElement>('preview-button').click();},180);}
  }
  for(const component of options.components){
    const button=document.createElement('button');button.type='button';button.dataset.line=String(component.startLine);
    const strong=document.createElement('strong'),small=document.createElement('span');strong.textContent=component.label;small.textContent=component.kind+' · 第 '+component.startLine+' 行';button.append(strong,small);
    button.addEventListener('click',()=>chooseExisting(component));componentList.append(button);
  }
  for(const component of options.components)existingSelect.append(new Option(component.label+' · 第 '+component.startLine+' 行',String(component.startLine)));
  existingSelect.addEventListener('change',()=>{const choice=options.components.find(item=>String(item.startLine)===existingSelect.value);if(choice)chooseExisting(choice);else if(!newKind(val('kind')))existingSelect.value=target?String(target.startLine):'';});
  if(!options.components.length)componentList.textContent='当前文档暂无可编辑富组件';
  function syncGallery(){
    const kind=val('kind'),chart=val('chart-type');
    host.querySelectorAll<HTMLButtonElement>('[data-new-kind]').forEach(b=>{const active=!target&&b.dataset.newKind===kind;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
    host.querySelectorAll<HTMLButtonElement>('[data-studio-chart]').forEach(b=>b.setAttribute('aria-pressed',String(!target&&kind==='chart'&&b.dataset.studioChart===chart)));
    el('style-presets').hidden=!!target||kind!=='chart';
  }
  host.querySelectorAll<HTMLButtonElement>('[data-new-kind]').forEach(button=>button.addEventListener('click',()=>newKind(button.dataset.newKind!)));
  host.querySelectorAll<HTMLButtonElement>('[data-studio-chart]').forEach(button=>button.addEventListener('click',()=>{
    if((target||val('kind')!=='chart')&&!newKind('chart'))return;
    set('chart-type',button.dataset.studioChart!);syncGallery();invalidate();el<HTMLButtonElement>('preview-button').click();
  }));
  host.querySelectorAll<HTMLButtonElement>('[data-studio-palette]').forEach(button=>button.addEventListener('click',()=>{
    set('colors',button.dataset.studioPalette!);host.querySelectorAll('[data-studio-palette]').forEach(b=>b.classList.toggle('active',b===button));invalidate();el<HTMLButtonElement>('preview-button').click();
  }));
  el('chart-type').addEventListener('change',syncGallery);
  el('library-query').addEventListener('input',()=>{
    const q=val('library-query').trim().toLowerCase();
    host.querySelectorAll<HTMLButtonElement>('.studio-library-actions button,[data-studio-chart]').forEach(b=>b.hidden=!!q&&!((b.textContent||'').toLowerCase().includes(q)));
  });
  el('apply-properties').addEventListener('click',()=>{
    if(!target)return;
    try{
      const current=JSON.parse(val('edit-source')), chart=target.kind==='echarts'||target.kind==='graph'&&!Array.isArray(current.nodes);
      const existingTitle=typeof current.title==='string'?current.title:typeof current.title?.text==='string'?current.title.text:'';
      const edits:{title?:string;colors?:string[];legend?:boolean}={};
      if(val('edit-title')!==existingTitle)edits.title=val('edit-title');
      if(chart){
        const colors=val('edit-colors').split(',').map(v=>v.trim()).filter(Boolean);
        const previous=Array.isArray(current.color)&&current.color.every((v:unknown)=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v))?current.color:[];
        if(colors.join(',')!==previous.join(','))edits.colors=colors;
        if(val('edit-legend')!=='keep')edits.legend=val('edit-legend')==='show';
      }
      const block=createExistingBlock(target.kind,val('edit-source'),edits);set('edit-source',block.source);syncExistingFields();invalidate();report('属性已应用，请预览。');
    }catch(error){report(String(error),true);}
  });
  el('apply-data').addEventListener('click',()=>{
    if(target?.kind!=='echarts')return;
    try{const block=replaceSimpleChartData(val('edit-source'),parseTable(val('edit-table')));set('edit-source',block.source);syncExistingFields();invalidate();report('数据已应用，原系列样式保留。');}
    catch(error){report(String(error),true);}
  });

  el('apply-graph').addEventListener('click',()=>{
    if(target?.kind!=='graph')return;
    try{const original=topologyTables(val('edit-source'));if(!original)throw Error('复杂拓扑不能转换为节点表');const block=createTopology({title:val('edit-title')||original.title,layout:val('edit-graph-layout'),nodes:val('edit-graph-nodes'),links:val('edit-graph-links')});set('edit-source',block.source);syncExistingFields();invalidate();report('节点与连线已应用，请预览后更新。');}catch(error){report(String(error),true);}
  });
  el('graph-sample').addEventListener('click',()=>{set('graph-nodes',TOPOLOGY_SAMPLE.nodes);set('graph-links',TOPOLOGY_SAMPLE.links);invalidate();});
  el('special-type').addEventListener('change',()=>{updateSpecialHint();if(!dataCustomized&&val('kind')==='special')loadSampleForKind();invalidate();});
  el('kind').addEventListener('change',refreshKind);
  for(const input of host.querySelectorAll<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>('input,textarea,select')){
    if(input.id==='studio-kind'||input.id==='studio-sheet'||input.id==='studio-library-query'||input.id==='studio-existing-select')continue;
    input.addEventListener('input',()=>{if(input.id==='studio-data'||input.id==='studio-format'){dataCustomized=true;el('table').replaceChildren();el('data-summary').textContent='请重新读取数据。';}if(input.id==='studio-edit-source')syncExistingFields();invalidate();});
  }
  el('sample').addEventListener('click',()=>{loadSampleForKind();invalidate();try{readData();report('已载入与当前组件类型匹配的示例数据。');}catch(error){report(String(error),true);}});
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
        const table=parseTable(file.content,ext);resetExcel();dataCustomized=true;set('data',file.content);set('format',ext!);invalidate();setFields(table);el('import-status').textContent=file.name+'（已导入）';
      }
      report('数据已导入，请生成预览。');
    }catch(error){if(!disposed&&started===revision)report(String(error),true);}
    finally{button.disabled=false;}
  });
  el('preview-button').addEventListener('click',async()=>{
    window.clearTimeout(previewTimer);clear();const started=revision;
    try{
      const block=build();preview.replaceChildren();const target=document.createElement('div');target.className='markdown-body studio-rendered';
      const pre=document.createElement('pre'),code=document.createElement('code');code.className='language-'+block.kind;code.textContent=block.source;pre.append(code);target.append(pre);preview.append(target);root=target;
      report('正在渲染…');await renderRichBlocks(target,options.theme(),preview);
      if(disposed||started!==revision||root!==target){disposeRichBlocks(target);return;}
      const error=target.querySelector('.qy-rich-error');if(error)throw new Error(error.textContent||'渲染失败');
      current=block;insert.disabled=false;report('预览成功。插入后可由 Lite 打开和交互。');
    }catch(error){if(!disposed&&started===revision)report(String(error),true);}
  });
  el('return-document').addEventListener('click',()=>options.close?.());
  insert.addEventListener('click',()=>{if(!current)return;try{options.insert(current,target);}catch(error){report(String(error),true);}});
  set('data',chartSample);set('format','csv');readData();
  const initial=options.components.find(c=>c.startLine===options.initialLine);if(initial)chooseExisting(initial);else {if(options.initialChart){set('chart-type',options.initialChart);loadSampleForKind();insert.textContent='插入到此处';}syncGallery();report('已载入示例数据，可替换为自己的数据并生成预览。');}
  initialized=true;changed=false;
  syncCanvas(true);if(!target)queuePreview();else previewTimer=window.setTimeout(()=>{if(!disposed)el<HTMLButtonElement>('preview-button').click();},180);
  return ()=>{disposed=true;window.clearTimeout(previewTimer);window.removeEventListener('resize',resized);observer?.disconnect();if(portalFrame)cancelAnimationFrame(portalFrame);restoreCanvas();clear();};
}
