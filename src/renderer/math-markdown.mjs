import katex from 'katex';

const MAX_MATH=8192,MAX_BLOCK_LINES=128;
const isSpace=c=>c===' '||c==='\t'||c==='\n'||c==='\r';
function escapedAt(source,index){
 let n=0;while(index>0&&source[--index]==='\\')n++;return n%2===1;
}
function inlineMath(state,silent){
 const start=state.pos,source=state.src;
 if(source[start]!=='$'||source[start+1]==='$'||isSpace(source[start+1])||start+1>=state.posMax)return false;
 let end=start+1;
 const limit=Math.min(state.posMax,start+MAX_MATH+2);
 while(end<limit){
  if(source[end]==='\n'||source[end]==='\r')return false;
  if(source[end]==='$'&&!escapedAt(source,end)&&source[end+1]!=='$'&&!isSpace(source[end-1])&&!/[\d]/.test(source[end+1]||'')){
   if(end===start+1)return false;
   if(!silent){const token=state.push('qy_math_inline','math',0);token.content=source.slice(start+1,end);token.markup='$';}
   state.pos=end+1;return true;
  }end++;
 }
 return false;
}
function blockMath(state,startLine,endLine,silent){
 if(state.sCount[startLine]-state.blkIndent>=4)return false;
 const first=state.src.slice(state.bMarks[startLine]+state.tShift[startLine],state.eMarks[startLine]);
 if(!first.startsWith('$$'))return false;
 const after=first.slice(2);
 // Closing markers must terminate their line. Preserve ordinary unclosed text.
 let end=startLine,content='';
 const last=after.lastIndexOf('$$');
 if(last>=0&&!escapedAt(after,last)&&after.slice(last+2).trim()===''){content=after.slice(0,last);}
 else{
  content=after;
  for(end=startLine+1;end<endLine&&end<=startLine+MAX_BLOCK_LINES;end++){
   const line=state.src.slice(state.bMarks[end]+state.tShift[end],state.eMarks[end]),close=line.lastIndexOf('$$');
   if(close>=0&&!escapedAt(line,close)&&line.slice(close+2).trim()===''){content+='\n'+line.slice(0,close);break;}
   content+='\n'+line;if(content.length>MAX_MATH)return false;
  }
  if(end>=endLine||end>startLine+MAX_BLOCK_LINES)return false;
 }
 if(!content.trim()||content.length>MAX_MATH)return false;
 if(silent)return true;
 const token=state.push('qy_math_block','math',0);token.block=true;token.content=content.trim();token.map=[startLine,end+1];token.markup='$$';state.line=end+1;return true;
}
function render(md,source,display){
 if(source.length>MAX_MATH)return '<code>'+md.utils.escapeHtml(source.slice(0,MAX_MATH))+'</code>';
 try{
  // Only standard KaTeX HTML+MathML, no trusted \href/\html or external loads,
  // bounded macro expansion and size; no shared mutable macro dictionary.
  const html=katex.renderToString(source,{displayMode:display,throwOnError:true,trust:false,strict:'error',maxExpand:500,maxSize:12,output:'htmlAndMathml',macros:Object.create(null)});
  return display?'<div class="math-block">'+html+'</div>\n':html;
 }catch{return '<code class="math-error">'+md.utils.escapeHtml((display?'$$':'$')+source+(display?'$$':'$'))+'</code>';}
}
export default function markdownMath(md){
 md.inline.ruler.after('escape','qy_math_inline',inlineMath);
 md.block.ruler.before('fence','qy_math_block',blockMath,{alt:['paragraph','reference','blockquote','list']});
 md.renderer.rules.qy_math_inline=(tokens,idx)=>render(md,tokens[idx].content,false);
 md.renderer.rules.qy_math_block=(tokens,idx)=>render(md,tokens[idx].content,true);
}
