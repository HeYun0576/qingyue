type Annotation={id:string;line:number};
type MarkedDocument={bookmarks:number[];annotations:Annotation[]};
export class BlockMarkerHistory {
 version?:number;
 incoming?:unknown;
 sync(lines:readonly number[]):void;
 prepare(before:number,tab:MarkedDocument,map:ReadonlyMap<number,number>):void;
 onChange(next:number,isUndoing:boolean,isRedoing:boolean,before:number,tab:MarkedDocument,trackedLine:(index:number)=>number|undefined):boolean;
}
export function insertedLineMap(lines:readonly number[],line:number,column:number,endColumn:number,text:string):Map<number,number>;
export function replacedVerifiedBlockLineMap(lines:readonly number[],start:number,end:number,replacement:string):Map<number,number>;
