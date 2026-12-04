export type BuiltinAsset = {
  id: string;
  name: string;
  category: string;
  description: string;
  tags: string[];
  mimeType: 'image/svg+xml';
  svg: string;
};

export const BUILTIN_ASSETS: readonly BuiltinAsset[];
export const ASSET_CATEGORIES: readonly string[];
export function assetSvgDataUri(asset: Pick<BuiltinAsset, 'svg'>): string;
