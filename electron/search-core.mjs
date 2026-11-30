// Literal search uses UTF-16 offsets (DOM/Monaco/textarea compatible), never evaluates user regex.
export const MAX_SEARCH_MATCHES = 10000;
export function literalExpression(query, matchCase = false) {
  if (typeof query !== 'string' || query.length === 0 || query.length > 512) return null;
  return new RegExp(query.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&'), matchCase ? 'gu' : 'giu');
}
export function findLiteral(text,query,matchCase=false,limit=MAX_SEARCH_MATCHES) {
  const expression=literalExpression(query,matchCase);
  const matches=[];
  if(!expression||limit<=0)return {matches,truncated:false};
  let found;
  while((found=expression.exec(text))!==null){
    if(matches.length>=limit)return {matches,truncated:true};
    matches.push({start:found.index,end:found.index+found[0].length});
  }
  return {matches,truncated:false};
}
export function wrapMatch(index,direction,length) {
  return length>0 ? ((index+direction)%length+length)%length : -1;
}
export function firstAtOrAfter(matches,offset) {
  let lo=0,hi=matches.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(matches[mid].end<=offset)lo=mid+1;else hi=mid;}
  return lo;
}
export function searchSnippet(line,start,end) {
  const left=Math.max(0,start-75), right=Math.min(line.length,Math.max(end,start+1)+105);
  return (left?'…':'')+line.slice(left,right)+(right<line.length?'…':'');
}
