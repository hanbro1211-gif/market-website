import { z } from "zod";

/** Provider-neutral webhook events. Each provider adapter maps its own payloads onto these. */
export const providerEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("payment.succeeded"), id: z.string().min(1).max(200), purchaseId: z.string().uuid(), providerRef: z.string().min(1).max(200),
    amountMinor: z.number().int().min(0), currency: z.string().length(3).toUpperCase() }),
  z.object({ type: z.literal("payment.failed"), id: z.string().min(1).max(200), purchaseId: z.string().uuid() }),
  z.object({ type: z.literal("refund.succeeded"), id: z.string().min(1).max(200), purchaseId: z.string().uuid(), amountMinor: z.number().int().min(0) }),
  z.object({ type: z.literal("subscription.period_started"), id: z.string().min(1).max(200), userId: z.string().uuid(), planCode: z.string().min(1).max(60),
    subscriptionRef: z.string().min(1).max(200), periodStart: z.string().datetime(), periodEnd: z.string().datetime() }),
  z.object({ type: z.literal("subscription.canceled"), id: z.string().min(1).max(200), subscriptionRef: z.string().min(1).max(200), immediate: z.boolean() }),
]);
export type ProviderEvent = z.infer<typeof providerEventSchema>;
export const providerEventsSchema = z.array(providerEventSchema).min(1).max(50);
