export type PublicationIssue={severity:'error'|'warning';code:string;line:number;message:string};
export type CheckToken={type:string;level:number;tag:string;map:number[]|null;info:string;content:string;children?:CheckToken[]|null;attrs?:string[][]|null;attrGet?:(key:string)=>string|null};
export function checkPublication(source:string,tokens:readonly CheckToken[],options?:{assetIds?:Iterable<string>;validateSvg?:(source:string)=>unknown}):PublicationIssue[];
export function checkPublicationMermaid(tokens:readonly CheckToken[],canParse:(source:string)=>Promise<boolean>,isCurrent?:()=>boolean):Promise<PublicationIssue[]>;
export function combinePublicationIssues(structural:readonly PublicationIssue[],mermaid:readonly PublicationIssue[]):PublicationIssue[];
