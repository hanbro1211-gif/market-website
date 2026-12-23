import { describe, expect, it } from "vitest";
import { formatMoney, splitShare, toMinor } from "../src/lib/payments/money";
import { signPayload, verifySignature } from "../src/lib/payments/signature";
import { providerEventsSchema } from "../src/lib/payments/events";

describe("money", () => {
  it("parses user amounts strictly", () => {
    expect(toMinor("12")).toBe(1200);
    expect(toMinor("12.5")).toBe(1250);
    expect(toMinor("0.07")).toBe(7);
    for (const bad of ["", "-1", "1e3", "12.345", "abc", "1,000", "99999999"]) expect(toMinor(bad)).toBeNull();
  });
  it("splits revenue without losing a cent", () => {
    for (const net of [1, 99, 2900, 7777, 19900]) {
      const s = splitShare(net, 6000);
      expect(s.contributor + s.platform).toBe(net);
      expect(s.contributor).toBe(Math.floor(net * 0.6));
    }
  });
  it("formats", () => expect(formatMoney(2900, "USD")).toBe("$29.00"));
});

describe("webhook signatures", () => {
  const secret = "test-secret";
  const body = '{"a":1}';
  it("accepts a valid, fresh signature", () => expect(verifySignature(secret, body, signPayload(secret, body))).toBe(true));
  it("rejects tampering, wrong secret, missing header and replays", () => {
    expect(verifySignature(secret, '{"a":2}', signPayload(secret, body))).toBe(false);
    expect(verifySignature("other", body, signPayload(secret, body))).toBe(false);
    expect(verifySignature(secret, body, null)).toBe(false);
    expect(verifySignature(secret, body, signPayload(secret, body, 1_000))).toBe(false);
    expect(verifySignature(secret, body, "t=abc,v1=zz")).toBe(false);
  });
});

describe("provider events", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  it("accepts well-formed events", () => {
    expect(providerEventsSchema.safeParse([{ type: "payment.succeeded", id: "e1", purchaseId: id, providerRef: "r", amountMinor: 100, currency: "usd" }]).success).toBe(true);
  });
  it("rejects unknown types and negative amounts", () => {
    expect(providerEventsSchema.safeParse([{ type: "weird", id: "e" }]).success).toBe(false);
    expect(providerEventsSchema.safeParse([{ type: "payment.succeeded", id: "e1", purchaseId: id, providerRef: "r", amountMinor: -5, currency: "USD" }]).success).toBe(false);
  });
});
