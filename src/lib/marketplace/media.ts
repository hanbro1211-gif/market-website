/** Public preview URL (watermarked previews/thumbnails only; never original files). */
export function mediaUrl(key: string | null | undefined): string | null {
  const base = process.env.NEXT_PUBLIC_MEDIA_CDN_URL;
  if (!key || !base) return null;
  return `${base.replace(/\/$/, "")}/${key.replace(/^\//, "")}`;
}

export function formatDuration(seconds: number | null | undefined): string | null {
  if (seconds == null) return null;
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function megapixels(w: number | null, h: number | null): string | null {
  return w && h ? ((w * h) / 1_000_000).toFixed(1) : null;
}
