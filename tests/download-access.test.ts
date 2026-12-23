import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "../src/app/api/download/[licenseId]/route";

const state = vi.hoisted(() => ({
  user: "buyer", sandbox: true, licence: {} as Record<string, unknown>, item: {} as Record<string, unknown>,
  purchase: {} as Record<string, unknown>, original: {} as Record<string, unknown>, upload: {} as Record<string, unknown>,
  asset: {} as Record<string, unknown>, charge: {} as Record<string, unknown>, sign: vi.fn(async () => "https://storage.example/signed"),
}));
function chain(data: unknown, count = 0) {
  const q = { select: () => q, eq: () => q, gte: () => q, limit: () => q, maybeSingle: async () => ({ data, error: null }),
    insert: async () => ({ error: null }), then: (resolve: (value: unknown) => void) => resolve({ data, count, error: null }) };
  return q;
}
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({
  auth: { getUser: async () => ({ data: { user: state.user ? { id: state.user } : null } }) },
  from: () => chain(state.licence),
}) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({
  from: (table: string) => chain(({ purchase_items: state.item, purchases: state.purchase, payment_transactions: state.charge,
    asset_originals: state.original, assets: state.asset, asset_uploads: state.upload } as Record<string, unknown>)[table]),
}) }));
vi.mock("@/lib/storage/s3", () => ({ storageConfigured: () => true, BUCKETS: { originals: "private-originals" }, signedGetUrl: state.sign }));
vi.mock("@/lib/payments/sandbox", () => ({ sandboxEnabled: () => state.sandbox }));
vi.mock("@/lib/payments/provider", () => ({ getPaymentProvider: () => state.sandbox ? { id: "sandbox" } : null }));
const id = "cd5fe7af-4581-460c-a289-1a757f25e810";
const key = `originals/contributor/${id}/original.jpg`;
const request = () => GET(new NextRequest(`https://example.test/api/download/${id}`), { params: Promise.resolve({ licenseId: id }) });
beforeEach(() => {
  state.user = "buyer"; state.sandbox = true; state.sign.mockClear();
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-only";
  state.licence = { id, buyer_id: "buyer", asset_id: id, purchase_item_id: "item", license_type_id: 1, status: "active" };
  state.item = { purchase_id: "purchase", asset_id: id, license_type_id: 1, credits_spent: 0 };
  state.purchase = { id: "purchase", buyer_id: "buyer", status: "paid", paid_at: "2026-12-01", method: "provider", provider: "sandbox", total_minor: 100, currency: "USD" };
  state.charge = { id: 1 };
  state.original = { storage_key: key, sha256: "a".repeat(64) };
  state.asset = { original_filename: "a.jpg", contributor_id: "contributor", processing_status: "succeeded" };
  state.upload = { storage_key: key, status: "uploaded", scan_status: "clean" };
});
describe("private original authorization", () => {
  it("redirects only an authenticated, paid sandbox licensee to a short-lived original", async () => {
    expect((await request()).status).toBe(302);
    expect(state.sign).toHaveBeenCalledWith("private-originals", key, 120, "a.jpg");
  });
  it("rejects an unpaid purchase, even if a licence exists", async () => {
    state.purchase.status = "pending";
    expect((await request()).status).toBe(404);
    expect(state.sign).not.toHaveBeenCalled();
  });
  it("rejects another buyer or a revoked licence", async () => {
    state.user = "intruder";
    expect((await request()).status).toBe(404);
    state.user = "buyer"; state.licence.status = "revoked";
    expect((await request()).status).toBe(404);
    expect(state.sign).not.toHaveBeenCalled();
  });
  it("rejects sandbox licences outside sandbox mode", async () => {
    state.sandbox = false;
    expect((await request()).status).toBe(404);
    expect(state.sign).not.toHaveBeenCalled();
  });
  it("rejects an unscanned original", async () => {
    state.upload.scan_status = "not_configured";
    expect((await request()).status).toBe(404);
    expect(state.sign).not.toHaveBeenCalled();
  });
});
