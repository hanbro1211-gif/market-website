// A new derivative namespace prevents older unwatermarked thumbnails from being served.
const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const pattern = new RegExp(`^previews/(${uuid})/brand-v1/(thumb\\.webp|preview\\.webp|video\\.mp4)$`, "i");
export const PREVIEW_FILES = { thumbnail: "thumb.webp", preview_image: "preview.webp", preview_video: "video.mp4" } as const;
export type PreviewKind = keyof typeof PREVIEW_FILES;
export function previewKey(assetId: string, kind: PreviewKind) {
  return `previews/${assetId}/brand-v1/${PREVIEW_FILES[kind]}`;
}
export function parsePreviewKey(key: string | null | undefined) {
  const m = key?.match(pattern);
  if (!m) return null;
  const kind = (Object.keys(PREVIEW_FILES) as PreviewKind[]).find(k => PREVIEW_FILES[k] === m[2]);
  return kind ? { assetId: m[1]!, kind } : null;
}
