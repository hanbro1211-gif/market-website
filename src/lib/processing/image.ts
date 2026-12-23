import "server-only";
import sharp from "sharp";
import { checkSvgSafety } from "../uploads/signatures";
import { PermanentProcessingError } from "./errors";
import { watermarkSvg } from "./watermark";

export interface ImageResult {
  width: number;
  height: number;
  thumb: Buffer;
  preview: Buffer;
}

const MAX_DIMENSION = 20000;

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
    // Bake the same original brand into BOTH derivative files.
    const render = async (w: number, h: number, quality: number) => {
      const base = await sharp(input, opts).rotate()
        .resize({ width: w, height: h, fit: "inside", withoutEnlargement: !enlarge })
        .flatten({ background: "#ffffff" }).png().toBuffer({ resolveWithObject: true });
      return sharp(base.data)
        .composite([{ input: watermarkSvg(base.info.width, base.info.height), top: 0, left: 0 }])
        .webp({ quality }).toBuffer();
    };
    const thumb = await render(640, 480, 72);
    const preview = await render(1600, 1600, 75);

    return { width, height, thumb, preview };
  } catch {
    throw new PermanentProcessingError("Preview generation failed. The image may be corrupted or unsupported.");
  }
}

