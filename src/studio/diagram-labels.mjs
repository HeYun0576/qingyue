import {MAX_MERMAID_BYTES} from '../renderer/diagram-guard.mjs';
// Limits come from the enclosing diagram/transaction; never trim a sentence
// to a magic number of characters. Filter active constructs, not languages.
const forbidden=/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069<>]|%%|ﬂ°|¶ß|\b(?:https?|file|data|javascript|vbscript|qingyue-file|blob):|url\s*\(|@import/iu;
export const timelineLabel={test:s=>typeof s==='string'&&s.length>0&&s.length<=MAX_MERMAID_BYTES&&!!s.trim()&&!forbidden.test(s)};
export const diagramLabel={test:s=>timelineLabel.test(s)&&!s.includes('|')};
export const timelinePeriod=s=>timelineLabel.test(s)&&!/^\s*(?:%|timeline\b|(?:title|section|accTitle|accDescr)(?:\s|$))/iu.test(s);
// Mermaid preprocesses numeric entities before its grammar, then decodes
// them on display. Quote/bracket/colon in a literal never becomes syntax.
const literalAscii=/^[A-Za-z0-9 ,.!?@%_+/-]$/u;
function encode(s,rule){
 if(!rule.test(s))throw Error('图形标签需要安全的单行文字；不可含链接、HTML、分隔符或图形指令。');
 return s.replace(/[\x20-\x7e]/gu,c=>literalAscii.test(c)?c:'#'+c.charCodeAt(0)+';');
}
function decode(s,rule){
 if(typeof s!=='string'||s.length>MAX_MERMAID_BYTES)return null;
 const raw=s.replace(/#(\d{1,3});/gu,(whole,n)=>{
  const num=Number(n),c=String.fromCharCode(num);
  return num>=32&&num<=126&&!literalAscii.test(c)&&String(num)===n?c:whole;
 });
 return rule.test(raw)&&encode(raw,rule)===s?raw:null;
}
export const encodeDiagramLabel=s=>encode(s,diagramLabel),decodeDiagramLabel=s=>decode(s,diagramLabel);
export const encodeTimelineLabel=s=>encode(s,timelineLabel);
// Plain pipes also occur in imported timeline source; unlike flow edges they
// are inert inside both a period and an event. Allow the original spelling.
export const decodeTimelineLabel=s=>decode(s.replaceAll('|','#124;'),timelineLabel);
