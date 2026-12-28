import { afterEach, describe, expect, it, vi } from "vitest";
import { uploadProcessingConfigured } from "../src/lib/processing/config";
import { BUCKETS,storageConfigured } from "../src/lib/storage/s3";
import { scanFile } from "../src/lib/uploads/malware";
vi.mock("server-only",()=>({}));
afterEach(()=>vi.unstubAllEnvs());

describe("private polling storage and readiness",()=>{
  it("uses fixed private buckets and never claims readiness without a server-only key",()=>{
    vi.stubEnv("MEDIA_STORAGE_PROVIDER","supabase");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://example.invalid");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","");
    vi.stubEnv("MEDIA_PROCESSING_READY","true");
    expect(BUCKETS.originals).toBe("mediaflicker-originals");
    expect(BUCKETS.staging).toBe("mediaflicker-previews");
    expect(storageConfigured()).toBe(false);
    expect(uploadProcessingConfigured()).toBe(false);
  });
  it("allows operator verified polling mode without Inngest credentials",()=>{
    vi.stubEnv("MEDIA_STORAGE_PROVIDER","supabase");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://example.invalid");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","fake-test-key");
    vi.stubEnv("INNGEST_EVENT_KEY","");
    vi.stubEnv("MEDIA_PROCESSING_READY","false");
    expect(storageConfigured()).toBe(true);
    expect(uploadProcessingConfigured()).toBe(false);
    vi.stubEnv("MEDIA_PROCESSING_READY","true");
    expect(uploadProcessingConfigured()).toBe(true);
  });
  it("does not claim clean without scanner or worker",async()=>{
    vi.stubEnv("MEDIA_WORKER_ENABLED","false");
    expect(await scanFile("/does/not/exist")).toBe("not_configured");
    vi.stubEnv("MEDIA_WORKER_ENABLED","true");
    vi.stubEnv("CLAMDSCAN_PATH","/nonexistent-missing-clamdscan");
    expect(await scanFile("/does/not/exist")).toBe("error");
  });
});
