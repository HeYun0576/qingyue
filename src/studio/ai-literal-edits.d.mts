import type {StudioAiState} from './ai-operations.mjs';
export type LiteralClarify={kind:'clarify';message:string};
export type StudioLiteralRequest={kind:'text';oldText:string;newText:string;line?:number}|{kind:'flow';labels:string[]}|LiteralClarify;
export type StudioLiteralPlan=LiteralClarify|{kind:'answer';message:string}|{kind:'edit';summary:string;operations:unknown[]};
export function studioLiteralRequest(prompt:string):StudioLiteralRequest|undefined;
export function planStudioLiteralEdit(request:StudioLiteralRequest,source:string,parse:(text:string)=>any[],state:StudioAiState,selection?:{start:number;end:number}):StudioLiteralPlan;
