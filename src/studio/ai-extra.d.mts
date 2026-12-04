import type {StudioAiComponent,StudioAiComponentResult} from './ai-operations.mjs';
export function describeAiExtra(source:string):StudioAiComponent|undefined;
export function applyAiExtra(source:string,commands:unknown[]):StudioAiComponentResult;
