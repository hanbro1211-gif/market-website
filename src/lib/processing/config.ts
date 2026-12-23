import "server-only";
import { storageConfigured } from "@/lib/storage/s3";

/** Keep uploads disabled until the operator has verified the dedicated worker. */
export function uploadProcessingConfigured() {
  return storageConfigured() && Boolean(
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    process.env.INNGEST_EVENT_KEY &&
    process.env.MEDIA_PROCESSING_READY === "true"
  );
}
