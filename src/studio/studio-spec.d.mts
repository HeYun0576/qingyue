export type Table = {columns:string[];rows:string[][]};
export type RichBlock = {kind:'echarts'|'dashboard'|'qingyue-ui';source:string;markdown:string};
export const MAX_SOURCE:number;
export function tableFromRows(input:unknown):Table;
export function parseTable(raw:string,format?:string):Table;
export function createChart(table:Table,settings:{type:string;title:string;category:number;value:number}):RichBlock;
export function createDashboard(table:Table,title:string):RichBlock;
export type CalculatorFields={label:string;unit:string;min:string;max:string;value:string;step:string};
export function createCalculator(settings:{title:string;inputs:CalculatorFields[];op:string;label:string;unit:string;decimals:string}):RichBlock;
