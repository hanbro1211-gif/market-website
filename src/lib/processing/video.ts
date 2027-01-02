import "server-only";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { watermarkSvg } from "./watermark";
import { PermanentProcessingError } from "./errors";

const run = promisify(execFile);
const PREVIEW_SECONDS = 60;
const LIMIT = 20000;
const WIDTH = 960, HEIGHT = 540;

export async function buildVideoPreviews(input: string, workDir: string) {
  const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
  const ffprobe = process.env.FFPROBE_PATH || "ffprobe";
  const localInput = ["-protocol_whitelist", "file,pipe", "-f", "mov"];
  const { stdout } = await run(ffprobe, [
    "-v", "error", ...localInput, "-select_streams", "v:0",
    "-show_entries", "stream=width,height,avg_frame_rate:stream_side_data=rotation:format=duration",
    "-of", "json", input,
  ], { timeout: 20_000, maxBuffer: 256 * 1024 });
  const info = JSON.parse(stdout);
  const stream = info.streams?.[0];
  let width = Number(stream?.width), height = Number(stream?.height);
  const rotation = Number(stream?.side_data_list?.[0]?.rotation ?? 0);
  if (Math.abs(rotation) % 180 === 90) [width, height] = [height, width];
  const duration = Number(info.format?.duration);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
      width > LIMIT || height > LIMIT || !Number.isFinite(duration) || duration <= 0 || duration > 86400) {
    throw new PermanentProcessingError("Unsupported video dimensions or duration.");
  }
  const [n, d] = String(stream?.avg_frame_rate ?? "").split("/").map(Number);
  const fps = n! / d!;
  const frameRate = Number.isFinite(fps) && fps > 0 && fps < 10000 ? Math.round(fps * 100) / 100 : null;

  const overlay = join(workDir, "watermark.png");
  const output = join(workDir, "preview.mp4");
  const poster = join(workDir, "poster.png");
  // Watermark the centre of every frame. Remove audio/metadata from the public copy.
  const contentWidth = Math.min(WIDTH, Math.round(width * HEIGHT / height));
  await writeFile(overlay, await sharp(watermarkSvg(WIDTH, HEIGHT, contentWidth)).png().toBuffer());
  await run(ffmpeg, [
    "-nostdin", "-v", "error", "-y", "-threads", "2", ...localInput, "-i", input,
    "-protocol_whitelist", "file,pipe", "-i", overlay,
    "-filter_complex_threads", "1",
    "-filter_complex", `[0:v:0]scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${WIDTH}:${HEIGHT}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=24[base];[base][1:v]overlay=0:0:format=auto[out]`,
    "-map", "[out]", "-an", "-sn", "-dn", "-map_metadata", "-1", "-map_chapters", "-1",
    "-t", String(PREVIEW_SECONDS), "-c:v", "libx264", "-threads", "2", "-preset", "veryfast",
    "-crf", "25", "-maxrate", "2M", "-bufsize", "4M", "-pix_fmt", "yuv420p", "-movflags", "+faststart", output,
  ], { timeout: 150_000, maxBuffer: 256 * 1024 });
  await run(ffmpeg, ["-nostdin", "-v", "error", "-y", "-threads", "2", "-i", output, "-frames:v", "1", "-threads", "1", poster],
    { timeout: 20_000, maxBuffer: 256 * 1024 });
  const preview = await sharp(poster).webp({ quality: 75 }).toBuffer();
  const thumb = await sharp(poster).resize({ width: 640, height: 480, fit: "inside" }).webp({ quality: 72 }).toBuffer();
  return { width, height, duration, frameRate, thumb, preview, video: await readFile(output) };
}
