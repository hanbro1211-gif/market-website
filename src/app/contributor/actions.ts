"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyAdminOfSubmission } from "@/lib/email";
import { BUCKETS, abortMultipart, completeMultipart, createMultipart, deleteObject, getRange, getObjectBuffer, headObject, presignPart, storageConfigured } from "@/lib/storage/s3";
import { supabaseStorageMode } from "@/lib/storage/supabase-private";
import { TEST_ORIGINALS_BUCKET } from "@/lib/uploads/private-test";
import { PART_SIZE, partCount, specFor } from "@/lib/uploads/config";
import { verifySignature } from "@/lib/uploads/signatures";
import { parseMetadataForm } from "@/lib/uploads/metadata";
import { aiConfigured, suggestMetadata, type MetadataSuggestion } from "@/lib/ai/suggest-metadata";
import { uploadProcessingConfigured } from "@/lib/processing/config";
import { previewKey, PREVIEW_FILES, type PreviewKind } from "@/lib/processing/keys";
import { inngest, ASSET_UPLOADED } from "@/inngest/client";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const uuid = z.string().uuid();

/** Postgres exceptions we raise ourselves start with "upload:", "submit:" or "ai:"; anything else stays generic. */
function friendly(message: string | undefined, fallback = "Something went wrong. Please try again.") {
  const m = message?.match(/^(?:upload|submit|ai): (.+)$/);
  return m ? m[1]! : fallback;
}

async function ctx() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

async function ownedAsset(assetId: string) {
  const { supabase, user } = await ctx();
  const { data } = await supabase.from("assets")
    .select("id, status, media_type, processing_status, original_filename")
    .eq("id", assetId).eq("contributor_id", user.id).maybeSingle();
  return { supabase, user, asset: data as { id: string; status: string; media_type: string; processing_status: string; original_filename: string } | null };
}

async function sendProcessEvent(assetId: string): Promise<boolean> {
  try { await inngest.send({ name: ASSET_UPLOADED, data: { assetId } }); return true; } catch { return false; }
}

/* ---------------- profile ---------------- */
export async function saveContributorProfile(_: unknown, fd: FormData): Promise<{ error?: string; message?: string }> {
  const { supabase, user } = await ctx();
  const parsed = z.object({
    bio: z.string().trim().max(1000),
    country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Use a 2-letter country code, e.g. PK").or(z.literal("")),
    portfolio: z.string().trim().max(300).refine((v) => v === "" || /^https:\/\/\S+$/.test(v), "Portfolio must be an https:// link").or(z.literal("")),
  }).safeParse({ bio: fd.get("bio") ?? "", country: fd.get("country") ?? "", portfolio: fd.get("portfolio") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check your details." };

  const update: Record<string, unknown> = {
    bio: parsed.data.bio || null,
    country_code: parsed.data.country || null,
    portfolio_url: parsed.data.portfolio || null,
  };
  if (fd.get("terms") === "on") update.terms_accepted_at = new Date().toISOString();
  const { error } = await supabase.from("contributor_profiles").update(update).eq("user_id", user.id);
  if (error) { console.error("[contributor-profile] Save failed", { code: error.code, message: error.message, details: error.details, hint: error.hint }); return { error: "Could not save your profile. The error has been recorded for diagnosis; please try again shortly." }; }
  revalidatePath("/contributor");
  return { message: "Profile saved." };
}

/* ---------------- uploads ---------------- */
export type InitResult = { ok: true; assetId: string; partSize: number; partCount: number } | Fail;

export async function initUpload(input: { filename: string; size: number }): Promise<InitResult> {
  const p = z.object({ filename: z.string().min(1).max(255), size: z.number().int().positive() }).safeParse(input);
  if (!p.success) return fail("Invalid file.");
  const spec = specFor(p.data.filename);
  if (!spec) return fail("Unsupported file type.");
  if (p.data.size > spec.maxBytes) return fail(`File is too large (limit ${Math.round(spec.maxBytes / 1048576)} MB for .${spec.ext}).`);
  if (supabaseStorageMode() || !uploadProcessingConfigured()) return fail("Uploads are temporarily disabled while storage and automatic processing are being configured.");

  const { supabase, user } = await ctx();
  const { data: assetId, error } = await supabase.rpc("create_asset_upload", { p_media: spec.media, p_filename: p.data.filename, p_size: p.data.size });
  if (error || !assetId) return fail(friendly(error?.message, "Could not start the upload."));

  const key = `originals/${user.id}/${assetId}/${randomUUID()}.${spec.ext}`;
  const count = partCount(p.data.size);
  try {
    const uploadId = await createMultipart(BUCKETS.originals, key, spec.mime);
    const { error: e2 } = await createAdminClient().from("asset_uploads").insert({
      asset_id: assetId, storage_key: key, ext: spec.ext, content_type: spec.mime, declared_size: p.data.size,
      multipart_upload_id: uploadId, part_size: PART_SIZE, part_count: count,
    });
    if (e2) throw e2;
  } catch {
    await supabase.rpc("delete_draft_asset", { p_asset: assetId });
    return fail("Could not start the upload. Please try again.");
  }
  return { ok: true, assetId: assetId as string, partSize: PART_SIZE, partCount: count };
}

async function activeUpload(assetId: string) {
  const { asset } = await ownedAsset(assetId);
  if (!asset || asset.status !== "uploading") return null;
  const { data } = await createAdminClient().from("asset_uploads").select("*").eq("asset_id", assetId).maybeSingle();
  return data as { storage_key: string; ext: string; declared_size: number; multipart_upload_id: string | null; part_count: number; status: string } | null;
}

export async function signPart(assetId: string, partNumber: number): Promise<{ ok: true; url: string } | Fail> {
  if (!uuid.safeParse(assetId).success) return fail("Invalid asset.");
  const up = await activeUpload(assetId);
  if (!up || up.status !== "initiated" || !up.multipart_upload_id) return fail("This upload is no longer active.");
  if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > up.part_count) return fail("Invalid part.");
  return { ok: true, url: await presignPart(BUCKETS.originals, up.storage_key, up.multipart_upload_id, partNumber) };
}

export async function completeUpload(assetId: string, parts: { PartNumber: number; ETag: string }[]): Promise<{ ok: true; queued: boolean } | Fail> {
  if (!uuid.safeParse(assetId).success) return fail("Invalid asset.");
  const checked = z.array(z.object({ PartNumber: z.number().int().min(1).max(10000), ETag: z.string().min(1).max(200) })).max(10000).safeParse(parts);
  const up = await activeUpload(assetId);
  if (!checked.success || !up) return fail("This upload is no longer active.");
  if (up.status === "uploaded") return { ok: true, queued: await sendProcessEvent(assetId) };
  if (up.status !== "initiated" || !up.multipart_upload_id) return fail("This upload is no longer active.");
  if (checked.data.length !== up.part_count || new Set(checked.data.map(p => p.PartNumber)).size !== up.part_count || checked.data.some(p => p.PartNumber > up.part_count)) return fail("Some parts are missing. Please retry the upload.");

  const db = createAdminClient();
  const reject = async (reason: string) => {
    await deleteObject(BUCKETS.originals, up.storage_key).catch(() => {});
    await db.from("asset_uploads").update({ status: "failed" }).eq("asset_id", assetId);
    await db.from("assets").update({ processing_status: "failed", processing_error: reason }).eq("id", assetId);
    return fail(reason);
  };

  try {
    // A previous request may have finalized the multipart upload before losing its
    // response. Recover using the uniquely named, already-completed object.
    let head = await headObject(BUCKETS.originals, up.storage_key).catch(() => null);
    if (!head) {
      await completeMultipart(BUCKETS.originals, up.storage_key, up.multipart_upload_id, [...checked.data].sort((a, b) => a.PartNumber - b.PartNumber));
      head = await headObject(BUCKETS.originals, up.storage_key);
    }
    if (head.size !== Number(up.declared_size)) return reject("Uploaded file size does not match what was declared.");
    const sig = verifySignature(up.ext, await getRange(BUCKETS.originals, up.storage_key));
    if (!sig.ok) return reject(sig.reason);
  } catch {
    return fail("Could not finalise the upload. Please retry.");
  }

  const { error: recordError } = await db.from("asset_uploads").update({ status: "uploaded", multipart_upload_id: null }).eq("asset_id", assetId);
  if (recordError) return fail("Could not record the completed upload. Retry finishing the upload.");
  const queued = await sendProcessEvent(assetId);
  revalidatePath("/contributor/assets");
  return { ok: true, queued };
}

export async function abortUpload(assetId: string): Promise<{ ok: boolean }> {
  if (!uuid.safeParse(assetId).success) return { ok: false };
  const up = await activeUpload(assetId);
  if (up?.multipart_upload_id) await abortMultipart(BUCKETS.originals, up.storage_key, up.multipart_upload_id).catch(() => {});
  const { supabase } = await ctx();
  await supabase.rpc("delete_draft_asset", { p_asset: assetId });
  revalidatePath("/contributor/assets");
  return { ok: true };
}

export async function deleteDraft(assetId: string, _fd: FormData): Promise<void> {
  uuid.parse(assetId);
  const { supabase: userDb, asset } = await ownedAsset(assetId);
  if (!asset || asset.status !== "uploading") redirect("/contributor/assets");
  const {data: record} = await userDb.from("asset_uploads").select("intake_provider").eq("asset_id",assetId).maybeSingle();
  if (record?.intake_provider === "supabase-test") {
    const {data: key,error: abortError} = await userDb.rpc("abort_private_test_upload",{p_asset:assetId});
    if (abortError || !key) redirect(`/contributor/assets/${assetId}?cleanup=failed`);
    const {error: removeError} = await userDb.storage.from(TEST_ORIGINALS_BUCKET).remove([key]);
    if (removeError) redirect(`/contributor/assets/${assetId}?cleanup=failed`);
    const {error: deleteError} = await userDb.rpc("delete_draft_asset",{p_asset:assetId});
    if (deleteError) redirect(`/contributor/assets/${assetId}?cleanup=failed`);
    revalidatePath("/contributor/assets");
    redirect("/contributor/assets");
  }
  if (!storageConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    if (record) redirect(`/contributor/assets/${assetId}?cleanup=failed`);
    await userDb.rpc("delete_draft_asset",{p_asset:assetId});
    redirect("/contributor/assets");
  }
  const up = await activeUpload(assetId);
  if (up) {
    if (up.multipart_upload_id) await abortMultipart(BUCKETS.originals, up.storage_key, up.multipart_upload_id).catch(() => {});
    else await deleteObject(BUCKETS.originals, up.storage_key).catch(() => {});
    await Promise.all([`previews/${assetId}/thumb.webp`, `previews/${assetId}/preview.webp`, ...(Object.keys(PREVIEW_FILES) as PreviewKind[]).map(kind => previewKey(assetId, kind))].map((k) => deleteObject(BUCKETS.staging, k).catch(() => {})));
  }
  const { supabase } = await ctx();
  await supabase.rpc("delete_draft_asset", { p_asset: assetId });
  revalidatePath("/contributor/assets");
  redirect("/contributor/assets");
}

export async function retryProcessing(assetId: string, _fd: FormData): Promise<void> {
  uuid.parse(assetId);
  if (!uploadProcessingConfigured()) return;
  const { asset, supabase } = await ownedAsset(assetId);
  if (!asset) return;
  const {data: upload} = await supabase.from("asset_uploads").select("intake_provider,scan_status").eq("asset_id",assetId).maybeSingle();
  if (upload?.scan_status === "infected") return;
  if (upload?.intake_provider === "supabase-test" && BUCKETS.originals !== TEST_ORIGINALS_BUCKET) return;
  const up = await activeUpload(assetId);
  if (asset && up?.status === "uploaded" && ["failed", "pending", "blocked"].includes(asset.processing_status)) {
    const {data,error} = await createAdminClient().from("assets").update({ processing_status: "pending", processing_error: null }).eq("id", assetId).eq("status", "uploading").in("processing_status", ["failed", "pending", "blocked"]).select("id");
    if (!error && data?.length && !supabaseStorageMode()) await sendProcessEvent(assetId);
  }
  revalidatePath(`/contributor/assets/${assetId}`);
}

/* ---------------- metadata ---------------- */
export async function saveMetadata(assetId: string, _: unknown, fd: FormData): Promise<{ error?: string; message?: string }> {
  if (!uuid.safeParse(assetId).success) return { error: "Invalid asset." };
  const parsed = parseMetadataForm(fd);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const d = parsed.data;
  const { supabase } = await ctx();
  const { data: cats } = await supabase.from("asset_categories").select("id, slug");
  const idOf = (slug?: string) => (cats ?? []).find((c) => c.slug === slug)?.id ?? null;
  const category_id = idOf(d.category);
  if (!category_id) return { error: "Choose a valid category." };

  const { data, error } = await supabase.from("asset_metadata").update({
    title: d.title, description: d.description || null, keywords: d.keywords, category_id,
    secondary_category_id: d.secondaryCategory && d.secondaryCategory !== d.category ? idOf(d.secondaryCategory) : null,
    ai_generated: d.aiGenerated, contains_people: d.containsPeople, contains_property: d.containsProperty,
  }).eq("asset_id", assetId).select("asset_id");
  if (error || !data?.length) return { error: "Could not save. The asset may already be submitted." };
  revalidatePath(`/contributor/assets/${assetId}`);
  return { message: "Saved." };
}

export async function suggestMetadataAction(assetId: string): Promise<{ ok: true; suggestion: MetadataSuggestion } | Fail> {
  if (!uuid.safeParse(assetId).success) return fail("Invalid asset.");
  if (!aiConfigured()) return fail("AI suggestions are not configured on this server.");
  if (!storageConfigured()) return fail("File storage is not configured.");
  const { supabase, asset } = await ownedAsset(assetId);
  if (!asset || !["uploading", "rejected"].includes(asset.status)) return fail("This asset can no longer be edited.");
  const { data: prev } = await supabase.from("asset_previews").select("storage_key").eq("asset_id", assetId).eq("kind", "preview_image").maybeSingle();
  if (!prev) return fail("Wait for file processing to finish first.");
  const { error: bumpErr } = await supabase.rpc("bump_ai_suggestions", { p_asset: assetId });
  if (bumpErr) return fail(friendly(bumpErr.message));
  const { data: cats } = await supabase.from("asset_categories").select("slug, name").order("sort_order");
  try {
    const image = await getObjectBuffer(BUCKETS.staging, prev.storage_key as string);
    return { ok: true, suggestion: await suggestMetadata(image, (cats ?? []) as { slug: string; name: string }[]) };
  } catch {
    return fail("The AI service could not produce suggestions. Please try again later.");
  }
}

/* ---------------- ownership, releases, submit ---------------- */
export async function submitForReview(assetId: string, _: unknown, fd: FormData): Promise<{ error?: string }> {
  if (!uuid.safeParse(assetId).success) return { error: "Invalid asset." };
  if (fd.get("owner") !== "on") return { error: "You must confirm that you own or control all rights to this work." };
  const { supabase } = await ctx();
  const dec = await supabase.rpc("save_ownership_declaration", { p_asset: assetId, p_third_party: fd.get("thirdParty") === "on" });
  if (dec.error) return { error: friendly(dec.error.message) };
  const sub = await supabase.rpc("submit_asset", { p_asset: assetId });
  if (sub.error) return { error: friendly(sub.error.message, "Could not submit this asset.") };
  await notifyAdminOfSubmission(assetId);
  revalidatePath("/contributor/assets");
  redirect(`/contributor/assets/${assetId}`);
}

export async function addRelease(assetId: string, kind: "model" | "property", fd: FormData): Promise<void> {
  uuid.parse(assetId);
  const p = z.object({ holder: z.string().trim().min(2).max(120), signed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), notes: z.string().trim().max(500) })
    .safeParse({ holder: fd.get("holder"), signed: fd.get("signed"), notes: fd.get("notes") ?? "" });
  if (!p.success) return;
  const { supabase, user } = await ctx();
  await supabase.from(kind === "model" ? "model_releases" : "property_releases").insert({
    asset_id: assetId, contributor_id: user.id, holder_name: p.data.holder, signed_on: p.data.signed, notes: p.data.notes || null,
  });
  revalidatePath(`/contributor/assets/${assetId}`);
}

export async function removeRelease(assetId: string, kind: "model" | "property", releaseId: string, _fd: FormData): Promise<void> {
  uuid.parse(assetId); uuid.parse(releaseId);
  const { supabase } = await ctx();
  await supabase.from(kind === "model" ? "model_releases" : "property_releases").delete().eq("id", releaseId).eq("asset_id", assetId);
  revalidatePath(`/contributor/assets/${assetId}`);
}

