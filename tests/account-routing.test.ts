import { describe, expect, it } from "vitest";
import { defaultDashboard, safeNext, signupIntent } from "../src/lib/auth/account-routing";
import { signupSchema } from "../src/lib/auth/schemas";

describe("buyer/contributor routing", () => {
  it("preserves the seller's signup selection", () => {
    expect(signupIntent("1")).toBe("contributor");
    expect(signupIntent(undefined)).toBe("buyer");
    expect(signupSchema.parse({ email: "a@b.co", password: "test-password", displayName: "Seller", accountType: "contributor" }).accountType).toBe("contributor");
    expect(signupSchema.safeParse({ email: "a@b.co", password: "test-password", displayName: "Seller", accountType: "admin" }).success).toBe(false);
  });
  it("routes returning contributors to the seller dashboard, buyers to buyer dashboard", () => {
    expect(defaultDashboard(["buyer","contributor"])).toBe("/contributor");
    expect(defaultDashboard(["buyer"], "contributor")).toBe("/contributor");
    expect(defaultDashboard(["buyer"])).toBe("/buyer");
  });
  it("preserves internal return links and rejects external redirects", () => {
    expect(safeNext("/buyer/downloads")).toBe("/buyer/downloads");
    expect(safeNext("/contributor/upload")).toBe("/contributor/upload");
    expect(safeNext("//attacker.example")).toBeNull();
    expect(safeNext("/\\attacker.example")).toBeNull();
    expect(safeNext("https://attacker.example")).toBeNull();
  });
});

import { vi } from "vitest";
import { landingAfterAuthentication } from "../src/lib/auth/finish-login";
vi.mock("server-only", () => ({}));

function authClient(intent: string, roles: string[], enrollError: boolean = false) {
  const rpc = vi.fn(async () => ({ error: enrollError ? new Error("unavailable") : null }));
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: "user-id", user_metadata: { account_intent: intent } } } }) },
    from: () => ({ select: () => ({ eq: async () => ({ data: roles.map(role => ({ role })) }) }) }),
    rpc,
  };
  return { client: client as unknown as Parameters<typeof landingAfterAuthentication>[0], rpc };
}
describe("authentication completion", () => {
  it("enrolls a confirmed seller through the existing self-service RPC", async () => {
    const { client, rpc } = authClient("contributor", ["buyer"]);
    expect(await landingAfterAuthentication(client)).toBe("/contributor");
    expect(rpc).toHaveBeenCalledWith("become_contributor");
  });
  it("does not enroll a regular buyer or promote untrusted role metadata", async () => {
    const { client, rpc } = authClient("admin", ["buyer"]);
    expect(await landingAfterAuthentication(client)).toBe("/buyer");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("allows the contributor to retry onboarding if enrollment fails", async () => {
    const { client } = authClient("contributor", ["buyer"], true);
    expect(await landingAfterAuthentication(client)).toBe("/contributor");
  });
});
