import type {Table} from './studio-spec.mjs';
export const SCHEDULE_PRESETS:readonly {id:string;name:string;hint:string;sample:string}[];
export function scheduleOption<T extends object>(table:Table,type:string,root:T):T;
export function normalizeScheduleDates(table:Table,type:string):Table;
export function scheduleColumns(table:Table,type:string):number[];
