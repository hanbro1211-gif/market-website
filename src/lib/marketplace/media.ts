import { parsePreviewKey } from "../processing/keys";

/** Only the branded derivative route can mint preview URLs. Never use a public original/CDN key. */
export function mediaUrl(key: string | null | undefined): string | null {
  const parsed = parsePreviewKey(key);
  return parsed ? `/api/preview/${parsed.assetId}/${parsed.kind}` : null;
}

export function formatDuration(seconds: number | null | undefined): string | null {
  if (seconds == null) return null;
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function megapixels(w: number | null, h: number | null): string | null {
  return w && h ? ((w * h) / 1_000_000).toFixed(1) : null;
}

