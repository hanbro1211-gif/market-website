import { z } from "zod";

const publicSchema = z.object({
  NEXT_PUBLIC_SITE_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
});

const PLACEHOLDER = /your[-_ ]?(?:actual[-_ ]?)?(?:project|anon|supabase|publishable)|paste[-_ ]?your/i;

function envValues() {
  return {
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
}

function isBrowserKey(key: string) {
  if (key.startsWith("sb_publishable_")) return true;
  try {
    const part = key.split(".")[1];
    if (!part) return false;
    const payload = part.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).role === "anon";
  } catch {
    return false;
  }
}

export function hasPublicSupabaseConfig() {
  const values = envValues();
  const parsed = publicSchema.safeParse(values);
  return parsed.success && !PLACEHOLDER.test(parsed.data.NEXT_PUBLIC_SUPABASE_URL + parsed.data.NEXT_PUBLIC_SUPABASE_ANON_KEY) && isBrowserKey(parsed.data.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export function publicEnv() {
  if (!hasPublicSupabaseConfig()) throw new Error("Supabase public URL or key is not configured.");
  return publicSchema.parse(envValues());
}
