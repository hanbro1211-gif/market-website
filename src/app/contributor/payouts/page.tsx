import Link from "next/link";
import { ContributorShell } from "@/components/contributor/shell";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Flash } from "@/components/flash";
import { cancelPayout, requestPayout, savePayoutProfile } from "@/app/commerce-actions";
import { requireRole } from "@/lib/auth/roles";
import { formatMoney } from "@/lib/payments/money";
import { getCurrency } from "@/lib/marketplace/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Payouts" };

export default async function PayoutsPage({ searchParams }: { searchParams: Promise<{ error?: string; notice?: string }> }) {
  const { user } = await requireRole(["contributor"]);
  const { error, notice } = await searchParams;
  const supabase = await createClient();
  const [cur, bal, { data: profile }, { data: cp }, { data: payouts }, compliance] = await Promise.all([
    getCurrency(),
    supabase.rpc("contributor_balance"),
    supabase.from("contributor_payout_profiles").select("provider_account_ref, status").eq("contributor_id", user.id).maybeSingle(),
    supabase.from("contributor_profiles").select("verification_status").eq("user_id", user.id).maybeSingle(),
    supabase.from("contributor_payouts").select("id, amount_minor, status, requested_at, failure_reason, review_note").eq("contributor_id", user.id).order("requested_at", { ascending: false }).limit(50),
    supabase.from("contributor_compliance").select("identity_status,tax_status").eq("contributor_id", user.id).maybeSingle(),
  ]);
  const available = Number(((bal.data ?? []) as { available: number }[])[0]?.available ?? 0);
  const verified = cp?.verification_status === "verified" && compliance.data?.identity_status === "verified";
  const taxVerified = compliance.data?.tax_status === "verified";
  const payoutVerified = profile?.status === "verified";

  return (
    <ContributorShell>
      <h1 className="mb-6 text-2xl font-semibold">Payouts</h1>
      <Flash error={error} notice={notice} />
      <p className="mb-6 text-lg">Available to withdraw: <strong>{bal.error ? "Unavailable" : formatMoney(available, cur)}</strong></p>

      <section className="mb-8 max-w-xl rounded-md border border-line p-4 text-sm">
        <h2 className="font-medium">Requirements</h2>
        <ul className="mt-2 space-y-1">
          <li>{verified ? "✓" : "○"} Identity verified by our team {verified ? "" : `(status: ${cp?.verification_status ?? "unverified"})`}</li>
          <li>{taxVerified ? "✓" : "○"} Tax verification {compliance.error ? "unavailable" : compliance.data?.tax_status ?? "not submitted"} <Link className="text-accent" href="/contributor/verification">Manage identity and tax →</Link></li>
          <li>{payoutVerified ? "✓" : "○"} Payout details verified {profile ? `(status: ${profile.status})` : "(not added)"}</li>
        </ul>
        <form action={savePayoutProfile} className="mt-4 space-y-3">
          <Field id="ref" label="Payout destination" defaultValue={profile?.provider_account_ref ?? ""} maxLength={200} required />
          <p className="text-xs text-navy-500">Enter the account identifier your payout provider or bank requires. Never enter passwords or card numbers. Saving resets verification.</p>
          <Button type="submit" variant="outline" size="sm">Save payout details</Button>
        </form>
      </section>

      {verified && taxVerified && payoutVerified && !bal.error && (
        <form action={requestPayout} className="mb-8 flex max-w-sm items-end gap-2">
          <div className="flex-1"><Field id="amount" label={`Amount (${cur})`} inputMode="decimal" placeholder="0.00" required /></div>
          <Button type="submit">Request withdrawal</Button>
        </form>
      )}

      <h2 className="mb-2 font-medium">Withdrawal history</h2>
      {(payouts ?? []).length === 0 ? <p className="text-sm text-navy-500">No withdrawals yet.</p> : (
        <ul className="divide-y divide-line text-sm">
          {(payouts ?? []).map((p) => (
            <li key={p.id as string} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span>{formatMoney(p.amount_minor as number, cur)} · {new Date(p.requested_at as string).toLocaleDateString("en")}{p.review_note ? ` · ${p.review_note}` : ""}{p.failure_reason ? ` · ${p.failure_reason}` : ""}</span>
              <span className="flex items-center gap-3"><span className="rounded bg-gray-100 px-2 py-0.5 text-xs capitalize">{p.status as string}</span>
                {p.status === "requested" && <form action={cancelPayout.bind(null, p.id as string)}><button className="text-xs text-red-600">Cancel</button></form>}</span>
            </li>
          ))}
        </ul>
      )}
    </ContributorShell>
  );
}

