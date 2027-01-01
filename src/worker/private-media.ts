import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { createAdminClient } from "@/lib/supabase/admin";
import { BUCKETS, getObjectBuffer, headObject, putObject, storageConfigured } from "@/lib/storage/s3";
import { supabaseStorageMode } from "@/lib/storage/supabase-private";
import { privateTestSizeLimit } from "@/lib/uploads/private-test";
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

    // Originals and derivatives use the same S3-compatible private storage adapter
    // as the web upload and preview routes (Backblaze B2 in production).
    const meta = await headObject(BUCKETS.originals, job.storage_key);
    if (meta.size !== size) throw new PermanentProcessingError("Stored file size differs from upload record.");
    const original = await getObjectBuffer(BUCKETS.originals, job.storage_key);
    if (original.length !== size) throw new PermanentProcessingError("Stored file size differs from upload record.");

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

    // Do not upload new derivatives on an expired lease. Originals are never overwritten.
    const {data: lease,error: leaseError} = await db.from("asset_uploads").select("worker_token,worker_lease_until,status").eq("asset_id",job.asset_id).maybeSingle();
    if (leaseError || lease?.worker_token !== job.worker_token || lease.status !== "uploaded" ||
      Date.parse(lease.worker_lease_until) <= Date.now()) throw new Error("Worker lease expired");
    for (const [kind,body,mime] of [
      ["thumbnail",result.thumb,"image/webp"],["preview_image",result.preview,"image/webp"],
      ...(video ? [["preview_video",video.video,"video/mp4"]] as const : []),
    ] as const) {
      await putObject(BUCKETS.staging,previewKey(job.asset_id,kind),body,mime);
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

async function main() {
  if (!storageConfigured() || supabaseStorageMode() || process.env.MEDIA_WORKER_ENABLED !== "true" ||
    !BUCKETS.originals || !BUCKETS.staging || BUCKETS.originals === BUCKETS.staging) {
    throw new Error("Private S3 worker configuration missing");
  }
  // Confirm credentials and bucket access without exposing originals or making them public.
  // B2 bucket privacy is configured in the Backblaze dashboard; both buckets must remain private.
  await pingScanner().then((ok) => { if (!ok) throw new Error("Malware scanner not ready"); });

  const dir = await mkdtemp(join(tmpdir(),"mf-health-"));
  try {
    const path = join(dir,"health.txt");
    await writeFile(path,"MediaFlicker benign scanner health check");
    if (await scanFile(path) !== "clean") throw new Error("Malware scanner not ready");
    // EICAR is the industry-standard harmless antivirus test string, not malware.
    // Assembled at runtime so the source and bundle are not themselves flagged.
    const eicar = join(dir,"eicar.txt");
    await writeFile(eicar,["X5O!P%@AP[4\\\\PZX54(P^)7CC)7}$","EICAR-STANDARD-ANTIVIRUS-TEST-FILE","!$H+H*"].join(""));
    if (await scanFile(eicar) !== "infected") throw new Error("Malware scanner failed to detect the antivirus test file");
    console.log("Scanner self-test passed: clean file accepted, antivirus test file detected.");
  } finally { await rm(dir,{recursive:true,force:true}); }
  console.log(`Private S3 media worker ready; originals bucket: ${BUCKETS.originals}; previews bucket: ${BUCKETS.staging}. Checking uploads every 15 seconds.`);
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
