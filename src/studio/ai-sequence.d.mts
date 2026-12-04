import type {StudioAiComponent,StudioAiComponentResult} from './ai-operations.mjs';
export function describeAiSequence(source:string):StudioAiComponent|undefined;
export function applyAiSequence(source:string,commands:unknown[]):StudioAiComponentResult;
