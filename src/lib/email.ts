import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Transactional email through Resend's HTTP API. Does nothing until RESEND_API_KEY and EMAIL_FROM
 * (an address on a verified domain) are set. Never throws: a failed email must not undo a review or a payment.
 */
async function send(to: string, subject: string, text: string) {
  const key = process.env.RESEND_API_KEY, from = process.env.EMAIL_FROM;
  if (!key || !from) return;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ from, to, subject, text }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) console.error("email: provider returned", res.status);
  } catch (e) {
    console.error("email: send failed", e instanceof Error ? e.name : "unknown");
  }
}

const site = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");

async function sendToUser(userId: string, subject: string, text: string) {
  const { data } = await createAdminClient().auth.admin.getUserById(userId);
  if (data.user?.email) await send(data.user.email, subject, text);
}

async function safely(run: () => Promise<void>) {
  if (!process.env.RESEND_API_KEY) return;
  try { await run(); } catch { console.error("email: notification skipped"); }
}

export function notifyReviewDecision(assetId: string) {
  return safely(async () => {
    const { data: a } = await createAdminClient().from("assets").select("contributor_id, status").eq("id", assetId).single();
    if (!a || (a.status !== "approved" && a.status !== "rejected")) return;
    await sendToUser(a.contributor_id, `MediaFlicker: your upload was ${a.status}`,
      `Your upload was ${a.status}. See the details and any reviewer feedback:\n${site()}/contributor/assets/${assetId}`);
  });
}

export function notifyAdminOfSubmission(assetId: string) {
  return safely(async () => {
    const to = process.env.ADMIN_ALERT_EMAIL;
    if (to) await send(to, "MediaFlicker: an upload is waiting for review", `${site()}/admin/moderation/${assetId}`);
  });
}

export function sendPurchaseReceipt(purchaseId: string) {
  return safely(async () => {
    const { data: p } = await createAdminClient().from("purchases").select("buyer_id, status, total_minor, currency").eq("id", purchaseId).single();
    if (!p || p.status !== "paid") return;
    await sendToUser(p.buyer_id, "Your MediaFlicker receipt",
      `Payment received: ${p.currency} ${(p.total_minor / 100).toFixed(2)}\nOrder: ${purchaseId}\nYour licences and downloads:\n${site()}/buyer/purchases`);
  });
}
