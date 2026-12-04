/** Original workspace portraits: static vectors, no remote resources. IDs also preserve existing selections. */
export const WORKSPACE_PORTRAITS = [
 { id:'ink', title:'砚青', bg:'#e5e5f5', halo:'#f0effa', skin:'#edb18f', shadow:'#da8e71', hair:'#26253f', shirt:'#5c5a9d', trim:'#b7b4e6', fringe:'M24 44V34c0-13 8-21 21-21 12 0 21 7 22 20l-2 12-5 4-2-15c-9 2-15-1-19-7-2 7-7 11-12 12v10Z', back:'M23 55V35c0-15 9-24 23-24 15 0 23 10 23 25v17Z', extra:'<g fill="none" stroke="#514977" stroke-width="1.8"><rect x="29" y="42" width="13" height="9" rx="3"/><rect x="49" y="42" width="13" height="9" rx="3"/><path d="M42 45q4-3 7 0m-20-1-5-2m38 2 5-2"/></g>' },
 { id:'fern', title:'松野', bg:'#dcebe1', halo:'#eaf3ed', skin:'#bb7755', shadow:'#a35d41', hair:'#272e2b', shirt:'#40745f', trim:'#8ab599', fringe:'M24 46c-5-6-4-12-2-14-4-5 0-11 5-12 0-5 7-9 13-7 3-5 10-5 14-1 7-1 13 4 12 9 5 1 7 6 5 11l-4 12-7-6c-4 2-9-1-11-5-4 4-8 3-12 0-3 4-8 4-9 3l1 9Z', back:'M23 44V26h45v20Z', extra:'<circle cx="67" cy="53" r="2.4" fill="#f9d89b"/>' },
 { id:'moon', title:'晚棠', bg:'#f1e0ef', halo:'#faedf6', skin:'#f0bfaa', shadow:'#da988f', hair:'#433452', shirt:'#956290', trim:'#d5a6ce', fringe:'M23 50V38c0-14 8-24 23-24 12 0 22 8 23 22l-2 15-6-4-1-15c-7 3-13 1-18-5-3 6-7 9-14 11v12Z', back:'M22 44c0-21 8-31 24-31 17 0 24 12 24 29l2 26-14 7-12-8-16 8-12-7Z', extra:'<path d="m60 31 7 2m-8 1 7 2" stroke="#f5cbab" stroke-width="1.9" stroke-linecap="round"/>' },
 { id:'sun', title:'晴岚', bg:'#f6e7d3', halo:'#fff0db', skin:'#ecaa7d', shadow:'#cc805c', hair:'#6f4437', shirt:'#b4743e', trim:'#f0c27c', fringe:'M24 42c-4-10-1-20 7-24 11-7 25-4 32 3 4 4 6 13 3 22l-6 2-2-13c-6 4-18 2-22-4-2 4-5 6-9 8v8Z', back:'M23 49V31c0-12 9-20 23-20 14 0 23 8 23 24v14Z', extra:'<g fill="#a85f49"><circle cx="33" cy="50" r="1"/><circle cx="36" cy="51" r=".8"/><circle cx="57" cy="51" r=".8"/><circle cx="60" cy="50" r="1"/></g>' },
 { id:'wave', title:'澄海', bg:'#dcecf4', halo:'#edf6fa', skin:'#9b6149', shadow:'#784a3a', hair:'#242d3c', shirt:'#3f6d91', trim:'#92bad9', fringe:'M24 47c-3-5-3-12-1-16-1-9 6-16 14-17 5-4 12-3 17 0 8 0 13 6 14 13 5 4 3 13-1 20l-6-4v-9c-8 1-15-2-21-8-2 7-7 10-12 10v10Z', back:'M23 49V34c0-16 10-24 23-24 14 0 24 9 24 25v15Z', extra:'<path d="M41 58q5 2 10 0" fill="none" stroke="#f4c1a1" stroke-linecap="round" stroke-width="1"/>' },
 { id:'bloom', title:'桃枝', bg:'#f4dfe3', halo:'#fbedee', skin:'#edb79c', shadow:'#db927e', hair:'#613744', shirt:'#ac6978', trim:'#eab6bd', fringe:'M23 46V35c0-14 10-24 23-24 15 0 25 10 25 24l-4 12-6-3-2-11c-8 1-15-4-19-9-1 7-6 13-13 14v9Z', back:'M20 42c0-18 8-30 25-30 17 0 26 11 27 26l4 35-13 4-8-9-17 2-6 6-15-5Z', extra:'<g fill="#f7d59a"><circle cx="24" cy="51" r="2"/><circle cx="68" cy="51" r="2"/></g>' },
] as const;

type Portrait=(typeof WORKSPACE_PORTRAITS)[number];
export function workspacePortraitSvg(p:Portrait){
 return `<svg viewBox="0 0 92 92" aria-hidden="true" focusable="false">
 <rect width="92" height="92" fill="${p.bg}"/><circle cx="46" cy="42" r="35" fill="${p.halo}"/>
 <path d="${p.back}" fill="${p.hair}"/>
 <path d="M10 93c1-11 9-21 20-24l9-3h14l9 3c12 4 19 13 20 24Z" fill="${p.shirt}"/>
 <path d="M38 60h16v9l-8 7-8-7Z" fill="${p.shadow}"/>
 <path d="M35 70q11 15 22 0" fill="none" stroke="${p.trim}" stroke-width="2.5" stroke-linecap="round"/>
 <ellipse cx="27" cy="47" rx="4" ry="5" fill="${p.shadow}"/><ellipse cx="65" cy="47" rx="4" ry="5" fill="${p.shadow}"/>
 <path d="M27 35q0-13 19-13t19 13l-1 12c-1 12-9 19-18 19s-17-7-18-19Z" fill="${p.skin}"/>
 <path d="${p.fringe}" fill="${p.hair}"/>
 <path d="M34 40q3-2 6-1m12 0q3-1 6 1" fill="none" stroke="${p.hair}" stroke-width="1.4" stroke-linecap="round"/>
 <g fill="#292232"><ellipse cx="37" cy="46" rx="1.7" ry="2.1"/><ellipse cx="55" cy="46" rx="1.7" ry="2.1"/></g>
 <path d="m46 46-1 6h2" fill="none" stroke="${p.shadow}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
 <path d="M42 56q4 4 8 0" fill="none" stroke="#7d4444" stroke-width="1.4" stroke-linecap="round"/>
 ${p.extra}</svg>`;
}
