import type {StudioAiComponent,StudioAiComponentResult} from './ai-operations.mjs';
export function describeAiFlow(source:string):StudioAiComponent|undefined;
export function applyAiFlow(source:string,commands:unknown[]):StudioAiComponentResult;
