export const MIB = 1024 * 1024;
export const PART_SIZE = 16 * MIB; // S3/R2 multipart: every part except the last must be >= 5 MiB

export type UploadMedia = "image" | "vector" | "video";
export interface FormatSpec { ext: string; media: UploadMedia; mime: string; maxBytes: number }

// Limits are code defaults for now; Phase 5 moves them to admin-managed platform_settings.
// Images are capped at 100 MB because they are decoded in a serverless function.
export const FORMATS: FormatSpec[] = [
  { ext: "jpg", media: "image", mime: "image/jpeg", maxBytes: 100 * MIB },
  { ext: "jpeg", media: "image", mime: "image/jpeg", maxBytes: 100 * MIB },
  { ext: "png", media: "image", mime: "image/png", maxBytes: 100 * MIB },
  { ext: "webp", media: "image", mime: "image/webp", maxBytes: 100 * MIB },
  { ext: "tif", media: "image", mime: "image/tiff", maxBytes: 100 * MIB },
  { ext: "tiff", media: "image", mime: "image/tiff", maxBytes: 100 * MIB },
  { ext: "svg", media: "vector", mime: "image/svg+xml", maxBytes: 10 * MIB },
  { ext: "mp4", media: "video", mime: "video/mp4", maxBytes: 2048 * MIB },
  { ext: "mov", media: "video", mime: "video/quicktime", maxBytes: 2048 * MIB },
];

export const ACCEPT_ATTR = FORMATS.map((f) => `.${f.ext}`).join(",");

export function specFor(filename: string): FormatSpec | null {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  return FORMATS.find((f) => f.ext === ext) ?? null;
}

export function partCount(size: number, partSize = PART_SIZE) {
  return Math.max(1, Math.ceil(size / partSize));
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < MIB) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * MIB) return `${(n / MIB).toFixed(1)} MB`;
  return `${(n / (1024 * MIB)).toFixed(2)} GB`;
}
