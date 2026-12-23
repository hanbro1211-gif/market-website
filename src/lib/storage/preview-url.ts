import "server-only";
import { BUCKETS, signedGetUrl, storageConfigured } from "./s3";

/**
 * Short-lived signed URL for a private staging preview. Call only from server components with a key that
 * was just read through the caller's own RLS-protected query. Never expose this as a server action.
 */
export async function stagingPreviewUrl(key: string | null | undefined): Promise<string | null> {
  if (!key || !storageConfigured()) return null;
  return signedGetUrl(BUCKETS.staging, key, 600).catch(() => null);
}
