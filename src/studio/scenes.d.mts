export type SceneKind='whiteboard'|'mindmap';
export type SceneToken={type:string;level:number;map:number[]|null;info:string};
export type SceneCandidate={id:string;payload:string;kind:SceneKind;startLine:number;endLine:number;snapshot:string;original:string};
export type SceneBinding=SceneCandidate&{source:any};
export function sceneId():string;
export function normalizeScene(kind:SceneKind,input:unknown):any;
/** Offline library normalization only; document encoding remains limited to 192 KiB. */
export function normalizeScene(kind:'whiteboard',input:unknown,options:{maxWhiteboardBytes:number}):any;
export function encodeScene(kind:SceneKind,id:string,input:unknown,snapshot:string):{id:string;kind:SceneKind;source:any;snapshot:string;definition:string;snippet:string};
export function sceneCandidates(source:string,tokens:readonly SceneToken[]):SceneCandidate[];
export function sceneBindings(source:string,tokens:readonly SceneToken[]):SceneBinding[];
export function verifySceneWrite(before:string,after:string,parse:(source:string)=>readonly SceneToken[],id:string,oldBinding?:SceneBinding):SceneBinding;

export function createPlainMindMap(MindMap:any,options:any):any;
