const utf8=new TextEncoder();
export const MINDMAP_LAYOUTS=Object.freeze([
 ['mindMap','双向导图'],['logicalStructure','向右逻辑图'],['logicalStructureLeft','向左逻辑图'],
 ['organizationStructure','组织架构'],['catalogOrganization','目录树'],['fishbone','鱼骨图'],
 ['timeline','横向时间轴'],['verticalTimeline','纵向时间轴'],
]);
export function isMindMapLayout(value){return MINDMAP_LAYOUTS.some(([id])=>id===value);}
const valid=(condition,message)=>{if(!condition)throw Error(message);};
const plainObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const forbidden=new Set(['__proto__','prototype','constructor']);
const empty=v=>v==null||v===false||v===''||Array.isArray(v)&&v.length===0||plainObject(v)&&Object.keys(v).length===0;
const remote=/\b(?:https?:|file:|javascript:|vbscript:|data:|blob:)|url\s*\(|@import|<\s*\/?\s*(?:script|iframe|object|embed|img|svg|link|style)\b/i;
function validateSafeTree(root,maxNodes){
 const stack=[[root,0]];let n=0;
 while(stack.length){
  const [v,depth]=stack.pop();valid(++n<=maxNodes*80+1024&&depth<=110,'导图结构超限');
  if(v==null||typeof v==='boolean')continue;
  if(typeof v==='number'){valid(Number.isFinite(v)&&Math.abs(v)<=1e15,'导图数值无效');continue;}
  if(typeof v==='string'){valid(v.length<=32768&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f<>]|&(?:#\d+|#x[\da-f]+|lt|gt);/i.test(v)&&!remote.test(v),'导图包含 HTML、外链或控制字符');continue;}
  valid(Array.isArray(v)||plainObject(v),'导图数据无效');
  if(Array.isArray(v))valid(v.length<=8000,'导图数组超限');
  for(const [k,x] of Object.entries(v)){valid(!forbidden.has(k)&&k.length<=128,'导图包含不安全字段');stack.push([x,depth+1]);}
 }
}
const mapTextFields=new Set(['uid','text','fontFamily','fontWeight','fontStyle','textDecoration','textAlign','shape','lineStyle','lineDasharray','borderDasharray','color','fillColor','borderColor','lineColor','gradientStyle','startColor','endColor','gradientDir','nodeType','dir']);
const mapNumberFields=new Set(['fontSize','borderWidth','borderRadius','lineWidth','paddingX','paddingY','customTextWidth','customLeft','customTop','imgWidth','imgHeight','marginX','marginY']);
const mapBoolFields=new Set(['expand','isActive','richText','resetRichText','isRoot','gradient','isGeneralization','needUpdate']);
const mapUnsupported=new Set(['image','imageTitle','imageSize','icon','icons','hyperlink','hyperlinkTitle','note','tag','generalization','attachment','attachments','associativeLineTargets','associativeLineTargetControlOffsets','associativeLinePoint','associativeLineText','customData']);
function validateMindMapData(data){
  for(const [key,value] of Object.entries(data)){
    if(mapUnsupported.has(key)){valid(empty(value),'导图含不支持的扩展属性：'+key);continue;}
    if(mapBoolFields.has(key)){valid(value==null||typeof value==='boolean','导图布尔属性无效：'+key);if(key==='richText')valid(!value,'富文本导图暂不支持可编辑封装');continue;}
    if(mapNumberFields.has(key)){valid(value==null||typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=100000,'导图数值属性无效：'+key);continue;}
    if(mapTextFields.has(key)){
      if(key==='text')continue;
      if(key==='dir'){valid(value==null||value==='left'||value==='right','导图节点方向无效');continue;}
      // CSS-bearing values must be plain safe property tokens, never a CSS
      // declaration, URL, function with arbitrary text, or escaped sequence.
      if(value==null)continue;
      if(typeof value==='number'&&['fontWeight','lineDasharray','borderDasharray'].includes(key)){valid(Number.isFinite(value),'导图样式数值无效');continue;}
      valid(typeof value==='string'&&value.length<=256&&!/[\\;:{}<>@]/.test(value)&&!remote.test(value)&&!value.includes('//'),'导图样式属性无效：'+key);
      if(/[()]/.test(value))valid(/^rgba?\(\s*[\d.,%\s]+\)$/i.test(value),'导图样式函数无效：'+key);
      continue;
    }
    valid(empty(value),'导图包含未知属性：'+key+'；请仅插入快照');
  }
}


function budget(standalone){return standalone?{maxNodes:8000,maxBytes:4*1024*1024}:{maxNodes:500,maxBytes:192*1024};}
export function normalizePlainMindMap(input,standalone=false){
 const {maxNodes,maxBytes}=budget(standalone);
 const value=input?.root||input;
 const outerLayout=input?.root?input.layout:undefined;
 validateSafeTree(value,maxNodes);
 const json=JSON.stringify(value);valid(typeof json==='string'&&utf8.encode(json).length<=maxBytes,'导图源数据超过容量限制');
 const root=JSON.parse(json);if(outerLayout!==undefined&&isMindMapLayout(outerLayout)&&root.layout===undefined)root.layout=outerLayout;let count=0;
 function visit(node,depth){
  valid(plainObject(node)&&plainObject(node.data)&&depth<=50&&++count<=maxNodes,'导图树深度或节点数超限');
  for(const [key,value] of Object.entries(node)){
   if(key==='data'||key==='children')continue;
   if(key==='layout'&&depth===0){valid(isMindMapLayout(value),'导图布局无效');continue;}
   if(key==='smmVersion'&&depth===0){valid(typeof value==='string'&&/^\d+\.\d+\.\d+(?:-[a-z0-9.-]{1,32})?$/i.test(value),'导图库版本标记无效');delete node[key];continue;}
   if(key==='inserting'){valid(typeof value==='boolean','导图编辑状态无效');delete node[key];continue;}
   valid(false,'导图存在不支持的节点扩展：'+key);
  }
  valid(typeof node.data.text==='string'&&node.data.text.length<=4000,'导图节点文字无效');
  validateMindMapData(node.data);
  valid(node.children===undefined||Array.isArray(node.children),'导图子节点无效');
  for(const child of node.children||[])visit(child,depth+1);
 }
 visit(root,0);return root;
}
// The legacy rich-text engine is no longer loaded. For old complex documents
// construct a new plain tree from selected fields; never return raw HTML.
// A caller must explicitly confirm conversion and save to a different file.
export function convertLegacyMindMap(input,htmlToText){
 valid(typeof htmlToText==='function','缺少安全富文本转换器');
 let count=0;const omitted=new Set(),max=budget(true);
 function visit(node,depth){
  valid(plainObject(node)&&plainObject(node.data)&&depth<=50&&++count<=max.maxNodes,'导图树深度或节点数超限');
  const original=node.data;valid(typeof original.text==='string'&&original.text.length<=32768,'旧导图节点文字超限');
  let text=original.text;
  if(original.richText===true||/[<>]/.test(text)||/&(?:#\d+|#x[\da-f]+|lt|gt);/i.test(text)){text=htmlToText(text);omitted.add('富文本格式');}
  valid(typeof text==='string'&&text.length<=4000,'转换后的节点文字超限');
  const data={text};
  for(const [key,value] of Object.entries(original)){
   if(key==='text'||key==='richText')continue;
   if(forbidden.has(key))throw Error('旧导图包含不安全字段');
   if(empty(value))continue;
   if(mapTextFields.has(key)||mapNumberFields.has(key)||mapBoolFields.has(key)){
    try{validateMindMapData({[key]:value});validateSafeTree(value,1);data[key]=value;continue;}catch{}
   }
   omitted.add(key);
  }
  for(const key of Object.keys(node))if(!['data','children','smmVersion','inserting'].includes(key)){valid(!forbidden.has(key),'旧导图包含不安全字段');omitted.add(key);}
  valid(node.children===undefined||Array.isArray(node.children),'导图子节点无效');
  return {data,children:(node.children||[]).map(child=>visit(child,depth+1))};
 }
 const result=visit(input?.root||input,0);
 return {source:normalizePlainMindMap(result,true),omitted:[...omitted].slice(0,50),nodes:count};
}
