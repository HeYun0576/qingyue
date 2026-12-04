import type {StudioAiContext} from './ai-operations.mjs';
export type StudioSemanticTarget={kind:string;quote?:string;anchor?:string;line?:number;ordinal?:number;hints?:string[]};
export type StudioSemanticIntent={kind:'edit';action:'modify'|'create';target:StudioSemanticTarget}|{kind:'chat'|'clarify';message:string};
export function resolveStudioSemanticTarget(source:string,parse:(s:string)=>any[],target:StudioSemanticTarget,pinned:number|null,prompt?:string):{message:string;line?:undefined}|{line:number;message?:undefined};
export function semanticModifyOps(block:StudioAiContext['blocks'][number]|undefined):string[];
export function guardStudioSemanticReply(reply:unknown,action:'modify'|'create',block:StudioAiContext['blocks'][number]|undefined,appendOnly:boolean,parse:(s:string)=>any[]):unknown;
