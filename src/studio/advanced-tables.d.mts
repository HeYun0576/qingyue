import type { Table } from './studio-spec.mjs';
export type TablePart=Table & {title:string;note:string;};
export type AdvancedPlan={parts:TablePart[];write:(tables:Table[])=>string};
export function advancedTablePlan(kind:string,source:string):AdvancedPlan|null;
export function matchAdvancedTable(table:Table,columns:string[]):Table;
export function suggestAdvancedColumns(input:string[],expected:string[]):number[];
export function mapAdvancedTable(table:Table,columns:string[],indices:number[]):Table;
