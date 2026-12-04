const test=require('node:test'),assert=require('node:assert/strict');
const {request,draft}=require('./studio-meeting-fixture.cjs');
test('the exact fictional meeting is routed to editing; broad meeting and reference-bearing requests are not special-cased',async()=>{
 const {routeStudioAiPrompt}=await import('../src/studio/ai-chat-intent.mjs');
 const {isStudioAiDemoMeeting}=await import('../electron/ai-meeting.mjs');
 assert.equal(routeStudioAiPrompt(request).kind,'edit');
 assert.equal(routeStudioAiPrompt('仅聊天：'+request).kind,'chat');
 assert.ok(isStudioAiDemoMeeting(request));
 for(const s of ['根据这份真实会议材料，'+request,'怎样制作会议纪要？','请根据当前文档生成柱状图、桑基图和流程图','不能模拟数据'])assert.equal(isStudioAiDemoMeeting(s),false,s);
});
test('validated text and native charts share the same simulated data and refuse markup or invalid rows',async()=>{
 const {renderDemoMeeting}=await import('../electron/ai-meeting.mjs');
 const {chartOption}=await import('../src/renderer/rich-spec.mjs');
 const {describeAiFlow}=await import('../src/studio/ai-flow.mjs');
 const bundle=renderDemoMeeting(draft);
 assert.match(bundle.markdown,/模拟会议纪要：人物、事项与数据仅用于演示/);
 assert.match(bundle.markdown,/52 工时/);
 assert.equal([...bundle.markdown.matchAll(/^~~~(?:echarts|mermaid)$/gm)].length,3);
 assert.equal(chartOption(bundle.barSource).series[0].type,'bar');
 const s=chartOption(bundle.sankeySource).series[0];
 assert.equal(s.type,'sankey');assert.deepEqual(s.links.map(x=>x.value),[12,12,24,24,16,16]);
 assert.ok(describeAiFlow(bundle.flow));
 for(const mutate of [v=>{v.title='<img src=x>';},v=>{v.topics[0].discussion='https://example.com';},v=>{v.steps[0]='开始"] --> X';},v=>{v.allocation[0].hours=-1;},v=>{v.allocation[0].team=v.allocation[1].team;},v=>{v.extra='不允许';}]){
  const next=structuredClone(draft);mutate(next);assert.throws(()=>renderDemoMeeting(next),/原文未改/);
 }
});

test('real user wording routes to Studio, adds a fixed code block and leaves informational queries in chat',async()=>{
 const {routeStudioAiPrompt}=await import('../src/studio/ai-chat-intent.mjs');
 const {renderDemoMeeting,isStudioAiDemoMeeting,STUDIO_MEETING_CODE_EXAMPLE}=await import('../electron/ai-meeting.mjs');
 const actual='帮我编写一个会议记录，内容由你自己决定，我只是测试你调用轻阅studio的能力，包含文字段落、柱形图、桑基图、流程图、代码块等内容';
 assert.equal(routeStudioAiPrompt(actual).kind,'edit');
 assert.equal(isStudioAiDemoMeeting(actual),true);
 assert.equal(routeStudioAiPrompt('如何'+actual).kind,'chat');
 assert.equal(routeStudioAiPrompt('只聊天：'+actual).kind,'chat');
 assert.equal(isStudioAiDemoMeeting('根据真实数据，'+actual),false);
 assert.ok(renderDemoMeeting(draft,actual).markdown.includes('~~~text\n'+STUDIO_MEETING_CODE_EXAMPLE+'\n~~~'));
 assert.ok(!renderDemoMeeting(draft,request).markdown.includes('~~~text'));
 assert.equal(routeStudioAiPrompt('帮我撰写会议纪要').kind,'edit');
});
