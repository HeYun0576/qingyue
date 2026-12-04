import type {LibraryItems} from '@excalidraw/excalidraw/types';

export type WhiteboardLibraryStorage={
 getItem(key:string):string|null;
 setItem(key:string,value:string):void;
};
export const WHITEBOARD_LIBRARY_KEY:string;
export const MAX_WHITEBOARD_LIBRARY_BYTES:number;
export const MAX_WHITEBOARD_LIBRARY_ITEMS:number;
export function loadWhiteboardLibrary(storage:WhiteboardLibraryStorage):LibraryItems;
export function saveWhiteboardLibrary(storage:WhiteboardLibraryStorage,items:unknown):LibraryItems;
export function clearWhiteboardLibrary(storage:WhiteboardLibraryStorage):LibraryItems;
