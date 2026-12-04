const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
export const chartHeight=w=>clamp(Math.round(w*.63),178,360);

const one=value=>Array.isArray(value)?value.length===1?value[0]:null:value;
const mapOne=(original,value)=>Array.isArray(original)?[value]:value;
const pixels=(value,fallback)=>typeof value==='number'&&Number.isFinite(value)?value:fallback;
const verticalPadding=(value,fallback)=>{
 if(typeof value==='number')return 2*clamp(value,0,24);
 if(Array.isArray(value))return clamp(pixels(value[0],fallback),0,24)+clamp(pixels(value[2]??value[0],fallback),0,24);
 return fallback*2;
};
// Auto-position only a single Cartesian chart's default header. Authored
// title anchors, non-default legend placement and complex grids are kept.
export function fitDefaultChartHeader(source,chart=source){
 const originalTitle=one(source.title),originalLegend=one(source.legend),originalGrid=one(source.grid);
 if(!source.xAxis||!source.yAxis||Array.isArray(source.grid)&&source.grid.length!==1
   ||!originalTitle||!originalLegend||originalTitle.show===false||originalLegend.show===false
   ||!(originalTitle.text||originalTitle.subtext)||originalLegend.orient==='vertical'
   ||originalTitle.top!=null||originalTitle.bottom!=null||originalLegend.bottom!=null
   ||originalLegend.top!=null&&!(typeof originalLegend.top==='number'&&originalLegend.top>=0&&originalLegend.top<=16)
   ||originalGrid?.top!=null&&typeof originalGrid.top!=='number')return chart;
 const title=one(chart.title),legend=one(chart.legend),grid=one(chart.grid)||{};
 const titleTop=4,pad=verticalPadding(title.padding,5),familyHeight=(value,style,fallback)=>{
   if(typeof value!=='string'||!value)return 0;
   const font=clamp(pixels(style?.fontSize,fallback),8,48);
   const line=pixels(style?.lineHeight,Math.ceil(font*1.18));
   return clamp(line,8,60)*Math.min(3,value.split('\n').length);
 };
 const main=familyHeight(title.text,title.textStyle,18),sub=familyHeight(title.subtext,title.subtextStyle,12);
 const legendTop=titleTop+pad+main+sub+(main&&sub?clamp(pixels(title.itemGap,10),0,30):0)+5;
 const legendHeight=verticalPadding(legend.padding,5)+Math.max(
   clamp(pixels(legend.itemHeight,14),6,32),familyHeight('图例',legend.textStyle,12));
 const gridTop=Math.max(pixels(grid.top,0),legendTop+legendHeight+8);
 return {...chart,
   title:mapOne(chart.title,{...title,top:titleTop}),
   legend:mapOne(chart.legend,{...legend,top:legendTop,bottom:null}),
   grid:mapOne(chart.grid,{...grid,top:gridTop})};
}

// Return a render-only copy. Never rewrite the persisted chart configuration.
export function fitChartOption(source,width,height=chartHeight(width)){
 const chart=structuredClone(source);
 const compact=width<425,tiny=width<285;
 const titles=Array.isArray(chart.title)?chart.title:chart.title?[chart.title]:[];
 const legends=Array.isArray(chart.legend)?chart.legend:chart.legend?[chart.legend]:[];
 const hasTitle=titles.some(t=>t.show!==false&&(t.text||t.subtext));
 const hasLegend=legends.some(l=>l.show!==false);
 const patchTitle=t=>({...t,textStyle:{...t.textStyle,width:Math.max(86,width-40),overflow:'truncate',...(compact?{fontSize:tiny?12:14}:{})},
  subtextStyle:{...t.subtextStyle,width:Math.max(86,width-40),overflow:'truncate',...(compact?{fontSize:11}:{})}});
 if(titles.length&&compact)chart.title=Array.isArray(chart.title)?titles.map(patchTitle):patchTitle(titles[0]);
 const legend=l=>l.show===false?l:{...l,type:'scroll',pageIconSize:10,left:8,right:8,top:hasTitle?32:6,bottom:null,textStyle:{...l.textStyle,fontSize:tiny?10:11,width:tiny?57:94,overflow:'truncate'},itemHeight:8,itemWidth:12};
 if(legends.length&&compact)chart.legend=Array.isArray(chart.legend)?legends.map(legend):legend(legends[0]);
 const axis=a=>({...a,axisLabel:{...a.axisLabel,hideOverlap:true,...(compact?{fontSize:tiny?9:10,margin:tiny?4:6,...(a.type==='category'||Array.isArray(a.data)?{interval:'auto',width:tiny?44:66,overflow:'truncate'}:{})}:{})},
  ...(compact&&a.name?{nameTruncate:{...a.nameTruncate,maxWidth:tiny?54:95}}:{})});
 for(const k of ['xAxis','yAxis'])if(chart[k])chart[k]=Array.isArray(chart[k])?chart[k].map(axis):axis(chart[k]);
 if(compact&&(chart.xAxis||chart.yAxis)){
  const gridCount=Array.isArray(chart.grid)?chart.grid.length:1;
  const sliders=(Array.isArray(chart.dataZoom)?chart.dataZoom:chart.dataZoom?[chart.dataZoom]:[])
   .filter(z=>z.type==='slider'&&z.show!==false&&z.orient!=='vertical');
  const yAxes=Array.isArray(chart.yAxis)?chart.yAxis:chart.yAxis?[chart.yAxis]:[];
  const axesHaveName=yAxes.some(a=>a.name);
  const reserveTop=hasTitle?(hasLegend?72:axesHaveName?52:44):hasLegend?43:axesHaveName?32:23;
  const realHeight=Math.max(1,Number.isFinite(height)?height:chartHeight(width));
  const topLimit=Math.min(110,Math.floor(realHeight*(hasTitle&&hasLegend ? .32 : .30)));
  const sliderReserve=sliders.length?Math.max(...sliders.map(z=>(typeof z.bottom==='number'?z.bottom:10)+(typeof z.height==='number'?z.height:20)+20)):0;
  const bottomLimit=Math.min(100,Math.floor(realHeight*(sliders.length ? .30 : .23)));
  const scalar=(value,fallback)=>typeof value==='number'&&Number.isFinite(value)?value:fallback;
  const grid=g=>{
   const leftLimit=Math.min(42,Math.max(12,Math.round(width*.18)));
   const rightLimit=Math.min(36,Math.max(9,Math.round(width*.15)));
   const base={...g,left:Math.min(scalar(g.left,42),leftLimit),right:Math.min(scalar(g.right,36),rightLimit),
    outerBoundsMode:'same',outerBoundsContain:'all'};
   // Multiple grids are laid out together by the author. Preserve their
   // individual vertical geometry, instead of stacking them at one offset.
   if(gridCount>1)return {...g,outerBoundsMode:'same',outerBoundsContain:'all'};
   return {...base,top:Math.max(0,Math.min(topLimit,Math.max(reserveTop,scalar(g.top,reserveTop)))),
    bottom:Math.max(0,Math.min(bottomLimit,Math.max(sliderReserve,scalar(g.bottom,28))))};
  };
  chart.grid=Array.isArray(chart.grid)?chart.grid.map(grid):grid(chart.grid||{});
 }
 if(compact){
  const series=s=>{
   if(s.type==='sankey'){
    // Fixed margins from the original wide drawing can consume the entire
    // compact canvas. Preserve a positive layout area for both orientations.
    const {width:_fixedWidth,height:_fixedHeight,...item}=s;
    const nodeLimit=Math.max(4,Math.round(width*(tiny?.06:.055)));
    return {...item,left:'8%',right:tiny?'26%':'22%',top:hasTitle?36:18,bottom:18,
     nodeWidth:Math.min(typeof item.nodeWidth==='number'?item.nodeWidth:16,nodeLimit),
     nodeGap:Math.min(typeof item.nodeGap==='number'?item.nodeGap:14,tiny?12:16),
     label:{...item.label,fontSize:tiny?9:10,width:Math.max(15,Math.round(width*.21)),overflow:'truncate'}};
   }
   if(s.type==='graph'||s.type==='tree')return {...s,left:'10%',right:'10%',label:{...s.label,fontSize:tiny?9:10,width:tiny?54:78,overflow:'truncate'}};
   if(s.type==='pie'||s.type==='funnel'){
    const label={...s.label,fontSize:tiny?9:10,overflow:'truncate',width:Math.round(width*.22)};
    return {...s,label,labelLayout:{...s.labelLayout,hideOverlap:true}};
   }
   return s.label?{...s,label:{...s.label,fontSize:Math.min(s.label.fontSize||11,tiny?9:10)},labelLayout:{...s.labelLayout,hideOverlap:true}}:s;
  };
  chart.series=Array.isArray(chart.series)?chart.series.map(series):series(chart.series);
 }
 return fitDefaultChartHeader(source,chart);
}
