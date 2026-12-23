import { afterEach, describe, expect, it, vi } from "vitest";
import { hasPublicSupabaseConfig } from "../src/lib/env";

afterEach(() => vi.unstubAllEnvs());
describe("public Supabase configuration", () => {
  it("rejects missing and placeholder configuration", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    expect(hasPublicSupabaseConfig()).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://YOUR_ACTUAL_PROJECT_ID.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_example");
    expect(hasPublicSupabaseConfig()).toBe(false);
  });

  it("rejects secret keys", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_secret_example");
    expect(hasPublicSupabaseConfig()).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "header." + btoa(JSON.stringify({ role: "service_role" })) + ".signature");
    expect(hasPublicSupabaseConfig()).toBe(false);
  });

  it("accepts a syntactically valid public key (connection still needs checking)", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_example");
    expect(hasPublicSupabaseConfig()).toBe(true);
  });
});
