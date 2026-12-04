export function normalizePlainMindMap(input:unknown,standalone?:boolean):any;
export function convertLegacyMindMap(input:unknown,htmlToText:(html:string)=>string):{source:any;omitted:string[];nodes:number};
export const MINDMAP_LAYOUTS:ReadonlyArray<readonly [string,string]>;
export function isMindMapLayout(value:unknown):value is string;
