import { NextResponse, type NextRequest } from "next/server";
import { getPaymentProvider } from "@/lib/payments/provider";
import type { ProviderEvent } from "@/lib/payments/events";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendPurchaseReceipt } from "@/lib/email";

export const dynamic = "force-dynamic";

type Db = ReturnType<typeof createAdminClient>;

async function apply(db: Db, provider: string, e: ProviderEvent) {
  switch (e.type) {
    case "payment.succeeded": {
      const { error } = await db.rpc("mark_purchase_paid", {
        p_purchase: e.purchaseId, p_provider: provider, p_provider_ref: e.providerRef, p_event_id: e.id, p_amount: e.amountMinor, p_currency: e.currency,
      });
      if (error) throw error;
      return;
    }
    case "payment.failed": {
      const { error } = await db.from("purchases").update({ status: "failed" }).eq("id", e.purchaseId).eq("status", "pending");
      if (error) throw error;
      return;
    }
    case "refund.succeeded": {
      const { error } = await db.rpc("finalize_refund", { p_purchase: e.purchaseId, p_provider: provider, p_event_id: e.id, p_amount: e.amountMinor });
      if (error) throw error;
      return;
    }
    case "subscription.period_started": {
      const { error } = await db.rpc("apply_subscription_event", {
        p_user: e.userId, p_plan: e.planCode, p_provider: provider, p_sub_ref: e.subscriptionRef, p_start: e.periodStart, p_end: e.periodEnd,
      });
      if (error) throw error;
      return;
    }
    case "subscription.canceled": {
      const { error } = await db.rpc("cancel_subscription_event", { p_provider: provider, p_sub_ref: e.subscriptionRef, p_immediate: e.immediate });
      if (error) throw error;
      return;
    }
  }
}

export async function POST(request: NextRequest) {
  const provider = getPaymentProvider();
  if (!provider) return NextResponse.json({ error: "Payments are not configured" }, { status: 503 });

  const raw = await request.text();
  if (raw.length > 1_000_000) return NextResponse.json({ error: "Payload too large" }, { status: 413 });

  let events: ProviderEvent[];
  try {
    events = provider.verifyAndParseWebhook(raw, request.headers); // signature checked here; nothing is trusted before this
  } catch {
    return NextResponse.json({ error: "Invalid webhook" }, { status: 400 });
  }

  const db = createAdminClient();
  for (const e of events) {
    const ins = await db.from("webhook_events").insert({ provider: provider.id, event_id: e.id, event_type: e.type });
    if (ins.error) {
      if (ins.error.code === "23505") continue; // already processed: idempotent
      return NextResponse.json({ error: "Storage error" }, { status: 500 });
    }
    try {
      await apply(db, provider.id, e);
      if (e.type === "payment.succeeded") await sendPurchaseReceipt(e.purchaseId);
    } catch {
      // Allow the provider's retry to reprocess this event.
      await db.from("webhook_events").delete().eq("provider", provider.id).eq("event_id", e.id);
      return NextResponse.json({ error: "Processing failed" }, { status: 500 });
    }
  }
  return NextResponse.json({ received: true });
}
