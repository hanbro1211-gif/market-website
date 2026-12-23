import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { BUCKETS, signedGetUrl, storageConfigured } from "@/lib/storage/s3";
import { previewKey, PREVIEW_FILES, type PreviewKind } from "@/lib/processing/keys";

export const dynamic = "force-dynamic";
export async function GET(_request: Request, { params }: { params: Promise<{ assetId: string; kind: string }> }) {
  const { assetId, kind } = await params;
  const missing = () => new NextResponse("Preview unavailable", { status: 404 });
  if (!z.string().uuid().safeParse(assetId).success || !Object.hasOwn(PREVIEW_FILES, kind)) return missing();
  if (!storageConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return new NextResponse("Preview storage unavailable", { status: 503 });
  const db = await createClient();
  // Caller RLS also allows an owner/staff member to view their own unpublished derivatives.
  const { data: asset } = await db.from("assets").select("id").eq("id", assetId).maybeSingle();
  if (!asset) return missing();
  // The anonymous role intentionally lacks access to internal processing state.
  // Check it with the service role only AFTER the RLS visibility check.
  const { data: state } = await createAdminClient().from("assets").select("processing_status").eq("id", assetId).maybeSingle();
  if (state?.processing_status !== "succeeded") return missing();
  const { data: row } = await db.from("asset_previews").select("storage_key").eq("asset_id", assetId).eq("kind", kind).maybeSingle();
  if (row?.storage_key !== previewKey(assetId, kind as PreviewKind)) return missing();
  const url = await signedGetUrl(BUCKETS.staging, row.storage_key, 600);
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "private, no-store" } });
}
