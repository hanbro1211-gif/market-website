import "server-only";
import { createSandboxProvider, sandboxEnabled } from "./sandbox";
import type { ProviderEvent } from "./events";

/**
 * Payment-provider abstraction. The marketplace only talks to this interface; adding a real provider means
 * implementing it and returning it from getPaymentProvider(). No real provider is implemented yet:
 * provider choice depends on the operating company's country and on contributor payout coverage, which must be verified first.
 */
export interface PaymentProvider {
  readonly id: string;
  createCheckout(i: { purchaseId: string; buyerEmail: string; description: string; amountMinor: number; currency: string; successUrl: string; cancelUrl: string }): Promise<{ url: string; providerRef: string }>;
  createSubscriptionCheckout(i: { userId: string; email: string; planCode: string; providerPriceRef: string | null; successUrl: string; cancelUrl: string }): Promise<{ url: string }>;
  cancelSubscription(subscriptionRef: string, atPeriodEnd: boolean): Promise<void>;
  /** settledImmediately=false means a refund.succeeded webhook will confirm it later. */
  refund(i: { providerRef: string; amountMinor: number }): Promise<{ settledImmediately: boolean }>;
  /** Must verify the signature and throw if invalid. */
  verifyAndParseWebhook(rawBody: string, headers: Headers): ProviderEvent[];
}

export function getPaymentProvider(): PaymentProvider | null {
  if (sandboxEnabled()) return createSandboxProvider();
  return null; // add real providers here
}

export function paymentsConfigured() { return getPaymentProvider() !== null; }
export function isSandbox() { return getPaymentProvider()?.id === "sandbox"; }
