import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { BUCKETS, signedGetUrl, storageConfigured } from "@/lib/storage/s3";

export const dynamic = "force-dynamic";
const DAILY_LIMIT = 20;

export async function GET(_req: NextRequest, { params }: { params: Promise<{ licenseId: string }> }) {
  const { licenseId } = await params;
  if (!z.string().uuid().safeParse(licenseId).success) return new NextResponse("Not found", { status: 404 });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL(`/login?next=/buyer/downloads`, _req.url));

  // RLS: only the buyer (or an admin) can read this licence row. We additionally require the buyer to be the caller.
  const { data: lic } = await supabase.from("licenses").select("id, asset_id, buyer_id, status").eq("id", licenseId).maybeSingle();
  if (!lic || lic.buyer_id !== user.id || lic.status !== "active") return new NextResponse("Not found", { status: 404 });
  if (!storageConfigured()) return new NextResponse("Downloads are unavailable", { status: 503 });

  const db = createAdminClient();
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await db.from("download_events").select("id", { count: "exact", head: true }).eq("license_id", licenseId).gte("created_at", since);
  if ((count ?? 0) >= DAILY_LIMIT) return new NextResponse("Daily download limit reached. Try again tomorrow.", { status: 429 });

  const [{ data: orig }, { data: asset }] = await Promise.all([
    db.from("asset_originals").select("storage_key").eq("asset_id", lic.asset_id).maybeSingle(),
    db.from("assets").select("original_filename").eq("id", lic.asset_id).maybeSingle(),
  ]);
  if (!orig) return new NextResponse("File unavailable", { status: 404 });

  await db.from("download_events").insert({ license_id: licenseId, user_id: user.id });
  const url = await signedGetUrl(BUCKETS.originals, orig.storage_key as string, 120, asset?.original_filename as string | undefined);
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
}
