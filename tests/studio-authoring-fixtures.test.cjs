'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {catalog}=require('../scripts/studio-live-catalog.cjs');
const {fixtures,identityCallProof}=require('./studio-authoring-fixtures.cjs');
test('authoring group is explicit and reports failures without accepting a partial save',async()=>{
 assert.deepEqual((await catalog('authoring')).map(f=>f.id),fixtures.map(f=>f.id));
 await assert.rejects(catalog('unknown-group'));
 for(const f of fixtures.filter(x=>x.expected!=='identity')){assert.equal(f.checkAtomicFailure,true);assert.throws(()=>f.verify(f.markdown,f.markdown));}
});
test('identity checks the assistant answer itself for literal product casing and excludes parser persona',()=>{
 const f=fixtures.find(x=>x.expected==='identity');assert(!f.prompt.includes('轻阅studio'));assert(f.answerOk('我是轻阅studio。'));
 for(const v of ['轻阅 Studio','轻阅Studio','我是轻阅studio的意图解析器',f.prompt])assert(!f.answerOk(v));
});
test('auto identity can use prompt-only intent or chat; neither mode may disclose or edit the document',()=>{
 const intent={phase:'intent',result:'chat',identityVerified:true},chat={phase:'chat',result:'text',identityVerified:true};
 for(const calls of [[intent],[chat],[{phase:'intent',result:'clarify'},chat]])assert(identityCallProof('auto',calls));
 assert(!identityCallProof('chat',[intent]));assert(identityCallProof('chat',[chat]));
 assert(!identityCallProof('auto',[intent,{phase:'edit',result:'answer',identityVerified:true}]));
 assert(!identityCallProof('auto',[{phase:'intent',result:'chat',identityVerified:false}]));
});
test('disk rubric insists on a biography, timeline and preserved original, not merely a label or a list',()=>{
 const fx=fixtures.find(f=>f.id==='compose-biography-append');
 const prose='鲁迅是中国现代文学作家，他以小说刻画普通人的境遇，在杂文中追问社会问题，让读者反思习以为常的生活。'.repeat(4);
 const chronology='\n\n## 时间线\n\n- 1881 年：生于绍兴。\n- 1918 年：发表《狂人日记》。\n- 1936 年：在上海逝世。';
 assert(fx.verify(fx.markdown,fx.markdown+'\n'+prose+chronology));
 assert.throws(()=>fx.verify(fx.markdown,prose+chronology));
 assert.throws(()=>fx.verify(fx.markdown,fx.markdown+chronology));
 assert.throws(()=>fx.verify(fx.markdown,fx.markdown+prose));
});
test('long paragraph is independently verified against previous single-line limit',()=>{
 const fx=fixtures.find(f=>f.id==='compose-long-paragraph');
 const prose='欢迎每一位邻居来到社区图书角，希望你们在这里安静阅读、借阅喜爱的书籍，也愿意与身旁的人分享读书时的新发现。'.repeat(4);
 assert(fx.verify('',prose));assert.throws(()=>fx.verify('',prose.slice(0,160)));assert.throws(()=>fx.verify('',prose+'\n\n另一个段落'));
});
test('long label must be a connected node, not prose, truncated data, or a detached node',()=>{
 const f=fixtures.find(x=>x.id==='compose-flow-long-label'),label=f.renderedLabel;
 const text=(a,edge)=>'~~~mermaid\nflowchart TD\n A["'+a+'"]\n B["完成交班"]\n '+edge+'\n~~~';
 assert(label.length>160&&label.includes('《'));assert(f.verify('',text(label,'A --> B')));
 assert.throws(()=>f.verify('',text(label.slice(0,160),'A --> B')));
 assert.throws(()=>f.verify('',text(label,'B --> A')));
 assert.throws(()=>f.verify('','第一个节点：'+label));
});
test('only an explicit editable timeline requires a native timeline or render check',()=>{
 const fx=fixtures.find(f=>f.id==='compose-rendered-timeline'),bio=fixtures.find(f=>f.id==='compose-biography-empty');
 assert.equal(bio.renderedLabels,undefined);
 assert(fx.renderedLabels.includes('扩建观测台'));
 const last=fx.renderedLabels.at(-1);assert(last.length>160&&last.includes('“'));
 const sample='~~~mermaid\ntimeline\n 2016年 : 筹建社团\n 2020年 : 扩建观测台\n 2024年 : '+last+'\n~~~';
 assert(fx.verify(fx.markdown,fx.markdown+'\n'+sample));
 assert.throws(()=>fx.verify(fx.markdown,fx.markdown+'\n'+sample.replace('timeline','flowchart')));
 assert.throws(()=>fx.verify(fx.markdown,fx.markdown+'\n'+sample.replace('2020年','2023年')));
});
test('literal-pipe chronology accepts equivalent Mermaid entities, not split or width-normalised labels',()=>{
 const f=fixtures.find(x=>x.id==='compose-timeline-literal-pipes');
 const a=f.markdown+'\n~~~mermaid\ntimeline\n 2016年｜组建 : 招募#124;培训志愿者\n 2020年#124;扩建 : 整理#65372;归档观测资料\n~~~';
 assert(f.verify(f.markdown,a));assert(f.renderedLabels.includes('招募|培训志愿者'));
 assert.throws(()=>f.verify(f.markdown,a.replace('招募#124;培训','招募 : 培训')));
 assert.throws(()=>f.verify(f.markdown,a.replace('组建','筹建')));
 assert.throws(()=>f.verify(f.markdown,a.replace('整理#65372;','整理|')));
});
