export const ASSET_ID: RegExp;
export const IMAGE_URI: RegExp;
export const MAX_IMAGE_BYTES: number;
export const MAX_ASSET_CHARS: number;
export function splitEmbeddedAssets(content: string): { body: string; assets: Map<string, string> };
export function serializeEmbeddedAssets(body: string, assets?: Map<string, string>): string;
export function embeddedReferences(assets?: Map<string, string>): Record<string, { href: string; title: string }>;
export function imageBytes(uri: string): number;
export function addEmbeddedAsset(assets: Map<string, string>, id: string, uri: string): boolean;
export function embeddedAssetUsage(body: string, assets?: ReadonlyMap<string, string>): {
 total: number; encodedBytes: number; binaryBytes: number; unusedEncodedBytes: number; unusedIds: string[];
};
