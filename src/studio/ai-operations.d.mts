export type StudioAiScope='current'|'document';
export type StudioAiOp='replace'|'replaceCode'|'insertCode'|'delete'|'insertAfter'|'insertBefore'|'append'|'insertExample'|'insertTemplate'|'insertChart'|'insertChartFromPrompt'|'insertFlowchart'|'insertTimeline'|'changeChartType'|'editSvg'|'editComponent'|'layoutBlock'|'insertScene'|'insertLocalImage';
export type StudioAiBuiltinScene={id:string;title:string;kind:'whiteboard'|'mindmap'};
export type StudioAiLocalImage={id:'chosen-local-image';title:'当前选中的本机图片';kind:'localImage'};
export type StudioAiCatalogItem={id:string;title:string;kind:'example'|'template';markdown:string}|StudioAiBuiltinScene|StudioAiLocalImage;
export type StudioAiData={id:string;columns:[string,string];rows:Array<[string,number]>};
export type StudioAiDiagram={box:[number,number,number,number];objects:Array<{id:string;kind:string;labels:string[];connect:boolean;bounds?:[number,number,number,number]}>;links:Array<[string,string]>};
export type StudioAiComponentField={key:string;label:string;value:string;type?:'number'|'color';choices?:readonly (readonly [string,string])[]};
export type StudioAiComponent={kind:'sequence'|'data'|'mindmap'|'mindmapDiagram'|'state'|'flow'|'whiteboard'|'gantt'|'erDiagram'|'classDiagram'|'timeline';objects:Array<{id:string;label:string;fields:StudioAiComponentField[]}>;participants?:Array<[string,string]>;structure?:'categories'|'named'|'hierarchy'|'heatmap';derived?:'waterfall'|'pareto'};
export type StudioAiComponentResult={source:string;detail:string[];removals:number;disconnects:number};
export type StudioAiContext={
 scope:StudioAiScope;
 blocks:Array<{id:string;kind:string;line:number;text:string;editable:boolean;chartType?:'bar'|'line';diagram?:StudioAiDiagram;component?:StudioAiComponent;layout?:{media:boolean;width?:number;align?:string;pageBreak?:boolean}}>;
 canAppend:boolean;
 coverage?:{total:number;sent:number;withText:number};
 catalog:Array<Omit<StudioAiCatalogItem,'markdown'>>;
 data?:StudioAiData;
};
export type StudioAiState={readonly provider:StudioAiContext};
export type StudioAiPlanStep={type:StudioAiOp;editIndex?:number;target?:string;originalLine?:number;line:number;endLine:number;detail:string;removals?:number;disconnects?:number;componentKind?:string;diagramSource?:string};
export type StudioAiPlanResult={kind:'answer'|'clarify';message:string}|{
 kind:'edit';source:string;summary:string;steps:StudioAiPlanStep[];changedLines:number[];
 lineMap:Map<number,number>;edits:Array<{start:number;end:number;text:string}>;
};
export function buildStudioAiContext(source:string,parse:(value:string)=>any[],options:{line?:number;scope:StudioAiScope;catalog?:readonly StudioAiCatalogItem[];explicitData?:StudioAiData;dataOnly?:boolean;codeOnly?:boolean;lineRange?:{start:number;end:number};svg?:{describeAiSvg(source:string):StudioAiDiagram|undefined;applyAiSvg(source:string,commands:unknown):{source:string;detail:string[];removals:number;disconnects:number}};components?:{describeAiComponent(kind:string,source:string):StudioAiComponent|undefined;applyAiComponent(kind:string,source:string,commands:unknown,prompt?:string):StudioAiComponentResult}}):StudioAiState;
export function prepareStudioAiWhiteboard(source:string,state:StudioAiState,rawReply:unknown,prepare:(binding:{id:string;original:string;source:unknown},commands:unknown)=>Promise<StudioAiComponentResult&{asset?:{id:string;uri:string}}>):Promise<{token:object;asset?:{id:string;uri:string}}|undefined>;
export function prepareStudioAiSceneInsertion(source:string,state:StudioAiState,rawReply:unknown,prompt:string,prepare:(ref:StudioAiBuiltinScene|StudioAiLocalImage)=>Promise<{id?:string;source:string;asset?:{id:string;uri:string}}>):Promise<{token:object;asset?:{id:string;uri:string}}|undefined>;
export function applyStudioAiPlan(source:string,parse:(value:string)=>any[],state:StudioAiState,rawReply:unknown,markedLines?:readonly number[],whiteboardToken?:object,userPrompt?:string):StudioAiPlanResult;

export function resolveStudioAiCodeTarget(source:string,parse:(value:string)=>any[],line:number,quote?:string,exactRange?:{start:number;end:number}):number;
