import type {StudioAiComponent} from './ai-operations.mjs';
export function describeAiWhiteboard(input:unknown):StudioAiComponent|undefined;
export function applyAiWhiteboard(input:unknown,commands:unknown,convert:(elements:any[])=>any[]):{data:any;detail:string[];dirtyText:Set<string>;removals:number;disconnects:number};
export function encodeAiWhiteboard(binding:{id:string},data:unknown,id:string):string;
