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
    const code = "code" in error && typeof error.code === "string" ? error.code : "";
    const message = error.message.toLowerCase();
    if (code === "email_not_confirmed" || message.includes("email not confirmed")) {
      return { error: "This account exists, but its email address is not verified yet. The verification email service is not configured for public delivery. Please contact MediaFlicker support to restore access." };
    }
    if (error.status === 429 || code === "over_request_rate_limit") {
      return { error: "Too many sign-in attempts. Please wait a few minutes and try again." };
    }
    if (code === "invalid_credentials" || message.includes("invalid login credentials") || error.status === 400 || error.status === 401) {
      return { error: "Email or password is incorrect. Check your details, or use Forgot password to reset it." };
    }
    return { error: "Account access is temporarily unavailable. Please try again later." };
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
    if (error.status === 429) return { error: "Too many sign-up attempts. Please wait and try again." };
    if (error.message.toLowerCase().includes("password")) return { error: "Choose a stronger password and try again." };
    return { error: "We could not create your account. Check the email address and try again. If you already registered, log in or use Forgot password." };
  }
  if (data.session) redirect(await landingAfterAuthentication(supabase, { intent: parsed.data.accountType }));
  return { message: parsed.data.accountType === "contributor" ? "Your account was created. Check your email to verify it; your contributor dashboard will open after verification." : "Your account was created. Check your email to verify it." };
}

export async function requestPasswordReset(_: FormState, formData: FormData): Promise<FormState> {
  if (!hasPublicSupabaseConfig()) return { error: "Password recovery is not available yet." };
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };
  const supabase = await createClient();
  const redirectTo = `${publicEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, "")}/auth/callback?next=/reset-password/update`;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) {
    if (error.status === 429) return { error: "Too many requests. Please wait a few minutes before trying again." };
    return { error: "We could not send the reset email right now. Please try again later." };
  }
  return { message: "If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder." };
}

export async function updatePassword(_: FormState, formData: FormData): Promise<FormState> {
  if (!hasPublicSupabaseConfig()) return { error: "Password recovery is not available yet." };
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirmPassword") ?? "");
  if (password.length < 10 || password.length > 128) return { error: "Use a password between 10 and 128 characters." };
  if (password !== confirmation) return { error: "The passwords do not match." };
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "This reset link is invalid or has expired. Request a new password reset email." };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: "The password could not be updated. Request a new reset link and try again." };
  redirect("/login?password=updated");
}

export async function saveAccountSettings(_: FormState, formData: FormData): Promise<FormState> {
  if (!hasPublicSupabaseConfig()) return { error: "Account settings are not available yet." };
  const displayName = String(formData.get("displayName") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");
  if (displayName.length < 2 || displayName.length > 80) return { error: "Display name must be between 2 and 80 characters." };
  if (password && (password.length < 10 || password.length > 128)) return { error: "A new password must be between 10 and 128 characters." };
  if (password && password !== confirmPassword) return { error: "The new passwords do not match." };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: "Please log in again to update your settings." };
  const { error } = await supabase.auth.updateUser({
    data: { ...auth.user.user_metadata, display_name: displayName },
    ...(password ? { password } : {}),
  });
  if (error) return { error: "Your settings could not be saved. Please try again." };
  return { message: "Your account settings have been saved." };
}

/** Role escalation goes through a SECURITY DEFINER SQL function, never a client-side insert. */
export async function becomeContributor(): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("become_contributor");
  if (error) throw new Error("Could not start contributor onboarding.");
  redirect("/contributor");
}
