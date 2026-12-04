export type StudioLocalExport='pdf'|'docx'|'html'|'md';
export const studioLocalExportLabels:Readonly<Record<StudioLocalExport,string>>;
export function parseStudioLocalExport(input:unknown):StudioLocalExport|undefined;
export function splitStudioEditExport(input:unknown):{edit:string;format:StudioLocalExport}|undefined;
export function isStudioLocalCheck(input:unknown):boolean;
