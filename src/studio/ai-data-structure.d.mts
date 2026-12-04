import type {StudioAiComponent,StudioAiComponentResult} from './ai-operations.mjs';
export function describeDataStructure(kind:string,source:string):{name:NonNullable<StudioAiComponent['structure']>;objects:StudioAiComponent['objects']}|undefined;
export function applyDataStructure(kind:string,source:string,commands:unknown,prompt?:string):StudioAiComponentResult;
export function applyDataStructureField(kind:string,source:string,cmd:unknown,prompt?:string):StudioAiComponentResult|undefined;
