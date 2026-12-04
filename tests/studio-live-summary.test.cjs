'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const {assess,buildSummary,markdown}=require('../scripts/summarize-studio-live.cjs');
const edit={phase:'edit',result:'edit',operations:['replace']},chat={phase:'chat',result:'text'};
const row=(id,status,calls=[],diskVerified=false,extra={})=>({id,status,calls,diskVerified,...extra});
const report=(n,cases,extra={})=>{const stamp='2026-12-04T06:0'+n+':00.000Z',r={started:stamp,finished:stamp,model:'gpt-6.1-sol',cases,...extra};return {report:r,digest:crypto.createHash('sha256').update(JSON.stringify(r)).digest('hex')};};
test('counts unique and attempted cases separately, preserving later failures and prior recovery',()=>{
 const a=report(1,[row('title','fail'),row('bar','pass',[edit],true),row('flow','pass',[{phase:'edit',result:'clarify'}],true)]);
 const b=report(2,[row('title','pass',[edit],true),row('bar','fail',[edit]),row('heading','local-only',[],true),row('svg','pending')],{finished:undefined});
 const s=buildSummary([a,b]);assert.equal(s.totals.attempts,7);assert.equal(s.totals.unique,5);
 assert.deepEqual(s.totals.latest,{write:1,safe:0,failed:1,unproven:1,local:1,unfinished:1});
 assert.equal(s.totals.everFailed,2);assert.equal(s.totals.recovered,1);assert.equal(s.totals.latestUnmet,4);
 assert.deepEqual(s.cases.find(x=>x.id==='title').failedRounds,[1]);
 assert.equal(s.cases.find(x=>x.id==='bar').lastStatus,'failed');
 assert.match(markdown(s),/报告未结束/);
 assert.throws(()=>buildSummary([b,a]),/从早到晚/);assert.throws(()=>buildSummary([a,a]),/重复/);
 assert.throws(()=>buildSummary([report(1,[row('title','fail'),row('title','pending')])]),/重复用例/);
});
test('negative tests require disk and the right call/clarification evidence; positive clarifications never count as writes',()=>{
 const ask=row('ambiguous','safe-no-write',[{phase:'intent',result:'edit'}],true,{receipt:'有 2 个元素符合描述，请点选一个；未修改正文。'});
 const answer=row('discuss','safe-no-write',[chat],true,{receipt:'可以讨论。我没有读取你的图。'});
 assert.equal(assess(ask).status,'safe');assert.equal(assess(answer).status,'safe');
 for(const r of [{...ask,calls:[chat]},{...ask,receipt:'收到。'},{...ask,calls:[...ask.calls,{phase:'edit',result:'clarify'}]},{...answer,diskVerified:false},{...answer,receipt:'任务失败'},{...answer,calls:[{phase:'chat'}]},{...answer,id:'title'},{...answer,calls:[{phase:'intent',result:'edit'},chat]}]){
  assert.notEqual(assess(r).status,'safe');assert.notEqual(assess(r).status,'write');
 }
 for(const r of [row('title','pass',[{phase:'intent',result:'edit'}],true),row('heading','pass',[edit],false),row('body','pass',[{phase:'edit',result:'clarify'}],true),row('bar','pass',[{...edit,operations:[]}],true)])assert.equal(assess(r).status,'unproven');
 const s=buildSummary([report(1,[ask,answer])]);assert.equal(s.totals.negative,2);assert.equal(s.totals.positive,0);assert.equal(s.totals.latest.write,0);
});
test('whitelisted output excludes raw messages, paths, credentials, provider and unknown IDs',()=>{
 const secret='sk-test-DO-NOT-ECHO',r=report(3,[row(secret,'fail',[{...edit,message:secret,target:{quote:secret},operations:[secret]}],false,{error:secret,hint:secret,prompt:secret,receipt:secret})],{model:'gpt-6-'+secret,provider:'https://private.invalid/?key='+secret});
 const s=buildSummary([r]),out=JSON.stringify(s)+markdown(s);
 assert.ok(!out.includes(secret));assert.ok(!out.includes('private.invalid'));assert.ok(s.models[0].startsWith('custom-model-'));
 assert.match(s.cases[0].id,/^case-[a-f0-9]+$/);
});
test('CLI writes UTF-8 evidence into a new directory only; stdout can emit standalone JSON',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'qy-summary-test-')),dir=path.join(root,'evidence'),source=path.join(root,'input.json');
 const files=[path.join(dir,'ACCEPTANCE.md'),path.join(dir,'cases.json')];
 t.after(()=>{for(const f of [...files,source])if(fs.existsSync(f))fs.unlinkSync(f);if(fs.existsSync(dir))fs.rmdirSync(dir);fs.rmdirSync(root);});
 fs.writeFileSync(source,JSON.stringify(report(1,[row('title','pass',[edit],true)]).report),'utf8');
 const cli=(...args)=>spawnSync(process.execPath,[path.resolve(__dirname,'../scripts/summarize-studio-live.cjs'),...args],{encoding:'utf8'});
 const first=cli('--out',dir,source);assert.equal(first.status,0,first.stderr);assert.deepEqual(fs.readdirSync(dir).sort(),['ACCEPTANCE.md','cases.json']);
 const md=fs.readFileSync(files[0],'utf8');assert.match(md,/写回并核盘/);
 assert.equal(cli('--out',dir,source).status,1);assert.equal(fs.readFileSync(files[0],'utf8'),md);
 assert.equal(JSON.parse(cli('--format','json',source).stdout).totals.latest.write,1);
 fs.writeFileSync(source,'{"secret":"sk-test-DO-NOT-ECHO",oops}');
 const bad=cli(source);assert.equal(bad.status,1);assert.ok(!bad.stderr.includes('sk-test'));assert.equal(bad.stdout,'');
});
