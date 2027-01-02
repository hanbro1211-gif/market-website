import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { createAdminClient } from "@/lib/supabase/admin";
import { privateBucket, supabaseStorageMode } from "@/lib/storage/supabase-private";
import { TEST_ORIGINALS_BUCKET, TEST_PREVIEWS_BUCKET, privateTestSizeLimit } from "@/lib/uploads/private-test";
import { specFor } from "@/lib/uploads/config";
import { verifySignature } from "@/lib/uploads/signatures";
import { pingScanner, scanFile, type ScanOutcome } from "@/lib/uploads/malware";
import { buildPreviews } from "@/lib/processing/image";
import { buildVideoPreviews } from "@/lib/processing/video";
import { previewKey } from "@/lib/processing/keys";
import { PermanentProcessingError } from "@/lib/processing/errors";

type Job = { asset_id: string; contributor_id: string; storage_key: string; ext: string; declared_size: number; worker_token: string };
const db = createAdminClient();
let stopping = false;
process.on("SIGTERM", () => { stopping = true; });
process.on("SIGINT", () => { stopping = true; });

async function processJob(job: Job) {
  const dir = await mkdtemp(join(tmpdir(),"mf-pilot-"));
  let scan: ScanOutcome | "pending" = "pending";
  try {
    const spec = specFor("file."+job.ext);
    const size = Number(job.declared_size);
    if (!spec || !Number.isSafeInteger(size) || size < 1 || size > privateTestSizeLimit(spec.ext) ||
      !job.storage_key.startsWith(`originals/${job.contributor_id}/${job.asset_id}/`) ||
      !job.storage_key.endsWith("."+spec.ext)) throw new PermanentProcessingError("Unsupported file or invalid private upload record.");
    const bucket = privateBucket(TEST_ORIGINALS_BUCKET);
    const {data: meta,error: infoError} = await bucket.info(job.storage_key);
    if (infoError || !meta) throw new Error("Private original unavailable");
    if (Number(meta.size) !== size) throw new PermanentProcessingError("Stored file size differs from upload record.");
    const {data: blob,error: downloadError} = await bucket.download(job.storage_key);
    if (downloadError || !blob) throw new Error("Original transfer failed");
    if (blob.size !== size) throw new PermanentProcessingError("Stored file size differs from upload record.");
    const original = Buffer.from(await blob.arrayBuffer());
    const path = join(dir,"original."+spec.ext);
    await writeFile(path,original,{mode:0o600,flag:"wx"});
    // Scan the entire input before decoding or rendering any derivative.
    scan = await scanFile(path);
    if (scan === "infected") throw new PermanentProcessingError("Security scan rejected this file. It remains private and cannot be listed.");
    if (scan !== "clean") throw new Error("Scanner unavailable or scan failed");
    const signature = verifySignature(spec.ext,original.subarray(0,4096));
    if (!signature.ok) throw new PermanentProcessingError(signature.reason);
    const video = spec.media === "video" ? await buildVideoPreviews(path,dir) : null;
    const result = video ?? await buildPreviews(original,spec.ext);
    const previews = privateBucket(TEST_PREVIEWS_BUCKET);
    // Do not upload new derivatives on an expired lease. Originals are never overwritten.
    const {data: lease,error: leaseError} = await db.from("asset_uploads").select("worker_token,worker_lease_until,status").eq("asset_id",job.asset_id).maybeSingle();
    if (leaseError || lease?.worker_token !== job.worker_token || lease.status !== "uploaded" ||
      Date.parse(lease.worker_lease_until) <= Date.now()) throw new Error("Worker lease expired");
    for (const [kind,body,mime] of [
      ["thumbnail",result.thumb,"image/webp"],["preview_image",result.preview,"image/webp"],
      ...(video ? [["preview_video",video.video,"video/mp4"]] as const : []),
    ] as const) {
      const {error} = await previews.upload(previewKey(job.asset_id,kind),body,{contentType:mime,cacheControl:"600",upsert:true});
      if (error) throw new Error("Preview storage failed");
    }
    const {error} = await db.rpc("finish_private_media_job",{
      p_asset:job.asset_id,p_token:job.worker_token,p_sha256:createHash("sha256").update(original).digest("hex"),
      p_width:result.width,p_height:result.height,p_duration:video?.duration ?? null,p_fps:video?.frameRate ?? null,
    });
    if (error) throw new Error("Could not commit processed asset");
    console.log("Processed one private asset; awaiting contributor submission.");
  } catch (e) {
    const reason = e instanceof PermanentProcessingError ? e.message : scan !== "clean" ?
      "Security scan or private storage unavailable. Retry when the worker is healthy." :
      "Preview processing failed. Retry or contact MediaFlicker support.";
    const {error} = await db.rpc("fail_private_media_job",{p_asset:job.asset_id,p_token:job.worker_token,p_scan:scan,p_reason:reason});
    console.error(error ? "Could not record failure; the lease will expire automatically." : reason);
  } finally { await rm(dir,{recursive:true,force:true}); }
}

/** One-off: redraw previews of already processed assets. Changes preview files only, no database rows. */
async function rebuildPreviews() {
  const {data: assets,error} = await db.from("assets").select("id,contributor_id").eq("processing_status","succeeded");
  if (error) throw new Error("Could not list processed assets");
  let failed = 0;
  for (const asset of assets ?? []) {
    const dir = await mkdtemp(join(tmpdir(),"mf-rebuild-"));
    try {
      const {data: source} = await db.from("asset_originals").select("storage_key,sha256").eq("asset_id",asset.id).maybeSingle();
      if (!source?.storage_key.startsWith(`originals/${asset.contributor_id}/${asset.id}/`)) throw new Error("no private original on record");
      const spec = specFor("file."+source.storage_key.split(".").pop());
      if (!spec) throw new Error("unsupported file type");
      const {data: blob,error: downloadError} = await privateBucket(TEST_ORIGINALS_BUCKET).download(source.storage_key);
      if (downloadError || !blob) throw new Error("original could not be downloaded");
      const original = Buffer.from(await blob.arrayBuffer());
      if (createHash("sha256").update(original).digest("hex") !== source.sha256) throw new Error("original does not match its recorded checksum");
      const path = join(dir,"original."+spec.ext);
      await writeFile(path,original,{mode:0o600,flag:"wx"});
      if (await scanFile(path) !== "clean") throw new Error("security scan did not pass");
      const video = spec.media === "video" ? await buildVideoPreviews(path,dir) : null;
      const result = video ?? await buildPreviews(original,spec.ext);
      for (const [kind,body,mime] of [
        ["thumbnail",result.thumb,"image/webp"],["preview_image",result.preview,"image/webp"],
        ...(video ? [["preview_video",video.video,"video/mp4"]] as const : []),
      ] as const) {
        const {error: uploadError} = await privateBucket(TEST_PREVIEWS_BUCKET).upload(previewKey(asset.id,kind),body,{contentType:mime,cacheControl:"600",upsert:true});
        if (uploadError) throw new Error("preview could not be stored");
      }
      console.log(`Rebuilt previews for ${asset.id}`);
    } catch (e) {
      failed++;
      console.error(`Skipped ${asset.id}: ${e instanceof Error ? e.message : "unknown error"}`);
    } finally { await rm(dir,{recursive:true,force:true}); }
  }
  console.log(`Preview rebuild finished: ${(assets?.length ?? 0) - failed} rebuilt, ${failed} skipped.`);
  if (failed) process.exitCode = 1;
}

async function main() {
  if (!supabaseStorageMode() || process.env.MEDIA_WORKER_ENABLED !== "true") throw new Error("Private worker configuration missing");
  // Verify bucket visibility and the actual antivirus engine before claiming jobs.
  for (const name of [TEST_ORIGINALS_BUCKET,TEST_PREVIEWS_BUCKET]) {
    const {data,error} = await db.storage.getBucket(name);
    if (error || !data || data.public) throw new Error("Expected private storage buckets unavailable");
  }
  const dir = await mkdtemp(join(tmpdir(),"mf-health-"));
  try {
    const path = join(dir,"health.txt");
    await writeFile(path,"MediaFlicker benign scanner health check");
    if (await scanFile(path) !== "clean") throw new Error("Malware scanner not ready");
    // EICAR is the industry-standard harmless antivirus test string, not malware.
    // Assembled at runtime so the source and bundle are not themselves flagged.
    const eicar = join(dir,"eicar.txt");
    await writeFile(eicar,["X5O!P%@AP[4\\PZX54(P^)7CC)7}$","EICAR-STANDARD-ANTIVIRUS-TEST-FILE","!$H+H*"].join(""));
    if (await scanFile(eicar) !== "infected") throw new Error("Malware scanner failed to detect the antivirus test file");
    console.log("Scanner self-test passed: clean file accepted, antivirus test file detected.");
  } finally { await rm(dir,{recursive:true,force:true}); }
  if (process.env.REBUILD_PREVIEWS === "true") return rebuildPreviews();
  console.log("Private media worker ready; checking for uploads every 15 seconds.");
  // Lets staff see on the health page whether a scanning worker is running.
  const beat = async () => {
    try { if (await pingScanner()) await db.from("worker_heartbeats").upsert({ name: "private-media", last_seen: new Date().toISOString() }); }
    catch { /* a missed heartbeat only affects the health page */ }
  };
  await beat();
  const heartbeat = setInterval(() => void beat(), 60_000);
  while (!stopping) {
    try {
      // Never claim work we cannot scan: a failed job is not picked up again automatically.
      if (!(await pingScanner())) { console.error("Scanner not responding; not claiming jobs."); await sleep(15000); continue; }
      const {data,error} = await db.rpc("claim_private_media_job");
      if (error) throw new Error("Queue not available");
      const job = (data as Job[] | null)?.[0];
      if (job) { await processJob(job); continue; }
    } catch { console.error("Queue unavailable; retrying shortly."); }
    await sleep(15000);
  }
  clearInterval(heartbeat);
}
main().catch((error: unknown) => { console.error("Private worker startup failed:", error instanceof Error ? error.message : String(error)); process.exitCode=1; });
