"use server";

import { hasPublicSupabaseConfig, publicEnv } from "@/lib/env";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loginSchema, signupSchema } from "@/lib/auth/schemas";
import { landingAfterAuthentication } from "@/lib/auth/finish-login";

export type FormState = { error?: string; message?: string } | undefined;

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}

export async function login(_: FormState, formData: FormData): Promise<FormState> {
  if (!hasPublicSupabaseConfig()) return { error: "Account access is not available yet." };
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Enter a valid email and password." };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.status === 401 || error.status === 403 || error.status === 0 || (error.status ?? 0) >= 500) return { error: "Account access is temporarily unavailable. Please try again later." };
    return { error: "Invalid email or password." };
  }
  redirect(await landingAfterAuthentication(supabase, { next: formData.get("next") }));
}

export async function signup(_: FormState, formData: FormData): Promise<FormState> {
  if (!hasPublicSupabaseConfig()) return { error: "Account registration is not available yet." };
  const parsed = signupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check your details." };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { display_name: parsed.data.displayName, account_intent: parsed.data.accountType },
      emailRedirectTo: `${publicEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, "")}/auth/callback`,
    },
  });
  if (error) {
    if (error.code === "over_email_send_rate_limit" || error.status === 429) return { error: "Email verification is temporarily rate limited. Please try again later." };
    if (error.code === "email_address_not_authorized" || error.code === "unexpected_failure" || (error.status ?? 0) >= 500) return { error: "Account verification is temporarily unavailable. Please contact MediaFlicker support or try again later." };
    return { error: "Could not create the account. Check your details and try again." };
  }
  if (data.session) redirect(await landingAfterAuthentication(supabase, { intent: parsed.data.accountType }));
  return { message: parsed.data.accountType === "contributor" ? "Check your email to verify your account. Your contributor dashboard will open after verification." : "Check your email to verify your account." };
}

/** Role escalation goes through a SECURITY DEFINER SQL function, never a client-side insert. */
export async function becomeContributor(): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("become_contributor");
  if (error) throw new Error("Could not start contributor onboarding.");
  redirect("/contributor");
}

