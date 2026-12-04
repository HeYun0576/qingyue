import type {DocumentCard,ParseDocument} from './document-layout.mjs';
export type BlockAlignment='left'|'center'|'right'|`x${number}`;
export type WorkspaceBlock=DocumentCard & {bodyEnd:number;media:boolean;width:number;align:BlockAlignment};
export type WorkspaceBlockOperation={type:'delete';line:number}|{type:'duplicate';line:number;id?:string}|{type:'move';line:number;target:number;before:boolean;position?:number;id?:string}|{type:'style';line:number;width:number;align:BlockAlignment;id?:string};
export function workspaceBlocks(source:string,parse:ParseDocument):WorkspaceBlock[];
export function planWorkspaceBlockChange(source:string,parse:ParseDocument,op:WorkspaceBlockOperation,markedLines?:readonly number[]):{source:string;lineMap:Map<number,number>};
export function changeWorkspaceBlock(source:string,parse:ParseDocument,op:WorkspaceBlockOperation):string;
export function refreshWorkspaceSnippet(source:string,parse:ParseDocument,newId:()=>string):string;
