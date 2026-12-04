/** Bookmarks/annotations are not in Markdown. Restore their semantic locations
 * alongside Monaco's actual content history; do not maintain a second text stack. */
export class BlockMarkerHistory {
 version;
 bookmarks=new Map();
 edits=new Map();
 incoming;
 counter=0;
 sync(lines){
  const old=this.bookmarks;
  this.bookmarks=new Map(lines.map(line=>[line,old.get(line)??++this.counter]));
 }
 tracked(bookmarks,annotations){
  this.sync(bookmarks);
  return {bookmarks:bookmarks.map(line=>({id:this.bookmarks.get(line),line})),annotations:annotations.map(({id,line})=>({id,line}))};
 }
 prepare(before,tab,map){
  const originals=this.tracked(tab.bookmarks,tab.annotations);
  const changes=(items)=>new Map(items.flatMap(({id,line})=>{
   const next=map.get(line);return next===undefined?[]:[[id,{before:line,after:next}]];
  }));
  this.incoming={before,bookmarks:changes(originals.bookmarks),annotations:changes(originals.annotations)};
 }
 onChange(next,isUndoing,isRedoing,before,tab,trackedLine){
  const tracked=this.tracked(tab.bookmarks,tab.annotations),previous=this.version;
  this.version=next;
  let change;
  if(this.incoming){change=this.incoming;this.incoming=undefined;this.edits.set(next,change);}
  else if(isUndoing&&previous!==undefined&&this.edits.get(previous)?.before===next)change=this.edits.get(previous);
  else if(isRedoing&&this.edits.get(next)?.before===previous)change=this.edits.get(next);
  const forced=!!change;
  const move=(item,i,items)=>{
   const known=items?.get(item.id);
   if(known&&item.line===(isUndoing?known.after:known.before))return isUndoing?known.before:known.after;
   return trackedLine(i)??item.line;
  };
  const movedBookmarks=tracked.bookmarks.map((item,i)=>[move(item,i,change?.bookmarks),item.id]);
  this.bookmarks=new Map(movedBookmarks);
  tab.bookmarks=movedBookmarks.map(([line])=>line);
  tab.annotations=tab.annotations.map((item,i)=>({...item,line:move(item,tracked.bookmarks.length+i,change?.annotations)}));
  return forced;
 }
}

/** A validated insertion does not replace source text. Map untouched line
 * identities across inserted lines, including a target at column one. */
export function insertedLineMap(lines,line,column,endColumn,text){
 const delta=text.split('\n').length-1,result=new Map();
 for(const marked of lines){
  if(marked===line){
   if(column===1&&text.endsWith('\n'))result.set(marked,marked+delta);
   else if(column===endColumn&&(text.startsWith('\n')||!text))result.set(marked,marked);
   else throw Error('插入会拆开有书签或批注的内容行，请选择上一块之后或下一块之前。');
  }else result.set(marked,marked+(marked>line?delta:0));
 }
 return result;
}

/** Replace a previously verified block of the same kind and identity. Its opening
 * line identifies the same document object; inner source-line identities do
 * not survive an arbitrary configuration rewrite. */
export function replacedVerifiedBlockLineMap(lines,start,end,replacement){
 const delta=replacement.split('\n').length-(end-start+1),result=new Map();
 for(const marked of lines){
  if(marked>start&&marked<=end)throw Error('组件源码内的书签或批注无法安全定位，请先处理该标记或在副本编辑');
  result.set(marked,marked+(marked>end?delta:0));
 }
 return result;
}
