import type {StudioAiComponent,StudioAiComponentResult} from './ai-operations.mjs';
export function describeAiState(source:string):StudioAiComponent|undefined;
export function applyAiState(source:string,commands:unknown):StudioAiComponentResult;
