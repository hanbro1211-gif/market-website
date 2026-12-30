// Runs only against the disposable local Supabase created by the e2e workflow.
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
assert.match(url ?? "", /^http:\/\/(127\.0\.0\.1|localhost):/, "refusing to run against a hosted project");
const site = "http://localhost:3000";
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, opts);
const anonClient = () => createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, opts);
const anon = anonClient();
const ok = async (promise, what) => { const { data, error } = await promise; assert.equal(error, null, `${what}: ${error?.message}`); return data; };
const pass = (text) => console.log("PASS " + text);

async function user(email) {
  const password = "E2e-only-password-91!";
  const made = await ok(service.auth.admin.createUser({ email, password, email_confirm: true }), "create user");
  const client = anonClient();
  await ok(client.auth.signInWithPassword({ email, password }), "sign in");
  return { id: made.user.id, client };
}

for (const bucket of ["mediaflicker-originals", "mediaflicker-previews"]) await ok(service.storage.createBucket(bucket, { public: false }), "bucket");
const seller = await user("e2e-contributor@example.invalid");
const admin = await user("e2e-admin@example.invalid");
await ok(service.from("user_roles").insert({ user_id: admin.id, role: "admin" }), "admin role");
await ok(service.from("platform_settings").update({ value: true }).eq("key", "uploads.private_test_intake_enabled"), "enable intake");
await ok(seller.client.rpc("become_contributor"), "become contributor");
await ok(seller.client.from("contributor_profiles").update({ terms_accepted_at: new Date().toISOString() }).eq("user_id", seller.id), "accept terms");

const dir = process.argv[2];
// The industry-standard harmless antivirus test string, assembled at runtime.
const eicar = Buffer.from(["X5O!P%@AP[4\\PZX54(P^)7CC)7}$", "EICAR-STANDARD-ANTIVIRUS-TEST-FILE", "!$H+H*"].join(""));
async function upload(name, body) {
  const [draft] = await ok(seller.client.rpc("begin_private_test_upload", { p_filename: name, p_size: body.length }), "begin " + name);
  await ok(seller.client.storage.from("mediaflicker-originals").upload(draft.storage_key, body, { contentType: draft.content_type }), "store " + name);
  await ok(seller.client.rpc("finish_private_test_upload", { p_asset: draft.asset_id }), "finish " + name);
  return { id: draft.asset_id, key: draft.storage_key };
}
const image = await upload("e2e-test-image.jpg", readFileSync(`${dir}/e2e-test-image.jpg`));
const video = await upload("e2e-test-video.mp4", readFileSync(`${dir}/e2e-test-video.mp4`));
const infected = await upload("e2e-antivirus-test.jpg", eicar);
pass("contributor uploaded an image, a video and the antivirus test file");

const state = async (id) => ({
  ...(await ok(service.from("assets").select("status,processing_status,processing_error").eq("id", id).single(), "asset")),
  ...(await ok(service.from("asset_uploads").select("scan_status").eq("asset_id", id).single(), "upload")),
});
const deadline = Date.now() + 12 * 60_000;
for (;;) {
  const all = await Promise.all([image, video, infected].map((a) => state(a.id)));
  if (all.every((s) => ["succeeded", "failed"].includes(s.processing_status))) break;
  assert.ok(Date.now() < deadline, "worker did not finish: " + JSON.stringify(all));
  await new Promise((r) => setTimeout(r, 5000));
}
for (const asset of [image, video]) assert.deepEqual(await state(asset.id), { status: "uploading", processing_status: "succeeded", processing_error: null, scan_status: "clean" });
assert.equal((await state(infected.id)).scan_status, "infected");
pass("real ClamAV marked the media clean and rejected the antivirus test file");
assert.equal((await ok(service.from("asset_previews").select("kind").eq("asset_id", image.id), "previews")).length, 2);
assert.equal((await ok(service.from("asset_previews").select("kind").eq("asset_id", video.id), "previews")).length, 3);
assert.ok((await ok(service.from("worker_heartbeats").select("name"), "heartbeat")).length === 1);
pass("image and video previews generated; worker heartbeat recorded");

const early = await admin.client.rpc("review_asset", { p_asset: image.id, p_decision: "approved", p_reason: null, p_feedback: null });
assert.ok(early.error, "approval must be refused before submission");
const [category] = await ok(anon.from("asset_categories").select("id").limit(1), "category");
for (const asset of [image, video]) {
  await ok(seller.client.from("asset_metadata").update({ title: "E2E TEST media", category_id: category.id, keywords: ["e2e", "test", "pattern", "colour", "bars"] }).eq("asset_id", asset.id).select("asset_id"), "metadata");
  await ok(seller.client.rpc("save_ownership_declaration", { p_asset: asset.id, p_third_party: false }), "ownership");
  await ok(seller.client.rpc("submit_asset", { p_asset: asset.id }), "submit");
}
assert.equal((await ok(anon.rpc("search_assets", {}), "search")).length, 0, "nothing public before approval");
assert.equal((await fetch(`${site}/api/preview/${image.id}/thumbnail`, { redirect: "manual" })).status, 404);
pass("submitted media stays private until reviewed");

for (const asset of [image, video]) await ok(admin.client.rpc("review_asset", { p_asset: asset.id, p_decision: "approved", p_reason: null, p_feedback: null }), "approve");
assert.equal((await ok(anon.rpc("search_assets", {}), "search")).length, 2);
for (const [asset, kind, type] of [[image, "thumbnail", "image/webp"], [image, "preview_image", "image/webp"], [video, "preview_video", "video/mp4"]]) {
  const redirect = await fetch(`${site}/api/preview/${asset.id}/${kind}`, { redirect: "manual" });
  assert.equal(redirect.status, 302, `${kind}: ${redirect.status}`);
  const file = await fetch(redirect.headers.get("location"));
  assert.equal(file.status, 200);
  assert.equal(file.headers.get("content-type"), type);
}
for (const path of [`/asset/${image.id}`, `/asset/${video.id}`, "/search", "/contact", "/sitemap.xml", "/robots.txt", "/pricing"]) {
  assert.equal((await fetch(site + path)).status, 200, path);
}
pass("approved media is searchable, its pages load and watermarked previews are served");

const stolen = await anon.storage.from("mediaflicker-originals").download(image.key);
assert.ok(stolen.error, "originals must not be readable by visitors");
await ok(admin.client.from("license_prices").upsert({ license_type_id: 1, media_type: "image", amount_minor: 1000, active: true }, { onConflict: "license_type_id,media_type" }), "price");
assert.equal((await ok(anon.rpc("get_license_options", { p_asset: image.id }), "options")).length, 1);
await ok(admin.client.rpc("admin_set_publication", { p_asset: image.id, p_action: "suspend", p_reason: "e2e takedown" }), "takedown");
assert.equal((await fetch(`${site}/api/preview/${image.id}/thumbnail`, { redirect: "manual" })).status, 404);
pass("originals stay private, visitors see prices, takedown hides the asset");
