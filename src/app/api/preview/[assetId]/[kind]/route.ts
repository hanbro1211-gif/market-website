import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { BUCKETS, signedGetUrl, storageConfigured } from "@/lib/storage/s3";
import { previewKey, PREVIEW_FILES, type PreviewKind } from "@/lib/processing/keys";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(_request: Request, { params }: { params: Promise<{ assetId: string; kind: string }> }) {
  const { assetId, kind } = await params;
  const missing = () => new NextResponse("Preview unavailable", {
    status: 404,
    headers: { "Cache-Control": "private, no-store" },
  });

  if (!z.string().uuid().safeParse(assetId).success || !Object.hasOwn(PREVIEW_FILES, kind)) return missing();
  if (!storageConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return new NextResponse("Preview storage unavailable", { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  try {
    // Read identity from the caller's session, but use the service client for the
    // asset/derivative lookup. This avoids RLS differences between anon, buyer,
    // contributor and staff sessions from breaking signed preview delivery.
    const session = await createClient();
    const { data: { user } } = await session.auth.getUser();
    const admin = createAdminClient();
    const { data: asset } = await admin
      .from("assets")
      .select("id,contributor_id,status,licensing_status,processing_status")
      .eq("id", assetId)
      .maybeSingle();

    if (!asset || asset.processing_status !== "succeeded") return missing();

    // Public catalogue access is restricted to approved assets cleared for licensing.
    // Unpublished previews remain private to the owner and authorized moderators/admins.
    const isPublic = asset.status === "approved" && asset.licensing_status === "cleared";
    if (!isPublic) {
      if (!user) return missing();
      const isOwner = asset.contributor_id === user.id;
      if (!isOwner) {
        const { data: roles } = await admin
          .from("user_roles")
          .select("role")
          .eq("user_id", user.id)
          .in("role", ["admin", "moderator"]);
        if (!roles?.length) return missing();
      }
    }

    const previewKind = kind as PreviewKind;
    const { data: row } = await admin
      .from("asset_previews")
      .select("storage_key")
      .eq("asset_id", assetId)
      .eq("kind", previewKind)
      .maybeSingle();

    // Never sign arbitrary database keys; only the exact branded derivative path.
    if (row?.storage_key !== previewKey(assetId, previewKind)) return missing();

    const url = await signedGetUrl(BUCKETS.staging, row.storage_key, 600);
    return NextResponse.redirect(url, {
      status: 302,
      headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
    });
  } catch (error) {
    console.error("Preview delivery failed:", error instanceof Error ? error.message : "unknown error");
    return new NextResponse("Preview temporarily unavailable", {
      status: 503,
      headers: { "Cache-Control": "private, no-store" },
    });
  }
}
