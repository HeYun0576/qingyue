import MarkdownIt from 'markdown-it';
import {scanDocument} from './document-layout.mjs';

// A deliberately bounded visual editing grammar. Preserve the original Markdown
// outside the exact range; unsupported syntax is never converted from HTML.
const inlineParser=new MarkdownIt({html:false,linkify:true,typographer:true,breaks:false});
const marks=['strong','em','s','code'];
const normal=s=>s.replace(/\r\n?/g,'\n');
const limit=16384;
function normalizeRuns(runs){
  if(!Array.isArray(runs)||runs.length>256)throw Error('行内格式过于复杂');
  const result=[];
  const append=(text,style)=>{
    if(!text)return;
    const last=result.at(-1);
    if(last&&last.marks.join(',')===style.join(','))last.text+=text;else result.push({text,marks:style});
  };
  let total=0;
  for(const run of runs){
    if(!run||typeof run.text!=='string'||!Array.isArray(run.marks)||run.marks.some(m=>!marks.includes(m)))throw Error('仅支持正文、粗体、斜体、删除线和行内代码');
    if(/[\r\n\x00-\x08\x0b-\x1f\x7f]/.test(run.text))throw Error('可视化单块编辑不允许换行或控制字符');
    total+=run.text.length;if(total>limit)throw Error('单块编辑最多 16384 字符');
    const style=marks.filter(m=>run.marks.includes(m));
    // Markdown emphasis cannot begin/end with whitespace. Keep that whitespace
    // as unformatted text rather than making the rendered content disappear.
    if(style.length&&!style.includes('code')){
      const match=run.text.match(/^(\s*)([\s\S]*?)(\s*)$/);
      append(match[1],[]);append(match[2],style);append(match[3],[]);
    }else append(run.text,style);
  }
  return result;
}
function containsUnescapedSpecial(raw){
  let slashes=0;
  for(const c of raw){
    if(c==='\\'){slashes++;continue;}
    if((c==='['||c==='
  const inline=inlineParser.parseInline(raw,{})[0]?.children||[],active=[],runs=[];
  for(const token of inline){
    if(token.type==='text')runs.push({text:token.content,marks:[...active]});
    else if(token.type==='code_inline')runs.push({text:token.content,marks:[...active,'code']});
    else if(/^(strong|em|s)_open$/.test(token.type))active.push(token.type.slice(0,-5));
    else if(/^(strong|em|s)_close$/.test(token.type)){if(active.pop()!==token.type.slice(0,-6))return null;}
    else return null; // links, inline images, softbreaks, etc. are source-only
  }
  if(active.length)return null;
  try{return normalizeRuns(runs);}catch{return null;}
}
const equalRuns=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function escapeText(s,all=false){
  return all?s.replace(/[!-/:-@[-\x60{-~]/g,'\\$&'):s.replace(/[\\\x60*_~\[\]<>!#$|]/g,'\\$&');
}
function encodeRuns(runs,all=false){
  return runs.map(({text,marks:style})=>{
    let value;
    if(style.includes('code')){
      if(!text||!text.trim())throw Error('行内代码不能为空');
      const ticks=String.fromCharCode(96).repeat(Math.max(0,...(text.match(/\x60+/g)||[]).map(v=>v.length))+1);
      const pad=/^\x60|\x60$|^ .* $/.test(text)?' ':'';
      value=ticks+pad+text+pad+ticks;
    }else value=escapeText(text,all);
    if(style.includes('s'))value='~~'+value+'~~';
    if(style.includes('em'))value='_'+value+'_';
    if(style.includes('strong'))value='**'+value+'**';
    return value;
  }).join('');
}
function shape(tokens){return JSON.stringify(tokens.map(t=>[t.type,t.level,t.tag,t.map||null]));}
function rowsOfTable(lines,start,end){
  if(end-start<2)return null;
  const rows=[];
  for(let i=start;i<end;i++){
    const line=lines[i];
    if(!/^ {0,3}\|.*\|[ \t]*$/.test(line)||/\\\|/.test(line))return null;
    const pipes=[];for(let j=0;j<line.length;j++)if(line[j]==='|')pipes.push(j);
    if(pipes.length<2)return null;
    const cells=[];
    for(let c=0;c<pipes.length-1;c++){
      const left=pipes[c]+1,right=pipes[c+1],text=line.slice(left,right);
      const leading=text.match(/^[ \t]*/)[0].length,trailing=text.slice(leading).match(/[ \t]*$/)[0].length;
      cells.push({start:left+leading,end:right-trailing,raw:text.slice(leading,text.length-trailing)});
    }
    rows.push(cells);
  }
  const count=rows[0].length;
  if(rows.some(row=>row.length!==count)||!rows[1].every(cell=>/^:?-{1,}:?$/.test(cell.raw)))return null;
  return rows;
}
export function visualTextTargets(source,parse){
  source=normal(source);
  if(source.length>1024*1024)return [];
  let cards;
  try{cards=scanDocument(source,parse);}catch{return [];}
  const tokens=parse(source),lines=source.split('\n'),offsets=[0];
  for(let i=0;i<lines.length;i++)offsets.push(offsets[i]+lines[i].length+(i<lines.length-1?1:0));
  const targets=[];
  function add(kind,line,start,end,raw,extra={},runs=readInlineRuns(raw)){
    if(!runs||targets.length>=800)return;
    targets.push({key:[kind,line,...(kind==='cell'?[extra.row,extra.column]:[])].join(':'),kind,line,start:offsets[extra.sourceLine??line-1]+start,end:offsets[extra.sourceLine??line-1]+end,raw,runs,...extra});
  }
  for(let n=0;n<tokens.length;n++){
    const t=tokens[n];
    if(!t.map)continue;
    const [a,b]=t.map;if(a<0||b>lines.length||a>=b)continue;
    const line=a+1,raw=lines[a];
    const card=cards.find(c=>c.movable&&c.start<=offsets[a]&&c.end>=offsets[a]+raw.trimEnd().length);
    if(!card)continue;
    if(t.level===0&&t.type==='table_open'&&card.kind==='table_open'){
      const rows=rowsOfTable(lines,a,b);if(!rows)continue;
      rows.forEach((row,i)=>{if(i===1)return;row.forEach((cell,column)=>add('cell',line,cell.start,cell.end,cell.raw,{row:i===0?0:i-1,column,sourceLine:a+i}));});
      continue;
    }
    if(lines.slice(a+1,b).some(s=>s.trim()))continue;
    if(t.level===0&&t.type==='heading_open'&&card.kind==='heading_open'){
      const m=raw.match(/^ {0,3}#{1,6}[ \t]+(.+?)[ \t]*$/);
      if(!m||/\s+#+\s*$/.test(m[1]))continue;
      const start=raw.indexOf(m[1],raw.indexOf('#')+1);
      add('heading',line,start,start+m[1].length,m[1]);continue;
    }
    if(t.level===0&&t.type==='paragraph_open'&&card.kind==='paragraph_open'){
      const m=raw.match(/^ {0,3}(\S(?:.*?\S)?)[ \t]*$/);
      if(!m)continue;
      const start=raw.indexOf(m[1]),content=m[1],inline=tokens[n+1];
      // Only a standalone, resolved image with simple alt text. Destination
      // (including reference labels) remains byte-for-byte unchanged.
      const image=content.match(/^!\[([^\]\\\r\n]*)\](\([^\r\n]+\)|\[[^\]\r\n]+\])$/);
      if(image&&inline?.type==='inline'&&inline.children?.length===1&&inline.children[0].type==='image'&&!/[*_\x60~<>\[]/.test(image[1])){
        add('image',line,start+2,start+2+image[1].length,image[1],{},image[1]?[{text:image[1],marks:[]}]:[]);continue;
      }
      add('paragraph',line,start,start+content.length,content);continue;
    }
    if(t.type==='list_item_open'&&t.level===1&&['bullet_list_open','ordered_list_open'].includes(card.kind)){
      const m=raw.match(/^ {0,3}(?:[-+*]|\d{1,9}[.)])[ \t]+(\S(?:.*?\S)?)[ \t]*$/);
      if(!m||/^\[[ xX]\](?:\s|$)/.test(m[1]))continue;
      const start=raw.length-raw.trimEnd().length; // preserve trailing blanks
      const end=raw.length-start,from=end-m[1].length;
      add('list',line,from,end,m[1]);
    }
  }
  return targets;
}
export function applyVisualTextEdit(source,parse,target,input){
  source=normal(source);
  const current=visualTextTargets(source,parse).find(t=>t.key===target.key);
  if(!current||current.raw!==target.raw||current.start!==target.start||current.end!==target.end)throw Error('内容定位已变化，请重新选择编辑块');
  const runs=normalizeRuns(input);
  if(equalRuns(runs,current.runs))return {source,start:current.start,end:current.end,text:current.raw};
  const plain=runs.map(r=>r.text).join('');
  if(!plain.trim()&&!['cell','image'].includes(current.kind))throw Error('空白段落请通过文档编排删除');
  if(plain!==plain.trim()&&current.kind!=='image')throw Error('请去掉行首和行尾空白');
  if(current.kind==='cell'&&plain.includes('|'))throw Error('含竖线的复杂表格请使用源码模式');
  if(current.kind==='image'&&(runs.some(r=>r.marks.length)||/[\[\]\\*_~\x60<>]/.test(plain)))throw Error('图片说明仅支持普通单行文字；复杂说明请使用源码模式');
  const priorShape=shape(parse(source));
  for(const text of current.kind==='image'?[plain]:[encodeRuns(runs),encodeRuns(runs,true)]){
    const next=source.slice(0,current.start)+text+source.slice(current.end);
    if(shape(parse(next))!==priorShape)continue;
    const result=visualTextTargets(next,parse).find(t=>t.key===current.key);
    if(result&&equalRuns(result.runs,runs))return {source:next,start:current.start,end:current.end,text};
  }
  throw Error('此格式不能无损转换为当前 Markdown 结构，请调整格式或使用源码模式');
}
)&&slashes%2===0)return true;
    slashes=0;
  }
  return false;
}
export function readInlineRuns(raw){
  // The shared parser may resolve reference-style links or footnotes from
  // document-wide definitions; an isolated inline parser cannot do that.
  if(typeof raw!=='string'||raw.length>limit||/[\r\n]/.test(raw)||containsUnescapedSpecial(raw))return null;
  const inline=inlineParser.parseInline(raw,{})[0]?.children||[],active=[],runs=[];
  for(const token of inline){
    if(token.type==='text')runs.push({text:token.content,marks:[...active]});
    else if(token.type==='code_inline')runs.push({text:token.content,marks:[...active,'code']});
    else if(/^(strong|em|s)_open$/.test(token.type))active.push(token.type.slice(0,-5));
    else if(/^(strong|em|s)_close$/.test(token.type)){if(active.pop()!==token.type.slice(0,-6))return null;}
    else return null; // links, inline images, softbreaks, etc. are source-only
  }
  if(active.length)return null;
  try{return normalizeRuns(runs);}catch{return null;}
}
const equalRuns=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function escapeText(s,all=false){
  return all?s.replace(/[!-/:-@[-\x60{-~]/g,'\\$&'):s.replace(/[\\\x60*_~\[\]<>!#$|]/g,'\\$&');
}
function encodeRuns(runs,all=false){
  return runs.map(({text,marks:style})=>{
    let value;
    if(style.includes('code')){
      if(!text||!text.trim())throw Error('行内代码不能为空');
      const ticks=String.fromCharCode(96).repeat(Math.max(0,...(text.match(/\x60+/g)||[]).map(v=>v.length))+1);
      const pad=/^\x60|\x60$|^ .* $/.test(text)?' ':'';
      value=ticks+pad+text+pad+ticks;
    }else value=escapeText(text,all);
    if(style.includes('s'))value='~~'+value+'~~';
    if(style.includes('em'))value='_'+value+'_';
    if(style.includes('strong'))value='**'+value+'**';
    return value;
  }).join('');
}
function shape(tokens){return JSON.stringify(tokens.map(t=>[t.type,t.level,t.tag,t.map||null]));}
function rowsOfTable(lines,start,end){
  if(end-start<2)return null;
  const rows=[];
  for(let i=start;i<end;i++){
    const line=lines[i];
    if(!/^ {0,3}\|.*\|[ \t]*$/.test(line)||/\\\|/.test(line))return null;
    const pipes=[];for(let j=0;j<line.length;j++)if(line[j]==='|')pipes.push(j);
    if(pipes.length<2)return null;
    const cells=[];
    for(let c=0;c<pipes.length-1;c++){
      const left=pipes[c]+1,right=pipes[c+1],text=line.slice(left,right);
      const leading=text.match(/^[ \t]*/)[0].length,trailing=text.slice(leading).match(/[ \t]*$/)[0].length;
      cells.push({start:left+leading,end:right-trailing,raw:text.slice(leading,text.length-trailing)});
    }
    rows.push(cells);
  }
  const count=rows[0].length;
  if(rows.some(row=>row.length!==count)||!rows[1].every(cell=>/^:?-{1,}:?$/.test(cell.raw)))return null;
  return rows;
}
export function visualTextTargets(source,parse){
  source=normal(source);
  if(source.length>1024*1024)return [];
  let cards;
  try{cards=scanDocument(source,parse);}catch{return [];}
  const tokens=parse(source),lines=source.split('\n'),offsets=[0];
  for(let i=0;i<lines.length;i++)offsets.push(offsets[i]+lines[i].length+(i<lines.length-1?1:0));
  const targets=[];
  function add(kind,line,start,end,raw,extra={},runs=readInlineRuns(raw)){
    if(!runs||targets.length>=800)return;
    targets.push({key:[kind,line,...(kind==='cell'?[extra.row,extra.column]:[])].join(':'),kind,line,start:offsets[extra.sourceLine??line-1]+start,end:offsets[extra.sourceLine??line-1]+end,raw,runs,...extra});
  }
  for(let n=0;n<tokens.length;n++){
    const t=tokens[n];
    if(!t.map)continue;
    const [a,b]=t.map;if(a<0||b>lines.length||a>=b)continue;
    const line=a+1,raw=lines[a];
    const card=cards.find(c=>c.movable&&c.start<=offsets[a]&&c.end>=offsets[a]+raw.trimEnd().length);
    if(!card)continue;
    if(t.level===0&&t.type==='table_open'&&card.kind==='table_open'){
      const rows=rowsOfTable(lines,a,b);if(!rows)continue;
      rows.forEach((row,i)=>{if(i===1)return;row.forEach((cell,column)=>add('cell',line,cell.start,cell.end,cell.raw,{row:i===0?0:i-1,column,sourceLine:a+i}));});
      continue;
    }
    if(lines.slice(a+1,b).some(s=>s.trim()))continue;
    if(t.level===0&&t.type==='heading_open'&&card.kind==='heading_open'){
      const m=raw.match(/^ {0,3}#{1,6}[ \t]+(.+?)[ \t]*$/);
      if(!m||/\s+#+\s*$/.test(m[1]))continue;
      const start=raw.indexOf(m[1],raw.indexOf('#')+1);
      add('heading',line,start,start+m[1].length,m[1]);continue;
    }
    if(t.level===0&&t.type==='paragraph_open'&&card.kind==='paragraph_open'){
      const m=raw.match(/^ {0,3}(\S(?:.*?\S)?)[ \t]*$/);
      if(!m)continue;
      const start=raw.indexOf(m[1]),content=m[1],inline=tokens[n+1];
      // Only a standalone, resolved image with simple alt text. Destination
      // (including reference labels) remains byte-for-byte unchanged.
      const image=content.match(/^!\[([^\]\\\r\n]*)\](\([^\r\n]+\)|\[[^\]\r\n]+\])$/);
      if(image&&inline?.type==='inline'&&inline.children?.length===1&&inline.children[0].type==='image'&&!/[*_\x60~<>\[]/.test(image[1])){
        add('image',line,start+2,start+2+image[1].length,image[1],{},image[1]?[{text:image[1],marks:[]}]:[]);continue;
      }
      add('paragraph',line,start,start+content.length,content);continue;
    }
    if(t.type==='list_item_open'&&t.level===1&&['bullet_list_open','ordered_list_open'].includes(card.kind)){
      const m=raw.match(/^ {0,3}(?:[-+*]|\d{1,9}[.)])[ \t]+(\S(?:.*?\S)?)[ \t]*$/);
      if(!m||/^\[[ xX]\](?:\s|$)/.test(m[1]))continue;
      const start=raw.length-raw.trimEnd().length; // preserve trailing blanks
      const end=raw.length-start,from=end-m[1].length;
      add('list',line,from,end,m[1]);
    }
  }
  return targets;
}
export function applyVisualTextEdit(source,parse,target,input){
  source=normal(source);
  const current=visualTextTargets(source,parse).find(t=>t.key===target.key);
  if(!current||current.raw!==target.raw||current.start!==target.start||current.end!==target.end)throw Error('内容定位已变化，请重新选择编辑块');
  const runs=normalizeRuns(input);
  if(equalRuns(runs,current.runs))return {source,start:current.start,end:current.end,text:current.raw};
  const plain=runs.map(r=>r.text).join('');
  if(!plain.trim()&&!['cell','image'].includes(current.kind))throw Error('空白段落请通过文档编排删除');
  if(plain!==plain.trim()&&current.kind!=='image')throw Error('请去掉行首和行尾空白');
  if(current.kind==='cell'&&plain.includes('|'))throw Error('含竖线的复杂表格请使用源码模式');
  if(current.kind==='image'&&(runs.some(r=>r.marks.length)||/[\[\]\\*_~\x60<>]/.test(plain)))throw Error('图片说明仅支持普通单行文字；复杂说明请使用源码模式');
  const priorShape=shape(parse(source));
  for(const text of current.kind==='image'?[plain]:[encodeRuns(runs),encodeRuns(runs,true)]){
    const next=source.slice(0,current.start)+text+source.slice(current.end);
    if(shape(parse(next))!==priorShape)continue;
    const result=visualTextTargets(next,parse).find(t=>t.key===current.key);
    if(result&&equalRuns(result.runs,runs))return {source:next,start:current.start,end:current.end,text};
  }
  throw Error('此格式不能无损转换为当前 Markdown 结构，请调整格式或使用源码模式');
}
