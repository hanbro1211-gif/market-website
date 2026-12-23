import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Flash } from "@/components/flash";
import { cancelSubscription } from "@/app/commerce-actions";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Subscription" };

export default async function SubscriptionPage({ searchParams }: { searchParams: Promise<{ error?: string; notice?: string }> }) {
  const { error, notice } = await searchParams;
  const supabase = await createClient();
  const [{ data: sub }, { data: credits }, { data: ledger }] = await Promise.all([
    supabase.from("subscriptions").select("status, current_period_end, cancel_at_period_end, plans(name, billing_interval)").in("status", ["active", "past_due"]).maybeSingle(),
    supabase.rpc("credit_balance"),
    supabase.from("credit_ledger").select("delta, reason, created_at").order("created_at", { ascending: false }).limit(20),
  ]);
  const plan = sub ? (Array.isArray(sub.plans) ? sub.plans[0] : sub.plans) : null;
  return (
    <div className="max-w-2xl">
      <h1 className="mb-6 text-2xl font-semibold">Subscription &amp; credits</h1>
      <Flash error={error} notice={notice} />
      <section className="rounded-md border border-line p-4 text-sm">
        {sub ? (
          <>
            <p className="font-medium">{plan?.name} <span className="font-normal capitalize text-navy-500">({sub.status.replace("_", " ")})</span></p>
            <p className="mt-1 text-navy-500">{sub.cancel_at_period_end ? "Ends" : "Renews"} on {new Date(sub.current_period_end as string).toLocaleDateString("en")}</p>
            {!sub.cancel_at_period_end && <form action={cancelSubscription} className="mt-3"><Button size="sm" variant="outline" type="submit">Cancel at period end</Button></form>}
          </>
        ) : <p>No active subscription. <Link className="text-accent" href="/pricing">See plans</Link></p>}
      </section>
      <p className="mt-6 text-lg font-semibold">{(credits as number | null) ?? 0} credits</p>
      <ul className="mt-2 divide-y divide-line text-sm">
        {(ledger ?? []).map((e, i) => <li key={i} className="flex justify-between py-2"><span className="capitalize">{(e.reason as string).replace("_", " ")}</span><span>{(e.delta as number) > 0 ? "+" : ""}{e.delta as number}</span></li>)}
      </ul>
    </div>
  );
}
