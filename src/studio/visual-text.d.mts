export type InlineMark='strong'|'em'|'s'|'code';
export type InlineRun={text:string;marks:InlineMark[]};
export type VisualToken={type:string;level:number;tag:string;map:number[]|null;info:string;content:string;children?:VisualToken[]|null};
export type VisualParse=(source:string)=>readonly VisualToken[];
export type VisualTarget={key:string;kind:'heading'|'paragraph'|'list'|'cell'|'image'|'quote'|'task';line:number;start:number;end:number;raw:string;runs:InlineRun[];row?:number;column?:number;sourceLine?:number;checkAt?:number;checked?:boolean;toggle?:boolean};
export function readInlineRuns(raw:string):InlineRun[]|null;
export function visualTextTargets(source:string,parse:VisualParse):VisualTarget[];
export function applyVisualTextEdit(source:string,parse:VisualParse,target:VisualTarget,input:InlineRun[]):{source:string;start:number;end:number;text:string};
