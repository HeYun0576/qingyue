export function isStudioAiDemoMeeting(prompt:string):boolean;
export const STUDIO_DEMO_MEETING_SYSTEM:string;
export function normalizeDemoMeeting(value:unknown):unknown;
export function renderDemoMeeting(value:unknown,prompt?:string):{markdown:string;barSource:string;sankeySource:string;flow:string};
export function wantsMeetingCodeBlock(prompt:unknown):boolean;
export const STUDIO_MEETING_CODE_EXAMPLE:string;
