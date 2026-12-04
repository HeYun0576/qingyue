import {ChartCellError,type Table} from './studio-spec.mjs';
export type NetworkSection='nodes'|'links';
export type NetworkKind=NetworkSection|'sankey';
export const NETWORK_HEADERS:Record<NetworkKind,string[]>;
export function networkColumns(table:Table,kind:NetworkKind):number[];
export class NetworkCellError extends ChartCellError {section:NetworkSection;}
export function validateNetwork(table:Table,kind:NetworkKind,ids?:Set<string>):Table;
