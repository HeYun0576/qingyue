// Print a compact acceptance receipt. No user documents, prompts, profile IDs or secrets.
'use strict';
const fs=require('node:fs'),hash=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const assert=require('node:assert/strict');
const labels={
 'chat-product-identity':'仅聊天：问产品名字','auto-product-identity':'自动判断：换种说法问身份',
 'compose-biography-empty':'空白文件：鲁迅、约三百字、生平时间线与评价',
 'compose-biography-append':'非空文件：追加人物小传并保留原稿',
 'compose-observatory':'不同题材：天文社三阶段和意义','compose-long-paragraph':'约二百五十字的一个自然段',
 'compose-flow-long-label':'两节点流程图、177 字原样标签','compose-rendered-timeline':'可编辑时间轴、184 字原样事件',
 'compose-timeline-literal-pipes':'时间标签和事件含中英文竖线，不被拆成多个事件'
};
const kinds=new Set(['append','insertFlowchart','insertTimeline','insertTemplate','insertExample','insertChartFromPrompt','insertCode','insertScene','insertLocalImage','replace','editComponent','editSvg','replaceCode','insertAfter','insertBefore','insertChart','changeChartType','layoutBlock','delete']);
const read=p=>{const bytes=fs.readFileSync(p);const report=JSON.parse(bytes.toString('utf8'));assert(report.finished&&Array.isArray(report.cases));return {report,checksum:hash(bytes)};};
function summarize(file,regression,earlier){
 const {report,checksum}=read(file),{report:existing,checksum:check2}=read(regression);
 assert.equal(report.cases.length,Object.keys(labels).length);assert.equal(new Set(report.cases.map(c=>c.id)).size,report.cases.length);
 const verified=(c)=>c.status==='pass'&&c.diskVerified&&c.calls.some(v=>v.phase==='edit'&&v.result==='edit'&&v.operations?.length);
 const lines=['# 轻阅studio · dev-203 实机验收','','连接模型：'+report.model+'。测试在隔离的 Studio 窗口里使用合成文档；不读取个人稿件。','','| 场景 | 实际结果 |','|---|---|'];
 for(const c of report.cases){
  assert(labels[c.id]);if(c.id==='compose-timeline-literal-pipes')assert(c.reparsed,'特殊标点必须在保存重开后保持原节点和事件数');let result;
  if(c.expected==='identity'){assert(c.status==='safe-no-write'&&c.diskVerified&&c.identityDisplayed&&c.calls.some(x=>x.identityVerified));result='模型回答和界面均为「轻阅studio」，保存核对未改文档';}
  else{assert(verified(c),c.id);if(['compose-flow-long-label','compose-rendered-timeline','compose-timeline-literal-pipes'].includes(c.id))assert(c.rendered,c.id);const ops=c.calls.flatMap(x=>x.operations||[]);assert(ops.every(x=>kinds.has(x)));result='已从磁盘核对；'+(c.rendered?'完整标签通过 SVG 显示核对；':'')+ops.join(' → ');}
  lines.push('| '+labels[c.id]+' | '+result+' |');
 }
 assert(existing.cases.length&&existing.cases.every(c=>verified(c)||c.status==='safe-no-write'&&c.diskVerified));lines.push('','另抽测 '+existing.cases.length+' 项已有文档操作/不写入对照，均符合预期：'+existing.cases.map(c=>c.id).join('、')+'。','',
 '旧 dev-202 对照：同一 OpenAI 连接下，普通正文和 Markdown 年表曾成功；明确要求长节点或可编辑时间轴时失败，两次均未出现部分写入。故不把每一次混合创作失败都归因于同一种模型输出。','',
 '原生实测记录 SHA-256：`'+checksum+'`；已有功能抽测：`'+check2+'`。','');
 if(earlier){
  const {report:prior,checksum:priorHash}=read(earlier);
  const f=prior.cases.find(c=>c.id==='compose-observatory'&&c.status==='fail'&&c.unchangedAfterFailure);
  assert(f?.calls.some(c=>c.syntheticPlan?.some(op=>op.type==='insertTimeline'&&op.events.some(e=>e.period.includes('｜')))));
  lines.push('前一轮候选：模型在时期里使用了全角竖线（例如“2016年｜组建”），旧字段序列化器拒绝整篇。已验证失败无部分写入，追加了竖线可逆保存与再编辑回归。该轮记录 SHA-256：`'+priorHash+'`。','');
 }
 return lines.join('\n');
}
if(require.main===module){const [a,b,dest,earlier]=process.argv.slice(2);const md=summarize(a,b,earlier);if(dest)fs.writeFileSync(dest,md,{encoding:'utf8',flag:'wx'});else process.stdout.write(md);}
module.exports={summarize};
