"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPaymentProvider } from "@/lib/payments/provider";
import { toMinor } from "@/lib/payments/money";

const uuid = z.string().uuid();
const licenseCode = z.string().regex(/^[a-z_]{2,30}$/);
const site = () => process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

function friendly(message?: string, fallback = "Something went wrong. Please try again.") {
  const m = message?.match(/^(?:checkout|refund|payout|admin): (.+)$/);
  return m ? m[1]! : fallback;
}
const back = (path: string, error: string): never => redirect(`${path}${path.includes("?") ? "&" : "?"}error=${encodeURIComponent(error)}`);

async function authed() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

/* ---------- licence purchase ---------- */
export async function startCheckout(assetId: string, fd: FormData): Promise<void> {
  const asset = uuid.parse(assetId);
  const license = licenseCode.safeParse(fd.get("license"));
  const idem = z.string().min(8).max(100).safeParse(fd.get("idem"));
  const back_ = `/asset/${asset}`;
  if (!license.success || !idem.success) return back(back_, "Invalid request.");

  const provider = getPaymentProvider();
  if (!provider) return back(back_, "Card payments are not available yet.");
  const { supabase, user } = await authed();

  const code = String(fd.get("code") ?? "").trim().slice(0, 40);
  const { data, error } = await supabase.rpc("create_checkout", { p_asset: asset, p_license: license.data, p_code: code || null, p_idem: idem.data });
  const row = (data as { o_purchase: string; o_total: number }[] | null)?.[0];
  if (error || !row) return back(back_, friendly(error?.message, "Could not start checkout."));

  let url: string;
  try {
    const { data: meta } = await supabase.from("asset_metadata").select("title").eq("asset_id", asset).maybeSingle();
    const { data: p } = await supabase.from("purchases").select("currency").eq("id", row.o_purchase).single();
    const session = await provider.createCheckout({
      purchaseId: row.o_purchase, buyerEmail: user.email ?? "", description: `${license.data} licence: ${meta?.title ?? "asset"}`,
      amountMinor: row.o_total, currency: (p?.currency as string) ?? "USD",
      successUrl: `${site()}/checkout/success?purchase=${row.o_purchase}`, cancelUrl: `${site()}/checkout/cancel?purchase=${row.o_purchase}`,
    });
    url = session.url;
  } catch {
    await createAdminClient().from("purchases").update({ status: "canceled" }).eq("id", row.o_purchase).eq("status", "pending");
    return back(back_, "The payment provider is unavailable. Please try again later.");
  }
  redirect(url);
}

export async function redeemWithCredits(assetId: string, fd: FormData): Promise<void> {
  const asset = uuid.parse(assetId);
  const license = licenseCode.safeParse(fd.get("license"));
  const idem = z.string().min(8).max(100).safeParse(fd.get("idem"));
  if (!license.success || !idem.success) return back(`/asset/${asset}`, "Invalid request.");
  const { supabase } = await authed();
  const { error } = await supabase.rpc("redeem_credits", { p_asset: asset, p_license: license.data, p_idem: idem.data });
  if (error) return back(`/asset/${asset}`, friendly(error.message, "Could not redeem credits."));
  revalidatePath("/buyer/downloads");
  redirect("/buyer/downloads?new=1");
}

export async function requestRefund(purchaseId: string, fd: FormData): Promise<void> {
  const id = uuid.parse(purchaseId);
  const reason = z.string().trim().min(3).max(1000).safeParse(fd.get("reason"));
  if (!reason.success) return back("/buyer/purchases", "Please explain why you are requesting a refund.");
  const { supabase } = await authed();
  const { error } = await supabase.rpc("request_refund", { p_purchase: id, p_reason: reason.data });
  if (error) return back("/buyer/purchases", friendly(error.message, "Could not request a refund."));
  revalidatePath("/buyer/purchases");
  redirect("/buyer/purchases?notice=Refund%20requested");
}

/* ---------- subscriptions ---------- */
export async function startSubscription(planCode: string, _fd: FormData): Promise<void> {
  const code = z.string().regex(/^[a-z0-9_-]{1,60}$/).parse(planCode);
  const provider = getPaymentProvider();
  if (!provider) return back("/pricing", "Subscriptions are not available yet.");
  const { supabase, user } = await authed();
  const { data: plan } = await supabase.from("plans").select("code, provider_price_ref").eq("code", code).eq("active", true).maybeSingle();
  if (!plan) return back("/pricing", "That plan is not available.");
  const { data: live } = await supabase.from("subscriptions").select("id").in("status", ["active", "past_due"]).maybeSingle();
  if (live) return back("/buyer/subscription", "You already have an active subscription.");
  let url: string;
  try {
    ({ url } = await provider.createSubscriptionCheckout({
      userId: user.id, email: user.email ?? "", planCode: code, providerPriceRef: (plan.provider_price_ref as string | null) ?? null,
      successUrl: `${site()}/buyer/subscription`, cancelUrl: `${site()}/pricing`,
    }));
  } catch { return back("/pricing", "The payment provider is unavailable. Please try again later."); }
  redirect(url);
}

export async function cancelSubscription(_fd: FormData): Promise<void> {
  const { supabase } = await authed();
  const { data: sub } = await supabase.from("subscriptions").select("id, provider, provider_subscription_id, status").in("status", ["active", "past_due"]).maybeSingle();
  const provider = getPaymentProvider();
  if (!sub || !provider || provider.id !== sub.provider) return back("/buyer/subscription", "Could not cancel right now.");
  try { await provider.cancelSubscription(sub.provider_subscription_id as string, true); }
  catch { return back("/buyer/subscription", "The payment provider is unavailable. Please try again later."); }
  await createAdminClient().from("subscriptions").update({ cancel_at_period_end: true }).eq("id", sub.id);
  revalidatePath("/buyer/subscription");
  redirect("/buyer/subscription?notice=Subscription%20will%20end%20at%20the%20end%20of%20the%20period");
}

/* ---------- sandbox only: sends a SIGNED event through the real webhook route ---------- */
async function postSandboxEvent(events: unknown[]) {
  const { signPayload } = await import("@/lib/payments/signature");
  const { sandboxEnabled } = await import("@/lib/payments/sandbox");
  if (!sandboxEnabled()) throw new Error("Sandbox payments are disabled");
  const body = JSON.stringify(events);
  const res = await fetch(`${site()}/api/webhooks/payments`, {
    method: "POST", headers: { "content-type": "application/json", "x-mf-signature": signPayload(process.env.SANDBOX_WEBHOOK_SECRET!, body) }, body,
  });
  if (!res.ok) throw new Error(`Webhook returned ${res.status}`);
}

export async function completeSandboxPayment(purchaseId: string, _fd: FormData): Promise<void> {
  const id = uuid.parse(purchaseId);
  const { supabase } = await authed();
  const { data: p } = await supabase.from("purchases").select("id, total_minor, currency, status").eq("id", id).maybeSingle(); // RLS: own purchases only
  if (!p || p.status !== "pending") return back("/buyer/purchases", "Purchase is not payable.");
  try {
    await postSandboxEvent([{ type: "payment.succeeded", id: `sandbox_evt_${id}`, purchaseId: id, providerRef: `sandbox_${id}`, amountMinor: p.total_minor, currency: p.currency }]);
  } catch { return back("/buyer/purchases", "Sandbox payment failed."); }
  redirect(`/checkout/success?purchase=${id}`);
}

export async function completeSandboxSubscription(planCode: string, _fd: FormData): Promise<void> {
  const code = z.string().regex(/^[a-z0-9_-]{1,60}$/).parse(planCode);
  const { user } = await authed();
  const start = new Date();
  const end = new Date(start.getTime() + 30 * 86400_000);
  try {
    await postSandboxEvent([{ type: "subscription.period_started", id: `sandbox_sub_${user.id}_${start.getTime()}`, userId: user.id, planCode: code,
      subscriptionRef: `sandbox_sub_${user.id}`, periodStart: start.toISOString(), periodEnd: end.toISOString() }]);
  } catch { return back("/buyer/subscription", "Sandbox subscription failed."); }
  redirect("/buyer/subscription");
}

/* ---------- contributor money ---------- */
export async function savePayoutProfile(fd: FormData): Promise<void> {
  const { supabase, user } = await authed();
  const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
  if (!roles?.some((r) => r.role === "contributor")) redirect("/");
  const ref = z.string().trim().min(3).max(200).safeParse(fd.get("ref"));
  if (!ref.success) return back("/contributor/payouts", "Enter your payout destination (3-200 characters).");
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return back("/contributor/payouts", "Payout details cannot be saved yet. Please contact support.");
  // Changing details resets verification: staff must re-verify before the next payout.
  const { error: saveError } = await createAdminClient().from("contributor_payout_profiles").upsert(
    { contributor_id: user.id, provider: "manual", provider_account_ref: ref.data, status: "pending", updated_at: new Date().toISOString() }, { onConflict: "contributor_id" });
  if (saveError) return back("/contributor/payouts", "Could not save payout details.");
  revalidatePath("/contributor/payouts");
  redirect("/contributor/payouts?notice=Saved.%20Staff%20will%20verify%20your%20details.");
}

export async function requestPayout(fd: FormData): Promise<void> {
  const minor = toMinor(String(fd.get("amount") ?? ""));
  if (minor === null || minor <= 0) return back("/contributor/payouts", "Enter a valid amount, e.g. 125.50");
  const { supabase } = await authed();
  const { error } = await supabase.rpc("request_payout", { p_amount: minor });
  if (error) return back("/contributor/payouts", friendly(error.message, "Could not request a payout."));
  revalidatePath("/contributor/payouts");
  redirect("/contributor/payouts?notice=Withdrawal%20requested");
}

export async function cancelPayout(payoutId: string, _fd: FormData): Promise<void> {
  const { supabase } = await authed();
  const { error } = await supabase.rpc("cancel_payout", { p_payout: uuid.parse(payoutId) });
  if (error) return back("/contributor/payouts", friendly(error.message));
  revalidatePath("/contributor/payouts");
  redirect("/contributor/payouts?notice=Request%20canceled");
}

