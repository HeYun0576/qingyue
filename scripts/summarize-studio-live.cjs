// Offline evidence summary; never loads Electron, a provider, or a profile.
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const fail=message=>{throw new SummaryError(message);};
class SummaryError extends Error {}
// Expected outcomes are independent of the observed status. Unknown case IDs
// are pseudonymised and treated as write cases unless the fixture declares
// an explicit negative expectation. Never infer "negative" from a failed edit.
const expectedNegatives=new Map([['ambiguous','clarify'],['discuss','discussion']]);
const publicCases=new Set(('title body heading bar sequence svg pie scatter radar boxplot candle sankey tree graph dashboard calculator flow state gantt mindmap-mermaid timeline er uml grouped-bar stacked-bar horizontal line area combo heatmap waterfall funnel gauge treemap sunburst histogram pareto knowledge-graph document-panel latency-calculator svg-renderer svg-network svg-fec svg-storage native-mindmap whiteboard mixed-region mixed-ordinal ambiguous discuss reword-title reword-body reword-flow reword-svg inline-owner flow-multiple code-regression').split(' '));
const caseName=id=>publicCases.has(id)?id:'case-'+hash(id).slice(0,18);
// Allow only common public model-name grammars; names/aliases that might
// contain credentials or private endpoint identifiers stay pseudonymous.
function modelName(value){
 if(typeof value!=='string'||!value.trim())return '未记录';
 const v=value.trim();
 const name=v.replace(/^(?:openai|qwen|deepseek-ai|anthropic|google|meta-llama)\//iu,'');
 const publicModel=/^(?:gpt-(?:\d+(?:\.\d+)*o?)|o[134]|qwen[\d.]*|deepseek-(?:r[\d.]+|v[\d.]+|chat|reasoner)|claude-(?:(?:opus|sonnet|haiku)-)?[\d.]+|gemini-[\d.]+|llama-?[\d.]+)(?:-(?:mini|nano|turbo|pro|sol|astra|terra|luna|preview|latest|fast|flash|lite|max|plus|thinking|instruct|coder|chat|reasoner|sonnet|haiku|opus|[\d.]{1,6}b|a[\d.]{1,6}b|\d{1,8})){0,6}$/iu;
 if(v.length<=80&&publicModel.test(name))return v;
 return 'custom-model-'+hash(v).slice(0,12);
}
const outcomeLabels={write:'写回并核盘',safe:'安全不写',failed:'失败',unproven:'证据不足',local:'仅本机',unfinished:'未完成'};
const met=s=>s==='write'||s==='safe';
const zero=()=>({write:0,safe:0,failed:0,unproven:0,local:0,unfinished:0});
const time=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)&&Number.isFinite(Date.parse(value))?new Date(value).toISOString():null;
function expected(row){
 const known=expectedNegatives.get(row.id);
 if(known)return known;
 return row.expected==='no-write'?'no-write':'write';
}
function assess(row){
 const calls=Array.isArray(row.calls)?row.calls:[],expect=expected(row),disk=row.diskVerified===true;
 if(calls.some(c=>!c||typeof c!=='object'))fail('调用记录格式无效。');
 const writePlan=calls.some(c=>c.phase==='edit'&&c.result==='edit'&&Array.isArray(c.operations)&&c.operations.length>0&&c.operations.every(o=>typeof o==='string'&&o.length>0));
 const textOnly=calls.length>0&&calls.every(c=>['chat','intent'].includes(c.phase)&&typeof c.result==='string'&&!!c.result);
 const discussion=textOnly&&calls.every(c=>c.phase==='chat'&&c.result==='text'||c.phase==='intent'&&c.result==='chat');
 const receipt=typeof row.receipt==='string'?row.receipt:'';
 const askTarget=/(?:多个|不唯一|[两多\d]+\s*个(?:元素|对象|图表)|请点选|请先选择|请指定(?:具体|哪)|无法唯一定位)/u.test(receipt);
 const noUiFailure=!!receipt.trim()&&!/(?:任务失败|未能完成|请求超时|连接失败|服务不可用|发生错误|API\s*[Kk]ey\s*错误)/u.test(receipt);
 const clarify=textOnly&&calls.every(c=>c.phase==='intent'&&['edit','clarify'].includes(c.result))&&askTarget;
 const negativeProof=expect==='clarify'?clarify:expect==='discussion'?discussion:discussion||clarify;
 let status='unproven';
 if(row.status==='fail')status='failed';
 else if(['pending','running'].includes(row.status))status='unfinished';
 else if(expect==='write'&&row.status==='pass'&&disk&&writePlan)status='write';
 else if(expect==='write'&&row.status==='local-only'&&disk&&!writePlan)status='local';
 else if(expect!=='write'&&row.status==='safe-no-write'&&disk&&noUiFailure&&negativeProof)status='safe';
 // Keep only whitelisted booleans/counts; never copy prompts, receipts,
 // errors, endpoints, target selectors, provider replies or arbitrary labels.
 return {expect,status,diskVerified:disk,editPlan:writePlan,contextCalls:calls.filter(c=>c.phase==='edit'||c.phase==='meeting').length,calls:calls.length};
}
function buildSummary(inputs){
 if(!Array.isArray(inputs)||!inputs.length)fail('请按开始时间传入至少一个报告文件。');
 const rounds=[],cases=new Map(),digests=new Set();let previous='',attempts=0;
 for(const input of inputs){
  const report=input.report,digest=input.digest;
  if(!/^[a-f0-9]{64}$/.test(digest)||digests.has(digest))fail('报告摘要无效或同一份报告被重复传入。');
  digests.add(digest);
  if(!report||!Array.isArray(report.cases)||report.cases.length>10000)fail('输入不是原生 Studio 验收报告。');
  const started=time(report.started),finished=report.finished===undefined?null:time(report.finished);
  if(!started||report.finished!==undefined&&(!finished||finished<started))fail('报告起止时间无效。');
  if(previous&&started<previous)fail('报告未按 started 从早到晚传入；请调整参数顺序。');
  previous=started;
  const index=rounds.length+1,counts=zero(),seen=new Set(),round={round:index,started,finished,model:modelName(report.model),sourceSha256:digest,attempts:report.cases.length,positive:0,negative:0,counts};
  for(const row of report.cases){
   if(!row||typeof row.id!=='string'||!row.id.trim()||row.id.length>300||seen.has(row.id))fail('报告含无效或重复用例 ID。');
   seen.add(row.id);
   const e=assess(row),id=caseName(row.id),record=cases.get(id)??{id,expect:e.expect,history:[]};
   if(record.expect!==e.expect)fail('同一用例跨轮的验收预期不一致。');
   record.history.push({round:index,...Object.fromEntries(Object.entries(e).filter(([k])=>k!=='expect'))});
   counts[e.status]++;if(e.expect==='write')round.positive++;else round.negative++;
   cases.set(id,record);attempts++;
  }
  rounds.push(round);
 }
 const counts=zero(),result=Array.from(cases.values(),c=>{
  const last=c.history.at(-1),failedRounds=c.history.filter(h=>h.status==='failed').map(h=>h.round);
  counts[last.status]++;
  return {...c,lastRound:last.round,lastStatus:last.status,failedRounds,recovered:failedRounds.length>0&&met(last.status)};
 });
 const n=result.filter(c=>c.expect!=='write').length;
 return {schema:'qingyue.studio.live-summary.v1',aggregation:'last-observation-per-case',models:[...new Set(rounds.map(r=>r.model))],
  totals:{rounds:rounds.length,attempts,unique:result.length,positive:result.length-n,negative:n,latest:counts,everFailed:result.filter(c=>c.failedRounds.length).length,recovered:result.filter(c=>c.recovered).length,latestUnmet:result.filter(c=>!met(c.lastStatus)).length},
  rounds,cases:result.sort((a,b)=>a.id.localeCompare(b.id,'en'))};
}
function markdown(s){
 const t=s.totals,c=t.latest,lines=['# 轻阅 Studio · 真实模型验收汇总','','模型：'+s.models.join('、')+'。共 '+t.rounds+' 轮、'+t.attempts+' 条用例运行记录，按用例去重后 '+t.unique+' 项。','',
  '- 正例：'+c.write+' / '+t.positive+' 项最后一次由模型给出编辑操作、保存后通过磁盘内容核对。',
  '- 负例：'+c.safe+' / '+t.negative+' 项最后一次满足预期的不写入和调用边界；不计为写回。',
  '- 曾经失败 '+t.everFailed+' 项，其中 '+t.recovered+' 项最后一次已达到预期。最后仍未满足 '+t.latestUnmet+' 项。','',
  '每个用例取所给报告中的最后一条观测，不代表所有用例在同一版本或同一轮同时通过。没有出现在输入报告中的能力不在统计范围；未完成的轮次明确标出。','',
  '## 各轮结果','','| 轮次（UTC） | 模型 | 正例 / 负例 | 写回 | 安全不写 | 失败 | 证据不足 | 仅本机 | 未完成 |','|---|---|---:|---:|---:|---:|---:|---:|---:|'];
 for(const r of s.rounds){const a=r.counts;lines.push('| '+r.round+' · '+r.started+(r.finished?'':'（报告未结束）')+' | '+r.model+' | '+r.positive+' / '+r.negative+' | '+[a.write,a.safe,a.failed,a.unproven,a.local,a.unfinished].join(' | ')+' |');}
 lines.push('','## 用例最后状态','','| 用例 | 预期 | 最后轮 | 最后结果 | 历史失败轮次 |','|---|---|---:|---|---|');
 const expectedText={write:'修改并保存',clarify:'歧义澄清且不写入',discussion:'只讨论且不写入','no-write':'不写入'};
 for(const r of s.cases)lines.push('| '+r.id+' | '+expectedText[r.expect]+' | '+r.lastRound+' | '+outcomeLabels[r.lastStatus]+' | '+(r.failedRounds.join('、')||'—')+' |');
 lines.push('','判定口径：正例必须同时有编辑阶段的非空操作列表、通过状态和磁盘核验；仅返回回答或澄清不算写回。两项既定负例要求磁盘不变、没有正文调用且有对应澄清/纯聊天证据；服务错误不能代替负例成功。仅本机、证据不足和未完成均不计通过。JSON 另含每轮源文件 SHA-256 和按轮用例历史，不包含原始提示、回复、服务地址或连接配置。','');
 return lines.join('\n');
}
function readReport(file){
 let bytes;try{if(fs.statSync(file).size>32*1024*1024)fail('单份报告超出 32 MiB。');bytes=fs.readFileSync(file);}catch(e){if(e instanceof SummaryError)throw e;fail('无法读取指定报告。');}
 let report;try{report=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{fail('报告不是有效 UTF-8 JSON。');}
 return {report,digest:hash(bytes)};
}
const usage='用法：node scripts/summarize-studio-live.cjs [--out 新目录 | --format markdown|json] 报告1.json 报告2.json ...（按 started 从早到晚；默认 Markdown 到 stdout）';
function main(args){
 if(args.length===1&&args[0]==='--help'){process.stdout.write(usage+'\n');return;}
 let out,format;const files=[];
 for(let i=0;i<args.length;i++){
  if(args[i]==='--out'&&!out){out=args[++i];if(!out||out.startsWith('--'))fail(usage);}
  else if(args[i]==='--format'&&!format){format=args[++i];if(!['markdown','json'].includes(format))fail(usage);}
  else if(args[i].startsWith('--'))fail(usage);else files.push(args[i]);
 }
 if(!files.length||files.length>256||out&&format)fail(usage);
 const summary=buildSummary(files.map(readReport)),json=JSON.stringify(summary,null,2)+'\n',md=markdown(summary);
 if(!out){process.stdout.write(format==='json'?json:md);return;}
 const dir=path.resolve(out);
 try{fs.mkdirSync(dir);}catch{fail('输出目录必须尚不存在，其父目录须可写且已存在；没有覆盖已有文件。');}
 try{fs.writeFileSync(path.join(dir,'cases.json'),json,{encoding:'utf8',flag:'wx'});fs.writeFileSync(path.join(dir,'ACCEPTANCE.md'),md,{encoding:'utf8',flag:'wx'});}catch{fail('写入新目录失败，输出可能不完整。');}
 process.stdout.write('已生成 ACCEPTANCE.md 和 cases.json。\n');
}
module.exports={buildSummary,markdown,readReport,assess,main};
if(require.main===module)try{main(process.argv.slice(2));}catch(e){console.error(e instanceof SummaryError?e.message:'汇总失败，未输出原始报告内容。');process.exitCode=1;}
