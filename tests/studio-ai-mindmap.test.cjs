const test=require('node:test');
const assert=require('node:assert/strict');
const MarkdownIt=require('markdown-it');
const parse=s=>new MarkdownIt().parse(s,{});
const fixture=async()=>{
 const [ai,scenes,spec]=await Promise.all(['ai-operations','scenes','studio-spec'].map(name=>import('../src/studio/'+name+'.mjs')));
 const source={layout:'mindMap',data:{text:'中心'},children:[{data:{text:'一组'},children:[{data:{text:'同名'}}]},{data:{text:'二组'},children:[{data:{text:'同名'}}]}]};
 const make=id=>scenes.encodeScene('mindmap','qy-studio-scene-'+id.repeat(32),source,spec.mindMapSnapshot(source).markdown).snippet;
 const a=make('a'),b=make('b'),sourceDoc='开头\n\n'+a+'\n\n'+b+'\n\n尾段';
 const [first,target]=scenes.sceneBindings(sourceDoc,parse(sourceDoc));
 const ctx=ai.buildStudioAiContext(sourceDoc,parse,{line:target.startLine,scope:'current'});
 return {ai,scenes,sourceDoc,first,target,ctx};
};
test('native mindmap snapshot and source remain consistent after editing, neighboring identical mindmap is unchanged',async()=>{
 const {ai,scenes,sourceDoc,first,target,ctx}=await fixture();
 const block=ctx.provider.blocks[0];
 assert.equal(block.component.kind,'mindmap');
 assert.match(block.component.objects.find(x=>x.id==='n5').label,/中心\/2\/1/);
 assert(!JSON.stringify(ctx.provider).includes('qy-studio-scene-v1'));
 const commands=[{type:'set',id:'n5',field:'label',value:'第二组的原件'},
  {type:'set',id:'layout',field:'value',value:'fishbone'},
  {type:'addChild',id:'new1',parent:'n2',label:'待验证'},
  {type:'moveNode',id:'new1',parent:'n4'},
  {type:'set',id:'n5',field:'color',value:'#a34757'}];
 const raw={kind:'edit',summary:'原位调整导图',operations:[{type:'editComponent',target:block.id,commands}]};
 const next=ai.applyStudioAiPlan(sourceDoc,parse,ctx,raw,[1]);
 const [a,b]=scenes.sceneBindings(next.source,parse(next.source));
 assert.equal(a.original,first.original);assert.equal(b.id,target.id);
 assert.equal(b.source.layout,'fishbone');
 assert.equal(b.source.children[0].children[0].data.text,'同名');
 assert.deepEqual(b.source.children[1].children.map(x=>x.data.text),['第二组的原件','待验证']);
 assert.equal(b.source.children[1].children[0].data.color,'#a34757');
 assert.throws(()=>ai.applyStudioAiPlan(sourceDoc,parse,ctx,raw,[target.startLine]),/书签|批注/);
});
test('native mindmap refuses cycles, branch deletion and foreign targets without a rewrite',async()=>{
 const {ai,sourceDoc,ctx}=await fixture();
 const [block]=ctx.provider.blocks;
 const apply=(target,command)=>ai.applyStudioAiPlan(sourceDoc,parse,ctx,{kind:'edit',summary:'错误测试',operations:[{type:'editComponent',target,commands:[command]}]});
 assert.throws(()=>apply(block.id,{type:'moveNode',id:'n4',parent:'n5'}),/自身/);
 assert.throws(()=>apply(block.id,{type:'removeNode',id:'n4'}),/末级/);
 assert.throws(()=>apply('b1',{type:'removeNode',id:'n5'}),/授权/);
});
