export type Table = {columns:string[];rows:string[][]};
export type RichKind='echarts'|'graph'|'dashboard'|'qingyue-ui';
export type RichBlock = {kind:RichKind;source:string;markdown:string};
export type EditableComponent={kind:RichKind;source:string;label:string;startLine:number;endLine:number;original:string};
export const MAX_SOURCE:number;
export function tableFromRows(input:unknown):Table;
export function isChartWorksheetTruncated(sheet:ExcelSheetData):boolean;
export function assertFullChartWorksheet(sheet:ExcelSheetData):void;
export function xlsxChartRows(sheet:ExcelSheetData):string[][];
export function xlsxChartFormulaNote(sheet:ExcelSheetData):string;
export function parseTable(raw:string,format?:string):Table;
export class ChartCellError extends Error {row:number;column:number;}
export function hasChartData(table:Table,type:string):boolean;
export function suggestChartFields(table:Table,type:string):{category:number;value:number};
export function createChart(table:Table,settings:{type:string;title:string;category:number;value:number;values?:number[];filter?:{column:number;mode:string;query:string};aggregate?:string;sort?:string;legend?:boolean;colors?:string[];stack?:boolean;smooth?:boolean}):RichBlock;
export function createDashboard(table:Table,title:string):RichBlock;
export type CalculatorFields={label:string;unit:string;min:string;max:string;value:string;step:string};
export function createCalculator(settings:{title:string;inputs:CalculatorFields[];op:string;label:string;unit:string;decimals:string}):RichBlock;
export function editableRichBlocks(source:string,tokens:readonly {type:string;level:number;map:number[]|null;info:string;content:string}[]):EditableComponent[];
export function createExistingBlock(kind:RichKind,source:string,edits?:{title?:string;colors?:string[];legend?:boolean}):RichBlock;
export function simpleChartTable(source:string):Table|null;
export function replaceSimpleChartData(source:string,table:Table):RichBlock;

export function compileFormula(raw:string,variables:readonly string[]):unknown;
export type AdvancedInput=CalculatorFields&{id:string};
export type AdvancedOutput={label:string;unit:string;decimals:string;formula:string};
export function createAdvancedCalculator(settings:{title:string;inputs:AdvancedInput[];outputs:AdvancedOutput[]}):RichBlock;
export function mindMapSnapshot(data:unknown):RichBlock;
