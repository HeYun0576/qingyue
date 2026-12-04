// Monaco moves the range as rows are inserted above it. A deleted or rewritten
// line cannot authorize writes (even when the next fence has an identical opener).
export function studioAiTrackedLine(text,range,readLine){
 return range&&range.startLineNumber===range.endLineNumber&&range.endColumn>range.startColumn&&
  readLine(range.startLineNumber)===text?range.startLineNumber:0;
}

export function resolveStudioEditorTarget({pinned,prompt,recent,marked,writing,visual,cursor}){
 if(pinned!==null)return pinned;
 if(recent!==null&&/刚才|继续改|再改|上一(?:轮|版)|上次|刚写|刚生成|上条|\bprevious\b/i.test(prompt))return recent;
 return visual?(marked||writing||0):cursor;
}

// Search only the local token map. Count unsupported/nested flowcharts too:
// never silently choose another, editable chart in their place.
export function studioAiFlowchartTarget(tokens,pinned){
 const candidates=tokens.filter(t=>t.type==='fence'&&t.info.trim().split(/\s+/)[0]?.toLowerCase()==='mermaid'&&t.map&&
  /^(?:flowchart|graph)\b/iu.test(t.content.replace(/^\s*---\s*\n[\s\S]*?\n---\s*\n/u,'').split('\n').map(s=>s.trim()).find(s=>s&&!s.startsWith('%%'))??''));
 if(!candidates.length)return {message:'当前文档没有找到 Mermaid 流程图。柱状图、桑基图和代码块都未改动。'};
 const hit=candidates.find(t=>pinned>t.map[0]&&pinned<=t.map[1])??(candidates.length===1?candidates[0]:undefined);
 if(!hit)return {message:'当前文档有 '+candidates.length+' 张流程图（第 '+candidates.slice(0,8).map(t=>t.map[0]+1).join('、')+(candidates.length>8?' 等':'')+' 行）。请点击要修改的那张流程图，再发送指令。正文未改。'};
 if(hit.level!==0)return {message:'这张流程图嵌在引用或列表里，暂不能安全地原位编辑。其他图和正文未改动。'};
 return {line:hit.map[0]+1};
}

// Plans use LF offsets (UTF-16); Monaco ranges use 1-based line/column,
// even in a CRLF file. Index once for the whole transaction.
export function studioAiMonacoEdits(source,edits,eol){
 const starts=[0];
 for(let i=source.indexOf('\n');i!==-1;i=source.indexOf('\n',i+1))starts.push(i+1);
 const position=offset=>{
  if(!Number.isInteger(offset)||offset<0||offset>source.length)throw Error('AI 操作超出正文范围，未写入。');
  let low=0,high=starts.length;
  while(low+1<high){const mid=Math.floor((low+high)/2);if(starts[mid]<=offset)low=mid;else high=mid;}
  return [low+1,offset-starts[low]+1];
 };
 return edits.map(edit=>{
  const [startLineNumber,startColumn]=position(edit.start),[endLineNumber,endColumn]=position(edit.end);
  if(edit.end<edit.start)throw Error('AI 操作范围无效，未写入。');
  return {range:{startLineNumber,startColumn,endLineNumber,endColumn},text:edit.text.replaceAll('\n',eol),forceMoveMarkers:true};
 });
}
