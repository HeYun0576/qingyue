export type LayoutToken={level:number;type:string;map:number[]|null;info:string};
export type ParseDocument=(source:string)=>readonly LayoutToken[];
export type DocumentCard={start:number;end:number;raw:string;kind:string;info:string;line:number;movable:boolean;label:string};
export type LayoutOperation={type:'move';index:number;to:number}|{type:'replace';index:number;snippet:string}|{type:'delete';index:number}|{type:'insert';index:number|null;snippet:string};
export function scanDocument(source:string,parse:ParseDocument):DocumentCard[];
export function arrangeDocument(source:string,parse:ParseDocument,operation:LayoutOperation):{source:string;selected:number};
export const DOCUMENT_TEMPLATES:readonly {id:string;name:string;description:string;body:string}[];
export const BLOCK_TEMPLATES:readonly {name:string;body:string}[];
