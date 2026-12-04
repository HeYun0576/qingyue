import type { convertToExcalidrawElements } from '@excalidraw/excalidraw';

export type WhiteboardAssetElements = Parameters<typeof convertToExcalidrawElements>[0];
export type WhiteboardAsset = {
  id: string;
  name: string;
  category: string;
  description: string;
  create: (x: number, y: number) => WhiteboardAssetElements;
};

export const WHITEBOARD_ASSETS: readonly WhiteboardAsset[];
export function createWhiteboardAssetElements<T extends (elements: WhiteboardAssetElements) => unknown>(
  id: string,
  convert: T,
  x?: number,
  y?: number,
): ReturnType<T>;
