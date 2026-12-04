import type {Table,RichBlock} from './studio-spec.mjs';
export const ADVANCED_CHARTS:readonly {id:string;name:string;hint:string;sample:string}[];
export const TOPOLOGY_SAMPLE:{nodes:string;links:string};
export type TopologySettings={title:string;layout:string;nodes:string;links:string};
export function createAdvancedChart(table:Table,settings:{type:string;title:string}):RichBlock;
export function createTopology(settings:TopologySettings):RichBlock;
export function topologyTables(source:string):TopologySettings|null;
export function createTopologyFromTables(title:string,layout:string,nodes:Table,links:Table):RichBlock;
