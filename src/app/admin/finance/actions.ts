"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPaymentProvider } from "@/lib/payments/provider";

const uuid = z.string().uuid();
const done = (msg: string): never => redirect(`/admin/finance?notice=${encodeURIComponent(msg)}`);
const fail = (msg: string): never => redirect(`/admin/finance?error=${encodeURIComponent(msg)}`);
const note = (fd: FormData) => String(fd.get("note") ?? "").slice(0, 500);
const clean = (m?: string) => m?.match(/^admin: (.+)$/)?.[1] ?? "Action failed.";

/** Every action re-checks the admin role here (the service-role client below bypasses RLS) and again inside SQL. */
async function admin() {
  await requireRole(["admin"]);
  return createClient();
}

export async function reviewPayout(id: string, approve: boolean, fd: FormData): Promise<void> {
  const supabase = await admin();
  const { error } = await supabase.rpc("admin_review_payout", { p_payout: uuid.parse(id), p_approve: approve, p_note: note(fd) });
  if (error) return fail(clean(error.message));
  revalidatePath("/admin/finance");
  done(approve ? "Payout approved." : "Payout rejected.");
}

export async function finishPayout(id: string, paid: boolean, fd: FormData): Promise<void> {
  const supabase = await admin();
  const { error } = await supabase.rpc("admin_finish_payout", { p_payout: uuid.parse(id), p_paid: paid, p_ref: String(fd.get("ref") ?? ""), p_reason: note(fd) });
  if (error) return fail(clean(error.message));
  revalidatePath("/admin/finance");
  done(paid ? "Payout marked as paid." : "Payout marked as failed; funds returned to the contributor's balance.");
}

async function processRefund(refundId: string): Promise<string> {
  const db = createAdminClient();
  const { data: r } = await db.from("refunds").select("purchase_id, status").eq("id", refundId).single();
  if (!r || r.status !== "approved") return fail("Refund is not approved.");
  const { data: p } = await db.from("purchases").select("id, method, provider, provider_ref, total_minor").eq("id", r.purchase_id).single();
  if (p!.method === "credits") {
    await db.rpc("finalize_refund", { p_purchase: p!.id, p_provider: "credits", p_event_id: `credits-refund-${refundId}`, p_amount: 0 });
    return "Refund processed: credits returned and licence revoked.";
  }
  const provider = getPaymentProvider();
  if (!provider || provider.id !== p!.provider) return fail("The payment provider is not available to issue the refund. Retry later.");
  try {
    const res = await provider.refund({ providerRef: p!.provider_ref as string, amountMinor: p!.total_minor as number });
    if (res.settledImmediately) {
      await db.rpc("finalize_refund", { p_purchase: p!.id, p_provider: provider.id, p_event_id: `refund-${refundId}`, p_amount: p!.total_minor });
      return "Refund processed.";
    }
  } catch { return fail("The provider rejected the refund request."); }
  return "Refund requested from the provider; it completes when the provider confirms.";
}

export async function decideRefund(id: string, approve: boolean, fd: FormData): Promise<void> {
  const supabase = await admin();
  const refundId = uuid.parse(id);
  const { error } = await supabase.rpc("admin_decide_refund", { p_refund: refundId, p_approve: approve, p_note: note(fd) });
  if (error) return fail(clean(error.message));
  revalidatePath("/admin/finance");
  if (!approve) return done("Refund rejected.");
  done(await processRefund(refundId));
}

export async function retryRefund(id: string, _fd: FormData): Promise<void> {
  await admin();
  const msg = await processRefund(uuid.parse(id));
  revalidatePath("/admin/finance");
  done(msg);
}

export async function setContributorVerification(userId: string, status: "verified" | "rejected", _fd: FormData): Promise<void> {
  const supabase = await admin();
  const { error } = await supabase.rpc("admin_set_contributor_verification", { p_user: uuid.parse(userId), p_status: status });
  if (error) return fail(clean(error.message));
  revalidatePath("/admin/finance");
  done(`Contributor ${status}.`);
}

export async function setPayoutProfileStatus(userId: string, status: "verified" | "restricted", _fd: FormData): Promise<void> {
  const supabase = await admin();
  const { error } = await supabase.rpc("admin_set_payout_profile_status", { p_user: uuid.parse(userId), p_status: status });
  if (error) return fail(clean(error.message));
  revalidatePath("/admin/finance");
  done(`Payout details ${status}.`);
}
