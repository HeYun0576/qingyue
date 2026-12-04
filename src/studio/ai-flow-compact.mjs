import {parseStructuredDiagram} from './diagram-model.mjs';
import {decodeDiagramLabel} from './diagram-labels.mjs';
const label={test:s=>decodeDiagramLabel(s)!==null};

const shapes=[['([','])'],['((', '))'],['[[',']]'],['[(',')]'],['[',']'],['{','}'],['(',')']];
const reserved=/^(?:class|classDef|style|linkStyle|subgraph|end|click|direction|flowchart|graph|accTitle|accDescr)$/iu;
// This is a scanner for ONE conservative syntax extension: simple linear
// Mermaid chains with adjacent arrows or multiple operands on a line. It
// records original character spans; normalized statements are for parsing
// and verification only, never written back. No styles/directives/subgraphs.
export function readCompactFlow(source){
 const rows=source.split('\n');
 if(rows.length>160)return null;
 const header=rows.findIndex(s=>s.trim());
 if(header<0||!/^(?:graph|flowchart) (?:TD|TB|LR|BT|RL)$/u.test(rows[header].trim()))return null;
 const normalized=[rows[header].trim()],fragments=[];
 for(let i=header+1;i<rows.length;i++){
  const line=rows[i],trimmed=line.trim();
  if(!trimmed)continue;
  if(/^%% qy-studio-accent: #[\da-f]{6}$/iu.test(trimmed)){normalized.push(trimmed);continue;}
  let p=0;
  const space=()=>{while(line[p]===' '||line[p]==='\t')p++;};
  const operand=()=>{
   space();const start=p,m=/^[A-Za-z][A-Za-z0-9_]{0,30}/u.exec(line.slice(p));
   if(!m||reserved.test(m[0]))return null;
   const id=m[0];p+=id.length;
   const shape=shapes.find(([open])=>line.startsWith(open,p));
   if(shape){
    const [left,right]=shape,from=p+left.length,close=line.indexOf(right,from);
    if(close<0)return null;
    let text=line.slice(from,close);
    if(text.startsWith('"')&&text.endsWith('"'))text=text.slice(1,-1);
    if(!label.test(text)||text.includes('%%'))return null;
    p=close+right.length;
   }
   const raw=line.slice(start,p);
   fragments.push({row:i,start,raw,id});
   normalized.push(raw);
   return id;
  };
  let last=operand();if(!last)return null;
  while(true){
   space();
   if(p===line.length||line[p]===';'&&!line.slice(p+1).trim())break;
   const arrow=/^(-->|-\.->|==>)/u.exec(line.slice(p));
   if(!arrow)return null;
   p+=arrow[0].length;space();let edgeLabel='';
   if(line[p]==='|'){
    const end=line.indexOf('|',p+1);
    if(end<0)return null;
    edgeLabel=line.slice(p+1,end);
    if(!label.test(edgeLabel)||edgeLabel.includes('%%'))return null;
    p=end+1;
   }
   const next=operand();if(!next)return null;
   normalized.push(last+' '+arrow[0]+(edgeLabel?'|'+edgeLabel+'|':'')+' '+next);last=next;
  }
  if(fragments.length>130)return null;
 }
 const doc=parseStructuredDiagram(normalized.join('\n'));
 if(!doc||doc.nodes.length<2||doc.nodes.length+doc.edges.length>51||doc.edges.length!==doc.nodes.length-1)return null;
 const targets=new Set(),next=new Map();
 for(const e of doc.edges){
  if(e.from===e.to||next.has(e.from)||targets.has(e.to))return null;
  next.set(e.from,e.to);targets.add(e.to);
 }
 const heads=doc.nodes.filter(n=>!targets.has(n.id));
 if(heads.length!==1)return null;
 const seen=new Set();
 for(let k=heads[0].id;k!==undefined;k=next.get(k)){if(seen.has(k))return null;seen.add(k);}
 if(seen.size!==doc.nodes.length)return null;
 return {doc,header,compact:true,fragments,entries:rows.map((raw,index)=>({raw,index}))};
}
