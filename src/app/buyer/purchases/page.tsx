import { Button } from "@/components/ui/button";
import { Flash } from "@/components/flash";
import { requestRefund } from "@/app/commerce-actions";
import { formatMoney } from "@/lib/payments/money";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Purchases" };

type Row = { id: string; status: string; method: string; currency: string; total_minor: number; created_at: string; paid_at: string | null;
  purchase_items: { asset_id: string; license_types: { name: string } | { name: string }[] | null; assets: { asset_metadata: { title: string } | { title: string }[] | null } | null }[] };
const one = <T,>(v: T | T[] | null | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

export default async function PurchasesPage({ searchParams }: { searchParams: Promise<{ error?: string; notice?: string }> }) {
  const { error, notice } = await searchParams;
  const supabase = await createClient();
  const [{ data }, { data: refunds }] = await Promise.all([
    supabase.from("purchases").select("id, status, method, currency, total_minor, created_at, paid_at, purchase_items(asset_id, license_types(name), assets(asset_metadata(title)))").order("created_at", { ascending: false }).limit(100),
    supabase.from("refunds").select("purchase_id, status"),
  ]);
  const refundByPurchase = new Map((refunds ?? []).map((r) => [r.purchase_id as string, r.status as string]));
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div>
      <h1 className="mb-6 text-2xl font-semibold">Purchases</h1>
      <Flash error={error} notice={notice} />
      {rows.length === 0 ? <p className="rounded-md border border-dashed border-line p-10 text-center text-sm text-navy-500">No purchases yet.</p> : (
        <ul className="divide-y divide-line rounded-md border border-line">
          {rows.map((p) => (
            <li key={p.id} className="space-y-2 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-navy-500">{new Date(p.created_at).toLocaleDateString("en")} · {p.method === "credits" ? "Credits" : formatMoney(p.total_minor, p.currency)}</span>
                <span className="rounded bg-gray-100 px-2 py-0.5 text-xs capitalize">{p.status.replace("_", " ")}</span>
              </div>
              <ul>{p.purchase_items.map((it, i) => <li key={i}>{one(one(it.assets)?.asset_metadata)?.title ?? "Asset"} — {one(it.license_types)?.name}</li>)}</ul>
              {p.status === "needs_review" && <p className="text-xs text-amber-800">This payment needs a manual check by our team. You will not be charged twice.</p>}
              {p.status === "paid" && !refundByPurchase.has(p.id) && (
                <form action={requestRefund.bind(null, p.id)} className="flex gap-2">
                  <label className="sr-only" htmlFor={`r-${p.id}`}>Refund reason</label>
                  <input id={`r-${p.id}`} name="reason" placeholder="Reason for refund request" minLength={3} maxLength={1000} required className="h-9 flex-1 rounded-md border border-line px-2 text-xs" />
                  <Button size="sm" variant="outline" type="submit">Request refund</Button>
                </form>
              )}
              {refundByPurchase.has(p.id) && <p className="text-xs text-navy-500">Refund {refundByPurchase.get(p.id)}.</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
