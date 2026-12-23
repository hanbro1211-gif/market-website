import "server-only";
import { mediaUrl } from "@/lib/marketplace/media";

/**
 * Authorized route to a private staging preview. Call only from server components with a key that
 * was just read through the caller's own RLS-protected query. Never expose this as a server action.
 */
export async function stagingPreviewUrl(key: string | null | undefined): Promise<string | null> {
  return mediaUrl(key);
}

