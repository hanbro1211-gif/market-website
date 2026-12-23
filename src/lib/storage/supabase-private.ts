import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { TEST_ORIGINALS_BUCKET, TEST_PREVIEWS_BUCKET } from "@/lib/uploads/private-test";

export function supabaseStorageMode() {
  return process.env.MEDIA_STORAGE_PROVIDER === "supabase";
}
export function supabaseStorageConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

/** Only the two known private pilot buckets are available through this adapter. */
export function privateBucket(bucket: string) {
  if (!supabaseStorageConfigured()) throw new Error("Private storage is not configured");
  if (![TEST_ORIGINALS_BUCKET, TEST_PREVIEWS_BUCKET].includes(bucket)) throw new Error("Invalid private bucket");
  return createAdminClient().storage.from(bucket);
}

export async function privateSignedUrl(bucket: string, key: string, expiresIn: number, downloadName?: string) {
  const { data, error } = await privateBucket(bucket).createSignedUrl(key, expiresIn,
    downloadName ? { download: downloadName } : undefined);
  if (error || !data?.signedUrl) throw new Error("Unable to sign private media");
  return data.signedUrl;
}
