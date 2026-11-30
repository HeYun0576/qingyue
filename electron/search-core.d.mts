export type SearchMatch = {start:number;end:number};
export const MAX_SEARCH_MATCHES:number;
export function literalExpression(query:string,matchCase?:boolean):RegExp|null;
export function findLiteral(text:string,query:string,matchCase?:boolean,limit?:number):{matches:SearchMatch[];truncated:boolean};
export function wrapMatch(index:number,direction:number,length:number):number;
export function firstAtOrAfter(matches:SearchMatch[],offset:number):number;
export function searchSnippet(line:string,start:number,end:number):string;
