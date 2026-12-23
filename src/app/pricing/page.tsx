import { Button } from "@/components/ui/button";
import { Flash } from "@/components/flash";
import { InfoPage } from "@/components/layout/info-page";
import { startSubscription } from "@/app/commerce-actions";
import { formatMoney } from "@/lib/payments/money";
import { paymentsConfigured } from "@/lib/payments/provider";
import { getCurrency, isConfigured } from "@/lib/marketplace/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Pricing" };

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  let plans: { code: string; name: string; billing_interval: string; price_minor: number; credits_per_period: number }[] = [];
  let prices: { media_type: string; amount_minor: number; license_types: { name: string; sort_order: number } | { name: string; sort_order: number }[] }[] = [];
  if (isConfigured()) {
    const supabase = await createClient();
    plans = ((await supabase.from("plans").select("code, name, billing_interval, price_minor, credits_per_period").order("sort_order")).data ?? []) as typeof plans;
    prices = ((await supabase.from("license_prices").select("media_type, amount_minor, license_types(name, sort_order)")).data ?? []) as unknown as typeof prices;
  }
  const canBuy = paymentsConfigured();
  const cur = await getCurrency();
  const rows = prices.map((p) => ({ ...p, lt: Array.isArray(p.license_types) ? p.license_types[0]! : p.license_types }))
    .sort((a, b) => a.lt.sort_order - b.lt.sort_order || a.media_type.localeCompare(b.media_type));

  return (
    <InfoPage title="Pricing">
      <Flash error={error} />
      <h2 className="text-lg font-semibold text-navy-950">Pay per licence</h2>
      {rows.length ? (
        <table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-navy-500"><th className="py-2">Licence</th><th>Media</th><th className="text-right">Price</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={`${r.lt.name}-${r.media_type}`} className="border-b border-line"><td className="py-2">{r.lt.name}</td><td className="capitalize">{r.media_type}</td><td className="text-right">{formatMoney(r.amount_minor, cur)}</td></tr>)}</tbody></table>
      ) : <p>Prices have not been published yet.</p>}

      <h2 className="mt-8 text-lg font-semibold text-navy-950">Subscriptions</h2>
      {plans.length ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {plans.map((p) => (
            <li key={p.code} className="rounded-md border border-line p-4">
              <p className="font-medium text-navy-950">{p.name}</p>
              <p className="text-2xl font-semibold text-navy-950">{formatMoney(p.price_minor, cur)}<span className="text-sm font-normal text-navy-500"> / {p.billing_interval}</span></p>
              <p className="mt-1 text-xs">{p.credits_per_period} download credits per {p.billing_interval}</p>
              {canBuy ? <form action={startSubscription.bind(null, p.code)} className="mt-3"><Button size="sm" type="submit">Subscribe</Button></form>
                : <p className="mt-3 text-xs">Subscribing is not available yet.</p>}
            </li>
          ))}
        </ul>
      ) : <p>No subscription plans are available yet.</p>}
      <p className="text-xs">Licence terms are drafts pending legal review. Credits do not expire in this version.</p>
    </InfoPage>
  );
}
