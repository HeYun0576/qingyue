import type {PageCanvasDocument} from './page-canvas-model.mjs';
type Parse = (source:string)=>any[];
type FlowResult={source:string;canvas:PageCanvasDocument;layout:PageCanvasDocument};
export function projectPageFlow(source:string,parse:Parse,layout?:PageCanvasDocument|null):PageCanvasDocument;
export function applyPageFlow(source:string,parse:Parse,previous:PageCanvasDocument,edited:PageCanvasDocument):FlowResult;
export function pageFlowLayout(hydrated:PageCanvasDocument):PageCanvasDocument;
export function migrateLegacyPageFlow(source:string,parse:Parse,legacy:PageCanvasDocument):FlowResult;
