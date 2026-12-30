import { Button } from "@/components/ui/button";
import { Flash } from "@/components/flash";
import { requireRole } from "@/lib/auth/roles";
import { getCurrency } from "@/lib/marketplace/queries";
import { createClient } from "@/lib/supabase/server";
import { savePrice } from "./actions";

export const metadata = { title: "Pricing" };
const MEDIA = ["image", "video", "vector", "illustration"] as const;

export default async function AdminPricingPage({ searchParams }: { searchParams: Promise<{ error?: string; notice?: string }> }) {
  await requireRole(["admin"]);
  const { error, notice } = await searchParams;
  const supabase = await createClient();
  const [currency, types, prices] = await Promise.all([
    getCurrency(),
    supabase.from("license_types").select("id, name").eq("purchasable", true).order("sort_order"),
    supabase.from("license_prices").select("license_type_id, media_type, amount_minor, active"),
  ]);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="mb-2 text-2xl font-semibold">Licence prices ({currency})</h1>
      <p className="mb-6 text-sm text-navy-500">A licence is offered only when it has an active price. Editorial applies only to assets marked editorial.</p>
      <Flash error={error} notice={notice} />
      {(types.data ?? []).map((t) => (
        <section key={t.id} className="mb-8">
          <h2 className="mb-2 font-medium">{t.name}</h2>
          {MEDIA.map((media) => {
            const p = (prices.data ?? []).find((x) => x.license_type_id === t.id && x.media_type === media);
            return (
              <form key={`${media}-${p?.amount_minor}-${p?.active}`} action={savePrice} className="mb-2 flex flex-wrap items-center gap-3 text-sm">
                <input type="hidden" name="license" value={t.id} />
                <input type="hidden" name="media" value={media} />
                <span className="w-28 capitalize">{media}</span>
                <input name="amount" inputMode="decimal" required defaultValue={p ? (p.amount_minor / 100).toFixed(2) : ""} aria-label={`${t.name} ${media} price`} className="h-8 w-28 rounded-md border border-line px-2" />
                <label className="flex items-center gap-1"><input type="checkbox" name="active" defaultChecked={p?.active ?? true} />Active</label>
                <Button type="submit">Save</Button>
              </form>
            );
          })}
        </section>
      ))}
    </div>
  );
}
