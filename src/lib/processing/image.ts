import "server-only";
import sharp from "sharp";
import { checkSvgSafety } from "@/lib/uploads/signatures";
import { PermanentProcessingError } from "./errors";

export interface ImageResult {
  width: number;
  height: number;
  thumb: Buffer;
  preview: Buffer;
}

const MAX_DIMENSION = 20000;

/** Font-free geometric watermark (fonts are not reliably available in serverless). Replace with brand artwork later. */
function watermark(w: number, h: number) {
  const mark = "M10 70 L30 20 L55 55 L80 20 L100 70";
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs>` +
      `<pattern id="p" width="170" height="120" patternUnits="userSpaceOnUse" patternTransform="rotate(-25)">` +
      `<path d="${mark}" fill="none" stroke="#000" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" opacity="0.14"/>` +
      `<path d="${mark}" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" opacity="0.42"/>` +
      `</pattern></defs><rect width="100%" height="100%" fill="url(#p)"/></svg>`,
  );
}

/** Builds metadata + stripped (no EXIF/GPS), watermarked WebP previews. Throws PermanentProcessingError for bad files. */
export async function buildPreviews(input: Buffer, ext: string): Promise<ImageResult> {
  const isSvg = ext === "svg";
  if (isSvg) {
    const problem = checkSvgSafety(input.toString("utf8"));
    if (problem) throw new PermanentProcessingError(problem);
  }
  const opts = { limitInputPixels: 268_402_689, failOn: "error" as const, ...(isSvg ? { density: 144 } : {}) };

  let meta: Awaited<ReturnType<ReturnType<typeof sharp>['metadata']>>;
  try {
    meta = await sharp(input, opts).metadata();
  } catch {
    throw new PermanentProcessingError("The file could not be read as an image. It may be corrupted.");
  }
  let width = meta.width ?? 0;
  let height = meta.height ?? 0;
  if (meta.orientation && meta.orientation >= 5) [width, height] = [height, width];
  if (!width || !height) throw new PermanentProcessingError("Could not determine the image dimensions.");
  if (width > MAX_DIMENSION || height > MAX_DIMENSION) throw new PermanentProcessingError(`Image dimensions exceed ${MAX_DIMENSION}px.`);

  const enlarge = isSvg;
  try {
    const thumb = await sharp(input, opts).rotate()
      .resize({ width: 640, height: 480, fit: "inside", withoutEnlargement: !enlarge })
      .flatten({ background: "#ffffff" }).webp({ quality: 72 }).toBuffer();

    const base = await sharp(input, opts).rotate()
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: !enlarge })
      .flatten({ background: "#ffffff" }).toBuffer({ resolveWithObject: true });
    const preview = await sharp(base.data)
      .composite([{ input: watermark(base.info.width, base.info.height), top: 0, left: 0 }])
      .webp({ quality: 75 }).toBuffer();

    return { width, height, thumb, preview };
  } catch {
    throw new PermanentProcessingError("Preview generation failed. The image may be corrupted or unsupported.");
  }
}
