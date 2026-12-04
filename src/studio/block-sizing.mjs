export const absoluteMediaMinimum=250;
export const minBlockPercent=basis=>Math.min(100,Math.max(25,Math.ceil(100*absoluteMediaMinimum/Math.max(1,basis))));
export const alignmentRatio=align=>align==='left'?0:align==='right'?1:align==='center'?.5:Math.min(1,Math.max(0,Number(align.slice(1))/100||0));
export function widthForDrag(width,basis,align,delta){
 const fraction=alignmentRatio(align),slope=fraction>.5?-fraction:1-fraction;
 const min=minBlockPercent(basis);
 return Math.round(Math.min(100,Math.max(min,Math.max(width,min)+100*delta/Math.max(1,basis)/slope)));
}
