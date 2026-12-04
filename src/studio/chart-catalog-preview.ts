// Offline vector thumbnails illustrate each chart's visual grammar. They never
// execute example code, fetch images, or instantiate live chart engines.
const ink='#5473de',mint='#4cafad',violet='#9478d6',sun='#eea364',soft='#e4ebfb',line='#c3cfe6';
const rect=(x:number,y:number,w:number,h:number,c=ink,r=2)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`;
const path=(d:string,c=ink,w=2)=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const dot=(x:number,y:number,r=3,c=ink)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const axis=path('M18 9v48h88M18 45h88M18 32h88M18 19h88',line,1);
const bar=(values:number[],c=ink)=>values.map((h,i)=>rect(24+i*17,56-h,10,h,c)).join('');
const box=(x:number,y:number,c=ink,w=19,h=9)=>rect(x,y,w,h,c,2);
const preview:Record<string,string>={
 'echarts-2':axis+bar([14,27,23,38,32]),
 'echarts-3':axis+[15,26,19,34].map((h,i)=>rect(24+i*20,56-h,6,h)+rect(31+i*20,53-h,6,h+3,mint)).join(''),
 'echarts-4':axis+[15,23,20,30,24].map((h,i)=>rect(24+i*17,56-h,10,h)+rect(24+i*17,47-h,10,9,mint)).join(''),
 'echarts-5':path('M28 11v46h76',line,1)+[32,66,51,78].map((w,i)=>rect(29,12+i*12,w,8,i%2?mint:ink)).join(''),
 'echarts-6':axis+path('M23 44l19-13 18 5 18-18 22-6')+path('M23 49l19-4 18-17 18 9 22-9',mint),
 'echarts-7':axis+`<path d="M23 44l19-13 18 5 18-18 22-6v43H23z" fill="${mint}" opacity=".26"/>`+path('M23 44l19-13 18 5 18-18 22-6',mint),
 'echarts-8':axis+bar([13,23,19,31,35],violet)+path('M25 42l18-16 18 4 18-13 22-9',mint),
 'echarts-9':`<circle cx="62" cy="33" r="17" fill="none" stroke="${soft}" stroke-width="11"/><circle cx="62" cy="33" r="17" fill="none" stroke="${ink}" stroke-width="11" stroke-dasharray="47 107" transform="rotate(-90 62 33)"/><circle cx="62" cy="33" r="17" fill="none" stroke="${mint}" stroke-width="11" stroke-dasharray="27 107" stroke-dashoffset="-50" transform="rotate(-90 62 33)"/>`,
 'echarts-10':axis+dot(30,44,3)+dot(46,40,5,mint)+dot(55,45,3,violet)+dot(59,27,6)+dot(73,32,4,violet)+dot(84,21,8,mint)+dot(99,13,4),
 'echarts-11':path('M62 7l25 18-10 27H47L37 25zM62 7v28m25-10L62 35m15 17L62 35m-15 17 15-17M37 25l25 10',line,1)+`<path d="M62 13l18 14-8 19-21-2-8-16z" fill="${mint}" fill-opacity=".42" stroke="${mint}" stroke-width="2"/>`,
 'echarts-12':Array.from({length:32},(_,i)=>rect(24+i%8*10,13+Math.floor(i/8)*10,8,8,[soft,'#c9dcf4','#a4bee8','#7f9cdf',ink][(i*17+Math.floor(i/8)*3)%5],1)).join(''),
 'echarts-13':axis+[15,21,38,27].map((h,i)=>path('M'+(32+i*19)+' 53V'+(48-h),ink,1)+rect(27+i*19,49-h,10,12, i%2?violet:mint)).join(''),
 'echarts-14':axis+rect(24,38,11,18)+rect(41,29,11,9,mint)+rect(58,29,11,4,sun)+rect(75,16,11,17,mint)+rect(92,16,11,40,violet),
 'echarts-15':[54,43,31,20].map((w,i)=>`<path d="M${62-w/2} ${10+i*12}h${w}l-4 9h${-(w-8)}z" fill="${[ink,mint,violet,sun][i]}"/>`).join(''),
 'echarts-16':path('M24 20C61 20 66 45 100 45',mint,8)+path('M24 46C62 46 66 20 100 20',violet,7)+path('M24 22C56 22 59 25 100 24',ink,5)+rect(20,13,5,17)+rect(20,40,5,13,violet)+rect(100,12,5,19,violet)+rect(100,40,5,12,mint),
 'echarts-17':path('M38 48a24 24 0 1 1 48 0',line,6)+path('M38 48a24 24 0 0 1 32-22',mint,6)+path('M62 48l14-15',ink,2)+dot(62,48,4),
 'echarts-18':rect(21,12,44,42,ink)+rect(68,12,34,22,mint)+rect(68,37,19,17,violet)+rect(90,37,12,17,sun),
 'echarts-19':path('M34 33h16m0-16v31m0-31h23m-23 31h23m-7-31v14m0 0h24',line,1.4)+box(17,29)+box(73,12,mint)+box(73,44,mint)+box(90,27,violet,13),
 'echarts-20':`<circle cx="62" cy="33" r="22" fill="none" stroke="${soft}" stroke-width="7"/><circle cx="62" cy="33" r="22" fill="none" stroke="${mint}" stroke-width="7" stroke-dasharray="45 9 29 11 21 23" transform="rotate(-90 62 33)"/><circle cx="62" cy="33" r="12" fill="none" stroke="${violet}" stroke-width="9" stroke-dasharray="37 3 31 4"/>`,
 'echarts-21':axis+[13,19,13,22,18,26].map((h,i)=>{const x=30+i*13,y=44-i*4;return path(`M${x} ${y-h+8}v${h+3}`,i%2?sun:mint,1.3)+rect(x-3,y-h+12,6,h-5,i%2?sun:mint,1)}).join(''),
 'echarts-22':axis+[7,15,30,38,25,14,5].map((h,i)=>rect(24+i*11,56-h,10,h,violet,1)).join(''),
 'echarts-23':axis+bar([38,28,20,14,10],mint)+path('M29 40l17-10 17-9 17-6 17-5',ink),
 'graph-24':path('M62 9l26 11 8 23-34 11-34-11 8-23zM36 20l52 0M28 43h68M62 9v45',line,1.2)+[[62,9],[88,20],[96,43],[62,54],[28,43],[36,20]].map(([x,y],i)=>dot(x,y,4,i%2?mint:ink)).join(''),
 'graph-25':path('M58 32l-28-13m28 13L28 46m30-14 31-17m-31 17 31 18m-31-18 46 2m-74-15 13-8m46 39 11-5',line,1.2)+dot(58,32,6)+dot(30,19,4,mint)+dot(28,46,4,mint)+dot(89,15,4,violet)+dot(89,50,4,violet)+dot(104,34,3,mint)+dot(43,11),
 'mermaid-26':path('M62 16v11m0 20v7m-12-17H33m41 0h17',line,1.5)+box(48,7,mint,28)+`<path d="M62 25l14 12-14 12-14-12z" fill="${ink}"/>`+box(15,33,violet)+box(89,33,sun)+box(51,53,mint,22,7),
 'mermaid-27':path('M38 18v38m49-38v38M39 27h46l-4-3m5 14H40l4-3m-5 14h46l-4-3',ink,1.2)+box(23,8,mint,30)+box(72,8,violet,30),
 'mermaid-28':axis+rect(25,13,25,7)+rect(42,24,35,7,violet)+rect(68,35,35,7,mint)+rect(82,46,22,7),
 'mermaid-29':path('M31 33h16m26 0h17M60 38q0 16-28 10m57-19Q72 8 62 25',line,1.5)+dot(25,33,5,mint)+box(45,28,ink,29,11)+dot(95,33,5,violet),
 'mermaid-30':path('M62 27v10m-29 0h57m-57 0v6m57-6v6',line,1.3)+[ [49,7],[20,41],[77,41]].map(([x,y],i)=>rect(x,y,27,17,soft)+rect(x,y,27,5,i?mint:ink)+path(`M${x+4} ${y+9}h19m-19 4h16`,line,1)).join(''),
 'mermaid-31':path('M49 20h27m-14 0v25m0 0h12m-20-25 4 4m15-4-4 4',ink,1.5)+[[23,10],[74,10],[74,39]].map(([x,y],i)=>rect(x,y,28,16,soft)+rect(x,y,28,5,i?mint:ink)+path(`M${x+4} ${y+9}h20m-20 4h14`,line,1)).join(''),
 'mermaid-32':path('M53 32Q39 10 31 11m22 21q-14 20-22 20m42-20q12-20 19-21m-19 21q12 20 19 20',line,1.6)+box(50,25,ink,24,14)+box(13,7,mint,23)+box(13,47,violet,23)+box(88,7,violet,23)+box(88,47,mint,23),
 'mermaid-33':path('M19 37h87m-73 0V20m28 17V16m28 21V24',ink,1.4)+dot(33,37,4)+dot(61,37,4,mint)+dot(89,37,4,violet)+box(26,12,ink,14,6)+box(54,7,mint,14,6)+box(82,16,violet,14,6),
 'svg-1':rect(21,11,81,42,soft,4)+path('M46 31h10m13 0h10m-17 3v11',line,1.3)+box(25,24,ink,21,14)+box(51,24,mint,21,14)+box(77,24,violet,21,14)+rect(46,44,32,5,line),
 'svg-34':path('M31 23l31 21 30-21m-61 0h61M31 23v22m61-22v22',line,1.3)+dot(31,23,6)+dot(31,45,4,mint)+dot(62,44,6,violet)+dot(92,23,6)+dot(92,45,4,mint),
 'svg-35':path('M30 22v20m21-20v20m21-20v20m21-20v20',line,1.4)+[ink,ink,mint,violet].map((c,i)=>box(22+i*21,12,c,16,10)+box(22+i*21,41,i===1?sun:c,16,10)).join(''),
 'svg-36':rect(21,13,28,42,soft,4)+rect(74,13,28,42,soft,4)+box(26,24,ink,18)+box(26,39,violet,18)+box(79,29,mint,18,14)+path('M53 34h16l-5-4m5 4-5 4',ink,1.6),
 'dashboard-37':rect(21,10,82,48,soft,5)+rect(25,14,74,6,ink)+rect(25,24,34,29,'#fff')+rect(63,24,36,13,'#fff')+rect(63,41,36,12,'#fff')+path('M29 48l8-7 8 3 9-11',mint,1.6)+path('M70 31h21m-21 16h16',violet,1.6),
 'dashboard-38':rect(21,10,82,48,soft,5)+[ink,mint,violet].map((c,i)=>box(25+i*25,15,c,23,11)).join('')+rect(25,30,73,23,'#fff')+path('M30 47h58m-54-4h11m4-4h17m4-4h16',mint,2),
 'qingyue-ui-39':rect(20,10,84,48,soft,5)+rect(24,15,28,38,'#fff')+rect(28,20,20,4,line)+rect(28,28,20,4,line)+rect(28,42,20,6,ink)+path('M60 47h37m-32-2V36m11 9V29m11 16V22',mint,3),
 'qingyue-ui-40':rect(20,10,84,48,soft,5)+rect(24,15,76,9,'#fff')+path('M30 19h63',line,1)+dot(69,19,3)+rect(24,28,76,25,'#fff')+path('M28 46l12-1 7-11 8 2 8 8 10-2 7-10 15 5',violet,1.9),
 'quick-pie':`<path d="M62 9a24 24 0 1 0 24 24H62z" fill="${ink}"/><path d="M66 7a24 24 0 0 1 24 22H66z" fill="${mint}"/>`,
};
const quick:Record<string,string>={bar:'echarts-2',line:'echarts-6',donut:'echarts-9',scatter:'echarts-10',area:'echarts-7',pie:'quick-pie',timeline:'mermaid-33',gantt:'mermaid-28',graph:'graph-25',sankey:'echarts-16'};
export function chartPreview(id:string){
 const body=preview[id]??preview[quick[id]]??preview['svg-1'];
 return `<svg viewBox="0 0 124 66" width="124" height="66" aria-hidden="true" focusable="false">${body}</svg>`;
}
