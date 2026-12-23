import "server-only";
import { createHash } from "node:crypto";
import { NonRetriableError } from "inngest";
import { inngest, ASSET_UPLOADED } from "./client";
import { createAdminClient } from "@/lib/supabase/admin";
import { BUCKETS, deleteObject, getObjectBuffer, getRange, headObject, putObject } from "@/lib/storage/s3";
import { verifySignature } from "@/lib/uploads/signatures";
import { orientationFor } from "@/lib/uploads/metadata";
import { specFor } from "@/lib/uploads/config";
import { buildPreviews } from "@/lib/processing/image";
import { PermanentProcessingError } from "@/lib/processing/errors";
import { getScanner } from "@/lib/uploads/malware";

async function markFailed(assetId: string, message: string) {
  await createAdminClient().from("assets").update({ processing_status: "failed", processing_error: message }).eq("id", assetId);
}

export const processAsset = inngest.createFunction(
  {
    id: "process-asset",
    retries: 3,
    concurrency: { limit: 5 },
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
      await db.from("assets").update({ processing_status: "running", processing_error: null }).eq("id", assetId);
      const { data: up } = await db.from("asset_uploads").select("storage_key, ext, declared_size, status").eq("asset_id", assetId).single();
      if (!up || up.status !== "uploaded") throw new NonRetriableError("Upload is not complete");

      const spec = specFor(`x.${up.ext}`);
      if (!spec) { await markFailed(assetId, "Unsupported file type."); throw new NonRetriableError("unsupported"); }

      if (spec.media === "video") {
        await db.from("assets").update({
          processing_status: "blocked",
          processing_error: "Video processing is not configured yet. The file is stored safely; it will be processed once a video worker is connected.",
        }).eq("id", assetId);
        return { blocked: true };
      }

      try {
        const head = await headObject(BUCKETS.originals, up.storage_key);
        if (head.size !== Number(up.declared_size)) throw new PermanentProcessingError("Uploaded file size does not match what was declared.");
        const sig = verifySignature(up.ext, await getRange(BUCKETS.originals, up.storage_key));
        if (!sig.ok) throw new PermanentProcessingError(sig.reason);

        const original = await getObjectBuffer(BUCKETS.originals, up.storage_key);
        const sha256 = createHash("sha256").update(original).digest("hex");

        const scan = await getScanner().scan(original);
        await db.from("asset_uploads").update({ scan_status: scan }).eq("asset_id", assetId);
        if (scan === "infected") {
          await deleteObject(BUCKETS.originals, up.storage_key);
          throw new PermanentProcessingError("The file failed the security scan and was removed.");
        }
        if (scan === "error") throw new Error("Security scan failed to run"); // transient: retried

        const result = await buildPreviews(original, up.ext);
        const thumbKey = `previews/${assetId}/thumb.webp`;
        const previewKey = `previews/${assetId}/preview.webp`;
        await putObject(BUCKETS.staging, thumbKey, result.thumb, "image/webp");
        await putObject(BUCKETS.staging, previewKey, result.preview, "image/webp");

        await db.from("asset_previews").upsert([
          { asset_id: assetId, kind: "thumbnail", storage_key: thumbKey },
          { asset_id: assetId, kind: "preview_image", storage_key: previewKey },
        ], { onConflict: "asset_id,kind" });
        await db.from("asset_originals").upsert({ asset_id: assetId, storage_key: up.storage_key, sha256 }, { onConflict: "asset_id" });
        await db.from("asset_metadata").update({ orientation: orientationFor(result.width, result.height) }).eq("asset_id", assetId);
        await db.from("assets").update({ width: result.width, height: result.height, processing_status: "succeeded", processing_error: null }).eq("id", assetId);
        return { width: result.width, height: result.height };
      } catch (e) {
        if (e instanceof PermanentProcessingError) {
          await markFailed(assetId, e.message);
          throw new NonRetriableError(e.message);
        }
        throw e; // transient: Inngest retries, onFailure marks failed when exhausted
      }
    });
  },
);
