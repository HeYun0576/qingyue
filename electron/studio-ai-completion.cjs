// Bound content separately from its wire envelope. A stream can carry lengthy
// reasoning or many tiny event envelopes; neither is the final text.
const { StringDecoder } = require('node:string_decoder');
const MAX_REPLY = 512000;
const MAX_WIRE = 4 * 1024 * 1024;
const MAX_FRAME = 768 * 1024;
const outputLimit = '模型正文输出超出限制，未写入正文';
const wireLimit = '模型响应数据量过大，未写入正文；可缩小单轮任务范围';
const wireInvalid = '模型流式响应不完整，未写入正文';
const fail = message => { throw Error(message); };
function finishReason(value) {
 if(value==='length')fail('模型达到生成长度上限，回复未完，未写入正文');
 if(value&&value!=='stop')fail('模型没有完成本轮回复，未写入正文');
}
function completionCollector(models,stream){
 const decoder = new StringDecoder('utf8');
 let wire=0,replyBytes=0,rest='', frameBytes=0, frames=0, stopped=false, done=false;
 const raw=[],content=[],data=[];
 function addContent(text){
  // Count bytes only after valid JSON parsing. Lone surrogate pairs spanning
  // provider deltas may slightly overcount, which fails safely.
  replyBytes+=Buffer.byteLength(text);
  if(replyBytes>MAX_REPLY)fail(outputLimit);
  content.push(text);
 }
 function flush(){
  if(!data.length)return;
  const json=data.join('\n');data.length=0;frameBytes=0;
  if(json.trim()==='[DONE]'){done=true;return;}
  if(done)return;
  if(++frames>50000)fail(wireLimit);
  let response;
  try{response=JSON.parse(json);}catch{fail(wireInvalid);}
  if(response?.error)fail('模型流式调用失败，未写入正文');
  const part=response?.choices?.[0];
  finishReason(part?.finish_reason);
  if(typeof part?.delta?.content==='string'){
   if(stopped&&part.delta.content)fail(wireInvalid);
   addContent(part.delta.content);
  }
  if(part?.finish_reason==='stop')stopped=true;
 }
 function ingest(text){
  rest+=text;
  let i=0;
  for(let at=rest.indexOf('\n',i);at>=0;at=rest.indexOf('\n',i)){
   const line=rest.slice(i,at).replace(/\r$/,'');i=at+1;
   if(!line){flush();continue;}
   if(line.startsWith('data:')&&!done){
    const fragment=line.slice(5).trimStart();
    frameBytes+=Buffer.byteLength(fragment);
    if(frameBytes>MAX_FRAME||data.length>=1000)fail(wireLimit);
    data.push(fragment);
   }
  }
  rest=rest.slice(i);
  if(rest.length>MAX_FRAME)fail(wireLimit);
 }
 return {
  push(bytes){
   wire+=bytes.byteLength;
   if(wire>(models?MAX_REPLY:MAX_WIRE))fail(models?'模型列表过大，请手动填写模型 ID。':wireLimit);
   if(models||!stream)raw.push(Buffer.from(bytes));
   else ingest(decoder.write(Buffer.from(bytes)));
  },
  finish(){
   if(models)return {raw:Buffer.concat(raw).toString('utf8')};
   if(stream){
    ingest(decoder.end()+'\n');
    flush();
    if(!done&&!stopped)fail('模型连接提前结束，未写入正文');
    return {validated:content.join('')};
   }
   let envelope;try{envelope=JSON.parse(Buffer.concat(raw).toString('utf8'));}catch{fail('模型没有返回有效的 JSON 响应');}
   const first=envelope?.choices?.[0];
   finishReason(first?.finish_reason);
   if(typeof first?.message?.content!=='string')fail('模型未返回有效文本');
   addContent(first.message.content);
   return {validated:content.join('')};
  }
 };
}
module.exports={completionCollector};
