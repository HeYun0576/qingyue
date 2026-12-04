const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module');
const path=require('node:path');
const examples=require('../src/studio/rich-examples.json');
// Use the project's own Vite/esbuild engine in-memory, exercising the same
// TypeScript projector, point writers and JSON compiler as the renderer.
let component;
function editor(){
 if(component)return component;
 const esbuild=Module.createRequire(require.resolve('vite'))('esbuild');
 const out=esbuild.buildSync({entryPoints:[path.join(__dirname,'../src/studio/ai-components.ts')],bundle:true,format:'cjs',platform:'node',packages:'external',write:false,loader:{'.css':'empty'},logLevel:'silent'});
 const m=new Module('derived-edit-fixture',module);m.paths=module.paths;m._compile(out.outputFiles[0].text,__filename+'.memory.cjs');
 return component=m.exports;
}
const op=(id,value)=>({type:'set',id,field:'value',value});
test('waterfall response need only specify the raw increment from the real prompt; baseline and closing balance are written by the host',async()=>{
 const {fixtures}=await import('./studio-ai-real-fixtures.mjs'),{describeAiComponent,applyAiComponent}=editor();
 const f=fixtures.find(x=>x.id==='waterfall'),s=examples.find(x=>x.id==='echarts-14').source;
 const exposed=describeAiComponent('echarts',s);
 assert.equal(exposed.derived,'waterfall');
 const item=exposed.objects.find(x=>x.id==='s2-p2');
 assert.match(item.label,/增加.*新增 A/);
 assert.match(item.fields.find(k=>k.key==='value').label,/原始增加量.*本机自动重算/);
 for(const id of ['s1-p2','s4-p6','s2-p1','s4-p2'])assert(!exposed.objects.some(k=>k.id===id),id+' is derived/placeholder');
 const result=applyAiComponent('echarts',s,[op(item.id,35)],f.prompt);
 assert.equal(f.verify(f.markdown,f.markdown.replace(s,result.source)),true);
 assert.throws(()=>applyAiComponent('echarts',s,[op(item.id,35),op('s4-p6',135)],f.prompt+'期末 135'),/未提供|没有提供/);
 assert.throws(()=>applyAiComponent('echarts',s,[op(item.id,36)],f.prompt),/未在本轮/);
});
test('Pareto accepts the corrected input frequency from the original prompt, preserves order and refuses a model-supplied percentage',async()=>{
 const {fixtures}=await import('./studio-ai-real-fixtures.mjs'),{describeAiComponent,applyAiComponent}=editor();
 const f=fixtures.find(x=>x.id==='pareto'),s=examples.find(x=>x.id==='echarts-23').source,exposed=describeAiComponent('echarts',s);
 assert.equal(exposed.derived,'pareto');
 assert.match(exposed.objects.find(x=>x.id==='s1-p1').fields.find(k=>k.key==='value').label,/原始频数.*累积占比曲线/);
 assert(!exposed.objects.some(x=>x.id==='s2-p1'));
 const result=applyAiComponent('echarts',s,[op('s1-p1',44)],f.prompt);
 assert.equal(f.verify(f.markdown,f.markdown.replace(s,result.source)),true);
 assert.throws(()=>applyAiComponent('echarts',s,[op('s2-p1',41.5)],'数据改为41.5'),/没有提供/);
 const ordinary=JSON.parse(s);ordinary.series[1].name='实测累积占比参考线';
 const baseline=structuredClone(ordinary.series[1].data),raw=JSON.stringify(ordinary);
 assert.equal(describeAiComponent('echarts',raw).derived,undefined);
 assert.deepEqual(JSON.parse(applyAiComponent('echarts',raw,[op('s1-p1',44)],f.prompt).source).series[1].data,baseline,'a similarly named measured line is not auto-overwritten');
});
test('the two mind-map formats expose the actual path and explicit label slot for two identically named leaves',async()=>{
 const {describeAiExtra}=await import('../src/studio/ai-extra.mjs'),{describeAiMindMap}=await import('../src/studio/ai-mindmap.mjs');
 const mm=describeAiExtra(examples.find(x=>x.id==='mermaid-32').source).objects.find(x=>x.label.includes('阅读 / 数学公式'));
 assert.match(mm.fields.find(f=>f.key==='text').label,/显示名称/);
 const source={data:{text:'项目'},children:[{data:{text:'开发'},children:[{data:{text:'排期'}}]},{data:{text:'测试'},children:[{data:{text:'排期'}}]}]};
 const view=describeAiMindMap(source);
 assert(view.objects.find(x=>x.label.includes('开发 / 排期')).id!==view.objects.find(x=>x.label.includes('测试 / 排期')).id);
});
test('replays the real ordinal request and observed s1-p1 command, without authorizing location, formatting, or negated numbers',()=>{
 const s=examples.find(x=>x.id==='echarts-2').source,cmp=editor(),prompt='第二张柱状图里周一那根柱子请按 125 录入，别动周二。';
 const wanted=JSON.parse(s);wanted.series[0].data[0]=125;
 const go=(v,p)=>cmp.applyAiComponent('echarts',s,[op('s1-p1',String(v))],p);
 assert.deepEqual(JSON.parse(go(125,prompt).source),wanted);
 assert.throws(()=>go(2,prompt.replace('第二张','第 2 张')),/未在本轮/);
 assert.throws(()=>go(12,'请按 12 月份录入这条数据。'),/未在本轮/);
 assert.throws(()=>go(4,'数据请按 125 录入，别按 4 录入。'),/未在本轮/);
 assert.throws(()=>go(16,'字号按照 16 录入。'),/未改/);
});
