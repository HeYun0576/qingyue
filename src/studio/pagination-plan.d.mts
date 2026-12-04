export type PagePreferences={paper:'A4'|'Letter';orientation:'portrait'|'landscape';marginMm:number};
export const PAGE_BREAK_MARKDOWN:string;
export function pagePreferences(value:unknown):PagePreferences;
export type PhysicalBlock={height:number;heading?:boolean;break?:boolean;table?:{overhead:number;rows:number[]}};
export type PhysicalEntry={index:number;from?:number;to?:number};
export function planPhysicalSheets(blocks:PhysicalBlock[],budget:number):Array<{entries:PhysicalEntry[];overflow:boolean;breakAfter?:number}>;
