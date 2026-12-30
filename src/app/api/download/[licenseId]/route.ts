import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { BUCKETS, signedGetUrl, storageConfigured } from "@/lib/storage/s3";
import { sandboxEnabled } from "@/lib/payments/sandbox";
import { getPaymentProvider } from "@/lib/payments/provider";

export const dynamic = "force-dynamic";
const DAILY_LIMIT = 20;
const missing = () => new NextResponse("Not found", { status: 404 });
const unavailable = () => new NextResponse("Downloads are unavailable", { status: 503 });

export async function GET(req: NextRequest, { params }: { params: Promise<{ licenseId: string }> }) {
  const { licenseId } = await params;
  if (!z.string().uuid().safeParse(licenseId).success) return missing();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login?next=/buyer/downloads", req.url));
  const { data: lic } = await supabase.from("licenses").select("id,asset_id,buyer_id,status,purchase_item_id,license_type_id").eq("id", licenseId).maybeSingle();
  if (!lic || lic.buyer_id !== user.id || lic.status !== "active") return missing();
  if (!storageConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return unavailable();

  const db = createAdminClient();
  // A licence alone is insufficient; verify its matching paid item and purchase.
  const { data: item } = await db.from("purchase_items").select("purchase_id,asset_id,license_type_id,credits_spent").eq("id", lic.purchase_item_id).maybeSingle();
  if (!item || item.asset_id !== lic.asset_id || item.license_type_id !== lic.license_type_id) return missing();
  const { data: purchase } = await db.from("purchases").select("id,buyer_id,status,paid_at,method,provider,total_minor,currency").eq("id", item.purchase_id).maybeSingle();
  if (!purchase || purchase.buyer_id !== user.id || purchase.status !== "paid" || !purchase.paid_at) return missing();
  if (purchase.method === "provider") {
    const provider = getPaymentProvider();
    if (!provider || purchase.provider !== provider.id || (purchase.provider === "sandbox" && !sandboxEnabled())) return missing();
    const { data: charge } = await db.from("payment_transactions").select("id").eq("purchase_id", purchase.id)
      .eq("provider", purchase.provider).eq("kind", "charge").eq("amount_minor", purchase.total_minor).eq("currency", purchase.currency).limit(1).maybeSingle();
    if (!charge) return missing();
  } else if (purchase.method === "credits") {
    // Only sandbox credit provenance is implemented. Live credit downloads remain disabled
    // until a real payment integration and grant provenance are available.
    if (!sandboxEnabled() || item.credits_spent <= 0) return missing();
    const { data: debit } = await db.from("credit_ledger").select("id").eq("user_id", user.id)
      .eq("reason", "redeem").eq("ref_type", "purchase").eq("ref_id", purchase.id).eq("delta", -item.credits_spent).limit(1).maybeSingle();
    if (!debit) return missing();
  } else return missing();

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count, error: countError } = await db.from("download_events").select("id", { count: "exact", head: true }).eq("license_id", licenseId).gte("created_at", since);
  if (countError || count === null) return unavailable();
  if (count >= DAILY_LIMIT) return new NextResponse("Daily download limit reached. Try again tomorrow.", { status: 429 });
  const [{ data: orig }, { data: asset }, { data: upload }] = await Promise.all([
    db.from("asset_originals").select("storage_key,sha256").eq("asset_id", lic.asset_id).maybeSingle(),
    db.from("assets").select("original_filename,contributor_id,processing_status,status").eq("id", lic.asset_id).maybeSingle(),
    db.from("asset_uploads").select("storage_key,status,scan_status").eq("asset_id", lic.asset_id).maybeSingle(),
  ]);
  if (!orig || !asset || asset.processing_status !== "succeeded" || asset.status === "suspended" || !/^[0-9a-f]{64}$/.test(orig.sha256 ?? "") ||
      upload?.status !== "uploaded" || upload.scan_status !== "clean" || upload.storage_key !== orig.storage_key ||
      !orig.storage_key.startsWith(`originals/${asset.contributor_id}/${lic.asset_id}/`)) return missing();
  const { error: logError } = await db.from("download_events").insert({ license_id: licenseId, user_id: user.id });
  if (logError) return unavailable();
  const url = await signedGetUrl(BUCKETS.originals, orig.storage_key, 120, asset.original_filename);
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "private, no-store" } });
}
