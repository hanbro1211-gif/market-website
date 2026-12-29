"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { hasPublicSupabaseConfig, publicEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export async function requestPasswordReset(form: FormData) {
  if (!hasPublicSupabaseConfig()) redirect("/forgot-password?status=unavailable");
  const email = z.string().trim().email().safeParse(form.get("email"));
  if (!email.success) redirect("/forgot-password?status=invalid");
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email.data, {
    redirectTo: `${publicEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, "")}/auth/recovery`,
  });
  // Same answer whether or not the account exists, so addresses cannot be discovered.
  redirect(error && (error.status === 429 || (error.status ?? 0) >= 500) ? "/forgot-password?status=unavailable" : "/forgot-password?status=sent");
}
