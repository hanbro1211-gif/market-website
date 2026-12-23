import { Button } from "@/components/ui/button";
import { Flash } from "@/components/flash";
import { decideRefund, finishPayout, retryRefund, reviewPayout, setContributorVerification, setPayoutProfileStatus } from "./actions";
import { requireRole } from "@/lib/auth/roles";
import { formatMoney } from "@/lib/payments/money";
import { getCurrency } from "@/lib/marketplace/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Finance" };
const inp = "h-8 rounded-md border border-line px-2 text-xs";

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ error?: string; notice?: string }> }) {
  await requireRole(["admin"]);
  const { error, notice } = await searchParams;
  const supabase = await createClient();
  const [cur, sum, payouts, refunds, pendingContrib, pendingPayoutProfiles, review] = await Promise.all([
    getCurrency(),
    supabase.rpc("admin_finance_summary"),
    supabase.from("contributor_payouts").select("id, contributor_id, amount_minor, status, requested_at, profiles(display_name)").in("status", ["requested", "approved"]).order("requested_at"),
    supabase.from("refunds").select("id, purchase_id, reason, status, created_at, purchases(total_minor, currency, method)").in("status", ["requested", "approved"]).order("created_at"),
    supabase.from("contributor_profiles").select("user_id, verification_status, profiles(display_name)").in("verification_status", ["unverified", "pending"]).limit(50),
    supabase.from("contributor_payout_profiles").select("contributor_id, provider_account_ref, profiles(display_name)").eq("status", "pending").limit(50),
    supabase.from("purchases").select("id, total_minor, currency, created_at").eq("status", "needs_review").limit(50),
  ]);
  const s = ((sum.data ?? []) as Record<string, number>[])[0] ?? {};
  const one = <T,>(v: T | T[] | null | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
  const name = (v: unknown) => (one(v as { display_name: string } | { display_name: string }[] | null)?.display_name ?? "Unknown");
  const cards: [string, number][] = [["Gross sales", s.gross_minor ?? 0], ["Platform revenue", s.platform_minor ?? 0], ["Contributor earnings", s.contributor_minor ?? 0], ["Open payout requests", s.open_payout_minor ?? 0]];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="mb-6 text-2xl font-semibold">Finance</h1>
      <Flash error={error} notice={notice} />
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cards.map(([k, v]) => <div key={k} className="rounded-md border border-line p-4"><dt className="text-xs text-navy-500">{k}</dt><dd className="mt-1 text-xl font-semibold">{formatMoney(v, cur)}</dd></div>)}
      </dl>
      <p className="mt-2 text-xs text-navy-500">{s.refunds_open ?? 0} open refunds · {s.purchases_needing_review ?? 0} purchases needing review</p>

      <h2 className="mb-2 mt-8 font-medium">Payout requests</h2>
      {(payouts.data ?? []).length === 0 ? <p className="text-sm text-navy-500">None.</p> : (
        <ul className="divide-y divide-line rounded-md border border-line text-sm">
          {(payouts.data ?? []).map((p) => (
            <li key={p.id as string} className="flex flex-wrap items-center justify-between gap-3 p-3">
              <span>{name(p.profiles)} · {formatMoney(p.amount_minor as number, cur)} · <em>{p.status as string}</em></span>
              {p.status === "requested" ? (
                <form className="flex items-center gap-2"><input name="note" placeholder="Note (optional)" className={inp} />
                  <Button size="sm" formAction={reviewPayout.bind(null, p.id as string, true)}>Approve</Button>
                  <Button size="sm" variant="outline" formAction={reviewPayout.bind(null, p.id as string, false)}>Reject</Button></form>
              ) : (
                <form className="flex items-center gap-2"><input name="ref" placeholder="Payment reference" className={inp} /><input name="note" placeholder="Failure reason" className={inp} />
                  <Button size="sm" formAction={finishPayout.bind(null, p.id as string, true)}>Mark paid</Button>
                  <Button size="sm" variant="outline" formAction={finishPayout.bind(null, p.id as string, false)}>Mark failed</Button></form>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-xs text-navy-500">Payouts are executed outside the platform (no payout provider is connected). Pay the contributor first, then mark it paid with your reference.</p>

      <h2 className="mb-2 mt-8 font-medium">Refund requests</h2>
      {(refunds.data ?? []).length === 0 ? <p className="text-sm text-navy-500">None.</p> : (
        <ul className="divide-y divide-line rounded-md border border-line text-sm">
          {(refunds.data ?? []).map((r) => {
            const pu = one(r.purchases as { total_minor: number; currency: string; method: string } | { total_minor: number; currency: string; method: string }[] | null);
            return (
              <li key={r.id as string} className="space-y-2 p-3">
                <p>{pu?.method === "credits" ? "Credits purchase" : formatMoney(pu?.total_minor ?? 0, pu?.currency)} · <em>{r.status as string}</em> · “{r.reason as string}”</p>
                {r.status === "requested" ? (
                  <form className="flex items-center gap-2"><input name="note" placeholder="Decision note" className={inp} />
                    <Button size="sm" formAction={decideRefund.bind(null, r.id as string, true)}>Approve &amp; refund</Button>
                    <Button size="sm" variant="outline" formAction={decideRefund.bind(null, r.id as string, false)}>Reject</Button></form>
                ) : <form><Button size="sm" variant="outline" formAction={retryRefund.bind(null, r.id as string)}>Retry processing</Button></form>}
              </li>
            );
          })}
        </ul>
      )}

      <h2 className="mb-2 mt-8 font-medium">Contributor identity verification</h2>
      {(pendingContrib.data ?? []).length === 0 ? <p className="text-sm text-navy-500">None awaiting.</p> : (
        <ul className="divide-y divide-line rounded-md border border-line text-sm">
          {(pendingContrib.data ?? []).map((c) => (
            <li key={c.user_id as string} className="flex items-center justify-between p-3"><span>{name(c.profiles)} · {c.verification_status as string}</span>
              <form className="flex gap-2"><Button size="sm" formAction={setContributorVerification.bind(null, c.user_id as string, "verified")}>Verify</Button>
                <Button size="sm" variant="outline" formAction={setContributorVerification.bind(null, c.user_id as string, "rejected")}>Reject</Button></form></li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-xs text-navy-500">Verify only after checking identity documents through a process that meets your legal obligations; the platform does not collect them yet.</p>

      <h2 className="mb-2 mt-8 font-medium">Payout details awaiting verification</h2>
      {(pendingPayoutProfiles.data ?? []).length === 0 ? <p className="text-sm text-navy-500">None awaiting.</p> : (
        <ul className="divide-y divide-line rounded-md border border-line text-sm">
          {(pendingPayoutProfiles.data ?? []).map((c) => (
            <li key={c.contributor_id as string} className="flex items-center justify-between p-3"><span>{name(c.profiles)} · {c.provider_account_ref as string}</span>
              <form className="flex gap-2"><Button size="sm" formAction={setPayoutProfileStatus.bind(null, c.contributor_id as string, "verified")}>Verify</Button>
                <Button size="sm" variant="outline" formAction={setPayoutProfileStatus.bind(null, c.contributor_id as string, "restricted")}>Restrict</Button></form></li>
          ))}
        </ul>
      )}

      <h2 className="mb-2 mt-8 font-medium">Purchases needing review</h2>
      {(review.data ?? []).length === 0 ? <p className="text-sm text-navy-500">None.</p> : (
        <ul className="text-sm">{(review.data ?? []).map((p) => <li key={p.id as string} className="border-b border-line py-2 font-mono text-xs">{p.id as string} · {formatMoney(p.total_minor as number, p.currency as string)} · {new Date(p.created_at as string).toLocaleDateString("en")}</li>)}</ul>
      )}
      <p className="mt-1 text-xs text-navy-500">These are payments whose amount did not match the order, or duplicate payments for a licence already held. Resolve with the provider (usually a refund).</p>
    </div>
  );
}
