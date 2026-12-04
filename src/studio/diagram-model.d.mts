export type DiagramNode={id:string;label:string;shape:string};
export type DiagramEdge={from:string;to:string;style:string;label:string};
export type StructuredDiagram={family:'flow'|'sequence'|'state';direction:string;nodes:DiagramNode[];edges:DiagramEdge[];accent:string};
export function parseStructuredDiagram(source:string):StructuredDiagram|null;
export function structuredDiagramText(input:StructuredDiagram):string;
export const sequenceStyles:readonly (readonly [string,string])[];
