import "server-only";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NonRetriableError } from "inngest";
import { inngest, ASSET_UPLOADED } from "./client";
import { createAdminClient } from "@/lib/supabase/admin";
import { BUCKETS, deleteObject, downloadObject, getRange, headObject, putObject } from "@/lib/storage/s3";
import { verifySignature } from "@/lib/uploads/signatures";
import { orientationFor } from "@/lib/uploads/metadata";
import { TEST_ORIGINALS_BUCKET } from "@/lib/uploads/private-test";
import { uploadProcessingConfigured } from "@/lib/processing/config";
import { specFor } from "@/lib/uploads/config";
import { buildPreviews } from "@/lib/processing/image";
import { buildVideoPreviews } from "@/lib/processing/video";
import { previewKey } from "@/lib/processing/keys";
import { PermanentProcessingError } from "@/lib/processing/errors";
import { scanFile } from "@/lib/uploads/malware";

async function markFailed(assetId: string, message: string) {
  const { error } = await createAdminClient().from("assets").update({ processing_status: "failed", processing_error: message }).eq("id", assetId).neq("processing_status", "succeeded");
  if (error) throw error;
}

export const processAsset = inngest.createFunction(
  {
    id: "process-asset",
    retries: 3,
    // One job per worker at a time: video decoding and malware scanning are CPU/disk-intensive.
    concurrency: { limit: 1 },
    onFailure: async ({ event }) => {
      const id = (event as { data?: { event?: { data?: { assetId?: string } } } }).data?.event?.data?.assetId;
      if (id) await markFailed(id, "Processing failed after several attempts. You can retry from the asset page.");
    },
  },
  { event: ASSET_UPLOADED },
  async ({ event, step }) => {
    const assetId = String((event.data as { assetId: string }).assetId);
    const db = createAdminClient();
    return step.run("process", async () => {
      if (process.env.MEDIA_WORKER_ENABLED !== "true") throw new Error("Dedicated media worker is not configured");
      const { data: asset, error: assetError } = await db.from("assets").select("processing_status").eq("id", assetId).maybeSingle();
      if (assetError) throw assetError;
      if (!asset || !["pending", "running"].includes(asset.processing_status)) return { skipped: true };
      const { data: up, error: upError } = await db.from("asset_uploads").select("storage_key, ext, declared_size, status").eq("asset_id", assetId).maybeSingle();
      if (upError) throw upError;
      if (!up || up.status !== "uploaded") return { skipped: true };
      const { error: startError } = await db.from("assets").update({ processing_status: "running", processing_error: null }).eq("id", assetId);
      if (startError) throw startError;
      const dir = await mkdtemp(join(tmpdir(), "mediaflicker-"));
      try {
        const spec = specFor(`x.${up.ext}`);
        if (!spec) throw new PermanentProcessingError("Unsupported file type.");
        const head = await headObject(BUCKETS.originals, up.storage_key);
        if (head.size !== Number(up.declared_size) || head.size > spec.maxBytes) throw new PermanentProcessingError("Uploaded file exceeds its declared or supported size.");
        const sig = verifySignature(up.ext, await getRange(BUCKETS.originals, up.storage_key));
        if (!sig.ok) throw new PermanentProcessingError(sig.reason);
        const path = join(dir, `original.${spec.ext}`);
        await downloadObject(BUCKETS.originals, up.storage_key, path);
        if ((await stat(path)).size !== head.size) throw new Error("Storage transfer incomplete");
        const scan = await scanFile(path);
        const { error: scanError } = await db.from("asset_uploads").update({ scan_status: scan }).eq("asset_id", assetId);
        if (scanError) throw scanError;
        if (scan === "infected") {
          await deleteObject(BUCKETS.originals, up.storage_key);
          await db.from("asset_uploads").update({ status: "failed" }).eq("asset_id", assetId);
          throw new PermanentProcessingError("The file failed the security scan and was removed.");
        }
        if (scan !== "clean") throw new Error("Security scan failed or is not configured");
        const hash = createHash("sha256");
        for await (const chunk of createReadStream(path)) hash.update(chunk);
        const sha256 = hash.digest("hex");
        const videoResult = spec.media === "video" ? await buildVideoPreviews(path, dir) : null;
        const result = videoResult ?? await buildPreviews(await readFile(path), up.ext);
        const thumbKey = previewKey(assetId, "thumbnail");
        const imageKey = previewKey(assetId, "preview_image");
        await putObject(BUCKETS.staging, thumbKey, result.thumb, "image/webp");
        await putObject(BUCKETS.staging, imageKey, result.preview, "image/webp");
        const previews = [
          { asset_id: assetId, kind: "thumbnail", storage_key: thumbKey },
          { asset_id: assetId, kind: "preview_image", storage_key: imageKey },
        ];
        if (videoResult) {
          const videoKey = previewKey(assetId, "preview_video");
          await putObject(BUCKETS.staging, videoKey, videoResult.video, "video/mp4");
          previews.push({ asset_id: assetId, kind: "preview_video", storage_key: videoKey });
        }
        const { error: previewsError } = await db.from("asset_previews").upsert(previews, { onConflict: "asset_id,kind" });
        if (previewsError) throw previewsError;
        const { error: originalError } = await db.from("asset_originals").upsert({ asset_id: assetId, storage_key: up.storage_key, sha256 }, { onConflict: "asset_id" });
        if (originalError) throw originalError;
        const { error: metaError } = await db.from("asset_metadata").update({ orientation: orientationFor(result.width, result.height) }).eq("asset_id", assetId);
        if (metaError) throw metaError;
        const { error: finishError } = await db.from("assets").update({
          width: result.width, height: result.height,
          ...(videoResult ? { duration_seconds: videoResult.duration, frame_rate: videoResult.frameRate } : {}),
          processing_status: "succeeded", processing_error: null,
        }).eq("id", assetId);
        if (finishError) throw finishError;
        return { width: result.width, height: result.height };
      } catch (e) {
        if (e instanceof PermanentProcessingError) {
          await markFailed(assetId, e.message);
          throw new NonRetriableError(e.message);
        }
        throw e;
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });
  },
);

// Durable recovery for uploads whose initial event dispatch failed.
export const recoverUploads = inngest.createFunction(
  { id: "recover-pending-uploads", retries: 2, concurrency: { limit: 1 } },
  { cron: "*/5 * * * *" },
  async ({ step }) => {
    const ids = await step.run("find-pending", async () => {
      const db = createAdminClient();
      // Release test intake only when this worker is intentionally configured for the same bucket.
      if (uploadProcessingConfigured() && BUCKETS.originals === TEST_ORIGINALS_BUCKET) {
        const {data: waiting,error: waitingError} = await db.from("asset_uploads").select("asset_id").eq("intake_provider","supabase-test").eq("status","uploaded").limit(12);
        if (waitingError) throw waitingError;
        const blocked = (waiting??[]).map(u=>u.asset_id);
        if (blocked.length) {
          const {error: releaseError} = await db.from("assets").update({processing_status:"pending",processing_error:null}).eq("processing_status","blocked").in("id",blocked);
          if (releaseError) throw releaseError;
        }
      }
      const { data, error } = await db.from("assets")
        .select("id,asset_uploads!inner(status)").eq("processing_status", "pending")
        .eq("asset_uploads.status", "uploaded").order("updated_at").limit(20);
      if (error) throw error;
      return (data ?? []).map(a => a.id as string);
    });
    if (ids.length) await step.sendEvent("queue-pending", ids.map(assetId => ({ name: ASSET_UPLOADED, data: { assetId } })));
    return { queued: ids.length };
  },
);
