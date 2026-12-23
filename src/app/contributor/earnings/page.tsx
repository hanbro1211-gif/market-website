import { royaltyThresholds, royaltyRates, royaltyLevel, tierLabel, type RoyaltyGroup } from "@/lib/payments/royalties";
import { ContributorShell } from "@/components/contributor/shell";
import { requireRole } from "@/lib/auth/roles";
import { formatMoney } from "@/lib/payments/money";
import { getCurrency } from "@/lib/marketplace/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Earnings" };

export default async function EarningsPage() {
  await requireRole(["contributor"]);
  const supabase = await createClient();
  const [cur, bal, sales, monthly, perf, progress] = await Promise.all([
    getCurrency(),
    supabase.rpc("contributor_balance"),
    supabase.rpc("contributor_royalty_sales"),
    supabase.rpc("contributor_monthly_revenue"),
    supabase.rpc("contributor_asset_performance"),
    supabase.rpc("contributor_royalty_progress"),
  ]);
  const b = ((bal.data ?? []) as { available: number; pending: number; lifetime_earned: number; paid_out: number }[])[0] ?? { available: 0, pending: 0, lifetime_earned: 0, paid_out: 0 };
  const salesRows = (sales.data ?? []) as { item_id: string; title: string; license_name: string; share_minor: number; sold_at: string; refunded: boolean; share_bps: number | null }[];
  const monthRows = (monthly.data ?? []) as { month: string; sales: number; earned_minor: number }[];
  const perfRows = (perf.data ?? []) as { asset_id: string; title: string; licenses_sold: number; earned_minor: number }[];
  const cards: [string, number][] = [["Available", b.available], ["Pending", b.pending], ["Total earned", b.lifetime_earned], ["Paid out", b.paid_out]];

  return (
    <ContributorShell>
      <h1 className="mb-6 text-2xl font-semibold">Earnings</h1>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cards.map(([k, v]) => <div key={k} className="rounded-md border border-line p-4"><dt className="text-xs text-navy-500">{k}</dt><dd className="mt-1 text-2xl font-semibold">{bal.error ? "Unavailable" : formatMoney(v, cur)}</dd></div>)}
      </dl>
      <p className="mt-2 text-xs text-navy-500">Earnings stay pending during the refund hold period, then become available for withdrawal. Asset views are not tracked.</p>

      <h2 className="mb-3 mt-8 font-semibold">Annual royalty levels</h2>
      <p className="mb-4 text-sm text-navy-500">Images, illustrations and vectors share one count; video licences count separately. Rates apply to the net licence amount. A licence earns the rate for its ordinal number in the current UTC calendar year. Refunded licences are excluded; previous earnings are not repriced. Counts reset on January 1.</p>
      {progress.error ? <p role="alert" className="rounded-md border border-line p-4 text-sm">Royalty progress is unavailable. Database update required.</p> : <div className="grid gap-4 md:grid-cols-2">{(["image","video"] as RoyaltyGroup[]).map(group=>{
        const item=(progress.data??[]).find((p:{asset_group:string})=>p.asset_group===group);
        if (!item) return null;
        const count=Number(item.license_count);
        const level=royaltyLevel(group,count+1);
        const max=royaltyThresholds[group][level-1]!;
        const remaining=Number.isFinite(max)?max+1-count:0;
        return <section key={group} className="rounded-lg border border-line p-4">
          <h3 className="font-semibold capitalize">{group} royalties · {item.calendar_year}</h3>
          <p className="mt-3 text-2xl font-semibold">{Number(item.next_rate_bps)/100}% <span className="text-sm font-normal text-navy-500">on your next licence</span></p>
          <p className="mt-1 text-sm">{count.toLocaleString("en-US")} licences · Level {level}</p>
          <p className="mb-3 text-xs text-navy-500">{remaining>0?remaining.toLocaleString("en-US")+" more licences to reach the next level":"Highest level reached"}</p>
          <table className="w-full text-sm"><thead><tr className="text-left text-xs text-navy-500"><th>Level</th><th>Annual licences</th><th className="text-right">You earn</th></tr></thead><tbody>{royaltyRates.map((rate,i)=><tr key={i} className={"border-t border-line "+(level===i+1?"bg-gray-100 font-semibold":"")}><td className="py-2">{i+1}</td><td>{tierLabel(group,i)}</td><td className="text-right">{rate}%</td></tr>)}</tbody></table>
        </section>
      })}</div>}
      <h2 className="mb-2 mt-8 font-medium">Monthly revenue (last 12 months)</h2>
      {monthly.error ? <p className="text-sm text-red-700">Monthly revenue unavailable.</p> : monthRows.length ? <table className="w-full max-w-lg text-sm"><tbody>{monthRows.map((m) => (
        <tr key={m.month} className="border-b border-line"><td className="py-2">{new Date(m.month).toLocaleDateString("en", { month: "long", year: "numeric" })}</td><td>{m.sales} sale{m.sales === 1 ? "" : "s"}</td><td className="text-right">{formatMoney(m.earned_minor, cur)}</td></tr>))}</tbody></table>
        : <p className="text-sm text-navy-500">No sales yet.</p>}

      <h2 className="mb-2 mt-8 font-medium">Asset performance</h2>
      {perf.error ? <p className="text-sm text-red-700">Asset performance unavailable.</p> : perfRows.length ? <table className="w-full text-sm"><tbody>{perfRows.map((a) => (
        <tr key={a.asset_id} className="border-b border-line"><td className="py-2">{a.title}</td><td>{a.licenses_sold} licence{a.licenses_sold === 1 ? "" : "s"}</td><td className="text-right">{formatMoney(a.earned_minor, cur)}</td></tr>))}</tbody></table>
        : <p className="text-sm text-navy-500">No licences sold yet.</p>}

      <h2 className="mb-2 mt-8 font-medium">Recent sales</h2>
      {sales.error ? <p className="text-sm text-red-700">Sales unavailable.</p> : salesRows.length ? <ul className="divide-y divide-line text-sm">{salesRows.map((s) => (
        <li key={s.item_id} className="flex justify-between py-2"><span>{s.title} · {s.license_name}{s.share_bps != null ? " · " + Number(s.share_bps)/100 + "%" : ""} · {new Date(s.sold_at).toLocaleDateString("en")}{s.refunded && <span className="ml-2 text-red-700">refunded</span>}</span><span>{formatMoney(s.share_minor, cur)}</span></li>))}</ul>
        : <p className="text-sm text-navy-500">No sales yet.</p>}
    </ContributorShell>
  );
}

