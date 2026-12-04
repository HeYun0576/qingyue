export type StudioAiIntentMode='auto'|'chat'|'edit';
export function routeStudioAiPrompt(input:string,followEdit?:boolean,mode?:StudioAiIntentMode):{kind:'chat'|'edit';text:string};
export const STUDIO_AI_SEMANTIC_SCOPE_LABEL:'语义定位 · 先仅发送指令';
export function studioAiSemanticMayEdit(input:string):boolean;
export function studioAiHasScopedKeep(input:unknown):boolean;
export function studioAiTurnRoute(input:string,options?:{followEdit?:boolean;mode?:StudioAiIntentMode;bound?:boolean;columns?:boolean}):{kind:'chat'|'edit'|'semantic';text:string};
export function studioAiChartColumnTask(input:string):boolean;
export function studioAiEditScope(prompt:string,boundElement?:boolean,chosenColumns?:boolean):'current'|'document';

export function studioAiCodeRequest(input:unknown):{instruction:string;quote:string}|undefined;
export function isStudioLocalClear(input:unknown):boolean;

export function studioAiLineRange(input:unknown):{start:number;end:number;code?:true}|undefined;
export function studioAiLineScopeLabel(range:{start:number;end:number}):string;
export const STUDIO_AI_FLOWCHART_SCOPE_LABEL:'仅目标流程图';
export function studioAiFlowchartRequest(input:unknown):boolean;
export function hasStudioAiLineAddress(input:unknown):boolean;
