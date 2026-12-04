// Shared bounded configuration for Studio publishing; no user-provided HTML or CSS.
export const PUBLICATION_PRESETS={
  report:{name:'商务报告',paper:'A4',orientation:'portrait',marginMm:20,fontPt:11,lineHeight:1.65,accent:'blue',cover:true,toc:true,headingNumbers:true,captions:true,pageNumbers:true},
  academic:{name:'学术报告',paper:'A4',orientation:'portrait',marginMm:25,fontPt:12,lineHeight:1.8,accent:'ink',cover:true,toc:true,headingNumbers:true,captions:true,pageNumbers:true},
  minimal:{name:'简洁文档',paper:'A4',orientation:'portrait',marginMm:20,fontPt:11,lineHeight:1.55,accent:'teal',cover:false,toc:false,headingNumbers:false,captions:false,pageNumbers:true},
};
export const PUBLICATION_COLORS={blue:'#2452a2',ink:'#263242',teal:'#12776c'};
const enumValue=(value,allowed,name)=>{if(!allowed.includes(value))throw Error(name+' 参数无效');return value;};
function plain(value,name,max=160){
  if(typeof value!=='string'||value.length>max||/[\x00-\x1f\x7f]/.test(value))throw Error(name+' 必须为不超过 '+max+' 字符的单行文字');
  return value.trim();
}
export function normalizePublication(input){
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('出版参数无效');
  const result={};
  for(const key of ['title','subtitle','author','organization','date','header','footer'])result[key]=plain(input[key]??'',key,key==='subtitle'?240:160);
  result.watermark=plain(input.watermark??'','水印',60);
  const logo=input.logoPng??'';
  if(typeof logo!=='string'||logo.length>2*1024*1024||logo&&(logo.length%4!==0||!/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(logo)))throw Error('Logo 必须为不超过 2 MiB 编码的 PNG');
  result.logoPng=logo;
  if(!result.title)throw Error('请输入报告标题');
  result.paper=enumValue(input.paper,['A4','Letter'],'纸型');
  result.orientation=enumValue(input.orientation,['portrait','landscape'],'方向');
  result.marginMm=enumValue(input.marginMm,[15,20,25,30],'页边距');
  result.fontPt=enumValue(input.fontPt,[10,11,12,13,14],'正文字号');
  result.lineHeight=enumValue(input.lineHeight,[1.4,1.55,1.65,1.8,2],'行距');
  result.accent=enumValue(input.accent,Object.keys(PUBLICATION_COLORS),'主题色');
  for(const key of ['cover','toc','headingNumbers','captions','pageNumbers']){
    if(typeof input[key]!=='boolean')throw Error(key+' 参数无效');
    result[key]=input[key];
  }
  return result;
}
export function publicationStyle(input){
  const {paper,orientation,marginMm,fontPt,lineHeight,accent,cover,toc,headingNumbers,captions,pageNumbers}=normalizePublication({...input,title:input.title||'样式'});
  return {paper,orientation,marginMm,fontPt,lineHeight,accent,cover,toc,headingNumbers,captions,pageNumbers};
}
export function publicationGeometry(input){
  const p=normalizePublication(input);
  const size=p.paper==='A4'?[210,297]:[215.9,279.4];
  const [widthMm,heightMm]=p.orientation==='landscape'?[size[1],size[0]]:size;
  const twips=mm=>Math.round(mm/25.4*1440);
  return {widthMm,heightMm,contentWidthMm:widthMm-2*p.marginMm,contentHeightMm:heightMm-2*p.marginMm,widthTwips:twips(widthMm),heightTwips:twips(heightMm),marginTwips:twips(p.marginMm),contentWidthTwips:twips(widthMm-2*p.marginMm)};
}
export function escapePublicationText(value){
  return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
export function pdfPublicationOptions(input){
  const p=normalizePublication(input),margin=p.marginMm/25.4,esc=escapePublicationText;
  const head='<div style="font-size:8pt;color:#64748b;width:100%;padding:0 '+p.marginMm+'mm;box-sizing:border-box;text-align:left">'+esc(p.header)+'</div>';
  const foot='<div style="font-size:8pt;color:#64748b;width:100%;padding:0 '+p.marginMm+'mm;box-sizing:border-box;display:flex;justify-content:space-between"><span>'+esc(p.footer)+'</span><span>'+(p.pageNumbers?'<span class="pageNumber"></span> / <span class="totalPages"></span>':'')+'</span></div>';
  return {printBackground:true,pageSize:p.paper,landscape:p.orientation==='landscape',preferCSSPageSize:true,margins:{top:margin,bottom:margin,left:margin,right:margin},displayHeaderFooter:!!(p.header||p.footer||p.pageNumbers),headerTemplate:head,footerTemplate:foot};
}
export function headingNumbers(levels){
  const stack=[],result=[];let roots=0;
  for(const level of levels){
    if(!Number.isInteger(level)||level<1||level>6)throw Error('标题级别无效');
    while(stack.length&&stack.at(-1).level>=level)stack.pop();
    const parent=stack.at(-1),n=parent?++parent.children:++roots;
    const path=parent?[...parent.path,n]:[n];stack.push({level,path,children:0});result.push(path.join('.'));
  }
  return result;
}
