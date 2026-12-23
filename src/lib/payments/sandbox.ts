import "server-only";
import { providerEventsSchema } from "./events";
import { verifySignature } from "./signature";
import type { PaymentProvider } from "./provider";

/**
 * DEVELOPMENT/PREVIEW ONLY. Nothing here moves real money. It lets you exercise the real webhook path
 * (signed event -> verification -> idempotent SQL fulfilment) without a payment provider account.
 * Never enabled when VERCEL_ENV=production, nor on a production NODE_ENV outside a Vercel preview.
 */
export function sandboxEnabled(): boolean {
  const e = process.env;
  if (e.PAYMENTS_PROVIDER !== "sandbox" || !e.SANDBOX_WEBHOOK_SECRET) return false;
  if (e.VERCEL_ENV === "production") return false;
  return e.NODE_ENV !== "production" || e.VERCEL_ENV === "preview";
}

const site = () => process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export function createSandboxProvider(): PaymentProvider {
  return {
    id: "sandbox",
    async createCheckout(i) {
      return { url: `${site()}/checkout/sandbox/${i.purchaseId}`, providerRef: `sandbox_${i.purchaseId}` };
    },
    async createSubscriptionCheckout(i) {
      return { url: `${site()}/checkout/sandbox-subscription?plan=${encodeURIComponent(i.planCode)}` };
    },
    async cancelSubscription() { /* local state is updated by the caller; nothing to call */ },
    async refund() { return { settledImmediately: true }; },
    verifyAndParseWebhook(rawBody, headers) {
      if (!verifySignature(process.env.SANDBOX_WEBHOOK_SECRET!, rawBody, headers.get("x-mf-signature"))) throw new Error("Invalid signature");
      const parsed = providerEventsSchema.parse(JSON.parse(rawBody));
      return parsed;
    },
  };
}
