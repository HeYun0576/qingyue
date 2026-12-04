import type {ParseDocument} from './document-layout.mjs';
export type StudioAnchor={index:number|null;offset:number;label:string;visual?:{line:number;before:boolean}};
export type StudioChart='bar'|'line'|'donut'|'scatter'|'area'|'pie'|'timeline'|'gantt'|'graph'|'sankey';
export const STUDIO_CHART_MIME:string;
export const STUDIO_CHARTS:readonly (readonly [StudioChart,string,string,string])[];
export function isStudioChart(value:string):value is StudioChart;
export function resolveStudioAnchor(source:string,parse:ParseDocument,line:number,before?:boolean,visual?:boolean):StudioAnchor|null;
export function planStudioInsert(source:string,parse:ParseDocument,anchor:StudioAnchor,snippet:string):{text:string;start:number;candidate:string;line:number;caret:number};
