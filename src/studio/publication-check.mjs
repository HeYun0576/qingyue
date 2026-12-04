import {MAX_MERMAID_BLOCKS,validateMermaidSource} from '../renderer/diagram-guard.mjs';
import {chartOption,calculatorSpec,parseRichJson} from '../renderer/rich-spec.mjs';
const kinds=new Set(['echarts','graph','dashboard','qingyue-ui','svg','mermaid']);
const normal=s=>s.replace(/\r\n?/g,'\n');
const byLocation=(a,b)=>a.line-b.line||Number(b.severity==='error')-Number(a.severity==='error');
const err=e=>e instanceof Error?e.message:String(e);
const closed=(lines,t)=>{const [a,b]=t.map||[];if(a===undefined||b===undefined||b-a<2)return false;const open=lines[a]?.match(/^[ \t>]*(\x60{3,}|~{3,})/),end=lines[b-1]?.match(/^[ \t>]*(\x60{3,}|~{3,})[ \t]*$/);return !!(open&&end&&open[1][0]===end[1][0]&&end[1].length>=open[1].length);};
function href(token,key){return token.attrGet?.(key)??token.attrs?.find(pair=>pair[0]===key)?.[1]??'';}
export function checkPublication(source,tokens,{assetIds=[],validateSvg}={}){
  const lines=normal(source).split('\n'),assets=new Set(assetIds),issues=[],seen=new Set();
  const add=(severity,code,line,message)=>{const key=code+':'+line+':'+message;if(issues.length>=200||seen.has(key))return;seen.add(key);issues.push({severity,code,line,message:String(message).slice(0,400)});};
  const anchors=new Set();let previousHeading=0,richCount=0,headingCount=0;
  for(const t of tokens){
    if(t.type==='heading_open'){
      const id=href(t,'id');if(id)anchors.add(id);
    }
  }
  for(const t of tokens){
    const line=(t.map?.[0]??0)+1;
    if(t.type==='heading_open'){
      headingCount++;const level=Number(t.tag?.slice(1));
      if(previousHeading&&level>previousHeading+1)add('warning','heading-level',line,'标题层级跳跃：H'+previousHeading+' → H'+level);
      previousHeading=level;
    }
    if(t.type==='fence'){
      const kind=t.info?.trim().split(/\s+/)[0]||'';
      // Nested list/quote marker syntax may require the Markdown parser's
      // container context. The explicit fence-close check is top-level only.
      if(t.level===0&&!closed(lines,t))add('error','unclosed-fence',line,'代码块未闭合');
      if(kinds.has(kind)&&kind!=='mermaid'){
        richCount++;
        if(richCount===33)add('error','rich-limit',line,'富组件超过每篇 32 个的渲染上限');
        try{
          if(kind==='echarts'||kind==='graph')chartOption(t.content,kind);
          else if(kind==='qingyue-ui')calculatorSpec(t.content);
          else if(kind==='dashboard'){
            const data=parseRichJson(t.content);
            if(!Array.isArray(data.metrics)||!data.metrics.length||data.metrics.length>24||data.metrics.some(m=>!m||typeof m.label!=='string'||!['number','string'].includes(typeof m.value)))throw Error('指标卡需要 1–24 个有效指标');
          }else if(kind==='svg'){
            if(t.content.length>512*1024)throw Error('SVG 超过 512 KiB');validateSvg?.(t.content);
          }
        }catch(e){add('error','rich-invalid',line,kind+' 配置错误：'+err(e));}
      }
    }
    if(t.type==='inline'){
      for(const child of t.children||[]){
        if(child.type==='image'){
          const src=href(child,'src');
          if(/^https?:\/\//i.test(src))add('warning','remote-image',line,'远程图片不会进入离线出版物');
          if(!child.content?.trim())add('warning','image-alt',line,'图片缺少替代说明');
        }
        if(child.type==='link_open'){
          const target=href(child,'href');
          if(target.startsWith('#')&&target.length>1&&!href(child,'class').includes('header-anchor')){
            let id=target.slice(1);try{id=decodeURIComponent(id);}catch{}
            if(!anchors.has(id)&&!/^fn(?:ref)?\d/i.test(id))add('warning','anchor-missing',line,'未找到文档内标题链接：'+target.slice(0,160));
          }
        }
      }
      // Managed image identifiers are exact; do not guess ordinary missing
      // references or perform filesystem/network requests during preflight.
      const raw=t.content||'';
      for(const child of t.children||[]){
        if(child.type!=='text')continue;
        for(const match of (child.content||'').matchAll(/!\[[^\]\n]*\]\[(qy-image-[a-f0-9]{64})\]/gi)){
          // Ignore code spans and escaped literal examples. The parser's text
          // token establishes that the reference did not resolve as an image.
          const candidate=match[0];
          let offset=raw.indexOf(candidate),unescaped=false;
          while(offset>=0){let slash=0;for(let i=offset-1;i>=0&&raw[i]==='\\';i--)slash++;if(slash%2===0){unescaped=true;break;}offset=raw.indexOf(candidate,offset+candidate.length);}
          if(unescaped&&!assets.has(match[1].toLowerCase()))add('error','asset-missing',line,'内嵌图片资源缺失：'+match[1].slice(0,25)+'…');
        }
      }
    }
  }
  if(!headingCount&&source.trim())add('warning','no-heading',1,'正文没有 Markdown 标题，无法生成目录');
  return issues.sort(byLocation);
}

// Use precisely the same input guard and cap as the actual renderer. The caller
// supplies a local syntax parser; checking never renders or fetches resources.
export async function checkPublicationMermaid(tokens,canParse,isCurrent=()=>true){
 const findings=[];let count=0;
 for(const token of tokens){
  if(token.type!=='fence'||token.info?.trim().split(/\s+/)[0]!=='mermaid')continue;
  if(!isCurrent())throw Error('正文已变化，请重新检查。');
  const line=(token.map?.[0]??0)+1;
  if(++count>MAX_MERMAID_BLOCKS){
   findings.push({severity:'error',code:'mermaid-limit',line,message:'Mermaid 图表超过每篇 '+MAX_MERMAID_BLOCKS+' 个的渲染上限。'});
   break;
  }
  let guarded;
  try{guarded=validateMermaidSource(token.content);}
  catch(error){
   findings.push({severity:'error',code:'mermaid-config',line,message:err(error)});
   continue;
  }
  const valid=await canParse(guarded);
  if(!isCurrent())throw Error('正文已变化，请重新检查。');
  if(!valid)findings.push({severity:'error',code:'mermaid-syntax',line,message:'Mermaid 图表语法无效，当前文档无法正常渲染此图。'});
 }
 return findings;
}
export function combinePublicationIssues(structural,mermaid){
 const issues=[...structural,...mermaid];
 return [...issues.filter(x=>x.severity==='error'),...issues.filter(x=>x.severity!=='error')].slice(0,200).sort(byLocation);
}
