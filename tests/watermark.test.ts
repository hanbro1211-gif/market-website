import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile, spawnSync } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { buildPreviews } from "../src/lib/processing/image";
import { buildVideoPreviews } from "../src/lib/processing/video";
import { previewKey, parsePreviewKey } from "../src/lib/processing/keys";
vi.mock("server-only", () => ({}));

const hash = (data: Buffer) => createHash("sha256").update(data).digest("hex");
const run = promisify(execFile);
const hasVideoTools = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;

async function nonuniform(data: Buffer) {
  const stats = await sharp(data).stats();
  return stats.channels.some(c => c.max - c.min > 30);
}

describe("branded derivatives", () => {
  it("bakes a watermark into BOTH sizes while leaving the original bytes unchanged", async () => {
    const input = await sharp({ create: { width: 1920, height: 1080, channels: 3, background: "#777777" } }).png().toBuffer();
    const before = hash(input);
    const output = await buildPreviews(input, "png");
    expect(hash(input)).toBe(before);
    expect(await nonuniform(output.thumb)).toBe(true);
    expect(await nonuniform(output.preview)).toBe(true);
    expect((await sharp(output.thumb).metadata()).width).toBe(640);
    expect((await sharp(output.preview).metadata()).width).toBe(1600);
  });
  it("rejects private originals, legacy thumbs, arbitrary file paths and traversal", () => {
    const id = "cd5fe7af-4581-460c-a289-1a757f25e810";
    expect(parsePreviewKey(previewKey(id,"preview_video"))).toEqual({assetId:id,kind:"preview_video"});
    for (const key of [`previews/${id}/thumb.webp`, `originals/${id}/brand-v1/video.mp4`, `previews/${id}/brand-v1/../video.mp4`, `previews/${id}/brand-v1/anything.mp4`]) {
      expect(parsePreviewKey(key)).toBeNull();
    }
  });
  it.runIf(hasVideoTools)("produces a readable watermarked video, poster and thumbnail (silent public copy)", async () => {
    const dir = await mkdtemp(join(tmpdir(), "mf-test-"));
    try {
      const original = join(dir,"original.mp4");
      await run("ffmpeg", ["-v","error","-y","-f","lavfi","-i","color=c=gray:s=480x270:d=1:r=24","-f","lavfi","-i","sine=frequency=440:duration=1","-c:v","libx264","-threads","1","-pix_fmt","yuv420p","-c:a","aac",original]);
      const output = await buildVideoPreviews(original,dir);
      expect(output.width).toBe(480);
      expect(output.height).toBe(270);
      expect(await nonuniform(output.thumb)).toBe(true);
      expect(await nonuniform(output.preview)).toBe(true);
      const resultPath = join(dir,"final.mp4");
      await writeFile(resultPath, output.video);
      const {stdout} = await run("ffprobe",["-v","error","-show_entries","stream=codec_type,width,height","-of","json",resultPath]);
      expect(JSON.parse(stdout).streams).toEqual([{codec_type:"video",width:960,height:540}]);
      const laterFrame = join(dir, "later.png");
      await run("ffmpeg", ["-v","error","-y","-ss","0.5","-i",resultPath,"-frames:v","1","-threads","1",laterFrame]);
      expect(await nonuniform(await import("node:fs/promises").then(fs => fs.readFile(laterFrame)))).toBe(true);
    } finally {
      await rm(dir,{recursive:true,force:true});
    }
  }, 30000);
});
