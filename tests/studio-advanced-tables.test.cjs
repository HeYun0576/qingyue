const test=require('node:test'),assert=require('node:assert/strict');
const {advancedTablePlan,matchAdvancedTable}=require('../src/studio/advanced-tables.mjs');
const {chartOption,calculatorSpec}=require('../src/renderer/rich-spec.mjs');
const gallery=require('../src/studio/rich-examples.json');
const plan=id=>{const x=gallery.find(v=>v.id===id);return advancedTablePlan(x.kind,x.source)};
const copy=x=>structuredClone(x);
test('all 28 data-backed cases expose valid round-trip tables without breaking charts or rewriting visual styles',()=>{
 let n=0;
 for(const x of gallery){
  const p=advancedTablePlan(x.kind,x.source);
  if(['svg','mermaid'].includes(x.kind)){assert.equal(p,null);continue;}
  assert.ok(p,x.title);n++;
  const result=JSON.parse(p.write(p.parts)),source=JSON.parse(x.source);
  assert.deepEqual(result.title,source.title,x.title);
  if(x.kind==='echarts'){assert.deepEqual(result.color,source.color,x.title);assert.deepEqual(result.grid,source.grid,x.title);assert.ok(chartOption(JSON.stringify(result)));}
 }
 assert.equal(n,28);
});
test('unsafe ambiguity and malformed rows fail without mutating any chart draft',()=>{
 const p=plan('echarts-13'),data=copy(p.parts),other=copy(data);
 data[0].rows[0][3]='-99';assert.throws(()=>p.write(data),/从小到大/);
 assert.deepEqual(p.parts,other);
 assert.throws(()=>matchAdvancedTable({columns:['A','a'],rows:[[1,2]]},['A','B']),/重复/);
 assert.deepEqual(matchAdvancedTable({columns:[' B ','Ａ'],rows:[['2','1']]},['A','B']).rows,[['1','2']]);
});
test('derived quantities remain consistent: Pareto recalculates and waterfall rejects unbalanced totals',()=>{
 const p=plan('echarts-23'),table=copy(p.parts);
 table[0].rows[2][1]='90';const f=JSON.parse(p.write(table));
 assert.equal(f.series[0].data[0],90);assert.equal(f.series[1].data.at(-1),100);
 const w=plan('echarts-14'),wf=copy(w.parts);wf[0].rows[1][1]='80';assert.throws(()=>w.write(wf),/期末须等于/);
});
test('hierarchy, links and simulator invariants survive table import',()=>{
 const h=plan('echarts-19'),hier=copy(h.parts);hier[0].rows.shift();assert.throws(()=>h.write(hier),/缺少父级/);
 const g=plan('graph-24'),net=copy(g.parts);net[0].rows.shift();assert.throws(()=>g.write(net),/不存在/);
 const c=plan('qingyue-ui-39'),data=copy(c.parts);data[0].rows[0][5]='42';assert.throws(()=>c.write(data),/对齐/);
 const malformed={inputs:[{id:'x',min:1,max:5,value:2,step:2}],outputs:[{label:'result',expr:{var:'x'}}]};
 assert.throws(()=>calculatorSpec(JSON.stringify(malformed)),/对齐/);
});
test('column review suggests safe names, never guesses ambiguous headings, and can ignore unrelated columns',()=>{
 const {suggestAdvancedColumns,mapAdvancedTable}=require('../src/studio/advanced-tables.mjs');
 const columns=['备注','Q3','Q1','机房','Q2','max','min'];
 const table={columns,rows:[['保留','60','30','A','45','80','5']]};
 const expected=['类别','最小值','下四分位','中位数','上四分位','最大值'];
 assert.deepEqual(suggestAdvancedColumns(columns,expected),[-1,6,2,4,1,5]);
 assert.deepEqual(mapAdvancedTable(table,expected,[3,6,2,4,1,5]).rows,[['A','5','30','45','60','80']]);
 assert.deepEqual(suggestAdvancedColumns(['min','minimum'],['最小值']),[-1]);
 assert.deepEqual(suggestAdvancedColumns(['min','最小值'],['最小值']),[1]);
 assert.throws(()=>mapAdvancedTable(table,expected,[3,6,2,4,1,1]),/重复/);
 assert.throws(()=>mapAdvancedTable(table,expected,[3,6,2,4,1,-1]),/选择来源列/);
 assert.deepEqual(table.rows[0],['保留','60','30','A','45','80','5']);
});
test('advanced validation identifies the exact editable data row and column',()=>{
 const p=plan('echarts-13'),t=copy(p.parts);
 for(let i=0;i<50;i++)t[0].rows.push(['补充 '+i,'1','2','3','4','5']);
 t[0].rows[50][3]='不明';
 assert.throws(()=>p.write(t),e=>e.cell?.part===0&&e.cell?.row===50&&e.cell?.column===3&&/中位数/.test(e.message));
 t[0].rows[50][3]='1';
 assert.throws(()=>p.write(t),e=>e.cell?.row===50&&e.cell?.column===3&&/从小到大/.test(e.message));
});
