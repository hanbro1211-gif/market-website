import Link from "next/link";
import { becomeContributor } from "@/app/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { ContributorShell } from "@/components/contributor/shell";
import { StatusBadge } from "@/components/contributor/status-badge";
import { canAccess } from "@/lib/auth/roles-shared";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata = { title: "Contributor dashboard" };

export default async function ContributorPage() {
  const { roles, user } = await requireRole(["buyer", "contributor", "moderator", "admin"]);
  if (!canAccess(roles, ["contributor"])) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <h1 className="text-2xl font-semibold">Become a contributor</h1>
        <p className="mt-2 text-sm text-navy-500">Create a contributor profile, accept the contributor terms, then upload your work for review.</p>
        <form action={becomeContributor} className="mt-6"><Button type="submit">Start onboarding</Button></form>
      </div>
    );
  }

  const supabase = await createClient();
  const [{ data: profile }, { data: counts }, compliance, payout] = await Promise.all([
    supabase.from("contributor_profiles").select("verification_status, terms_accepted_at, country_code").eq("user_id", user.id).maybeSingle(),
    supabase.rpc("contributor_asset_counts"),
    supabase.from("contributor_compliance").select("identity_status,tax_status").eq("contributor_id",user.id).maybeSingle(),
    supabase.from("contributor_payout_profiles").select("status").eq("contributor_id",user.id).maybeSingle(),
  ]);
  const byStatus = new Map(((counts ?? []) as { status: string; n: number }[]).map((c) => [c.status, c.n]));
  const termsDone = Boolean(profile?.terms_accepted_at);

  return (
    <ContributorShell>
      <h1 className="text-2xl font-semibold">Contributor dashboard</h1>

      <section aria-labelledby="onb" className="mt-6 rounded-md border border-line p-5">
        <h2 id="onb" className="font-medium">Onboarding</h2>
        <ul className="mt-3 space-y-2 text-sm">
          <li>{termsDone ? "✓" : "○"} Contributor terms accepted {!termsDone && <Link className="ml-2 text-accent" href="/contributor/settings">Complete profile →</Link>}</li>
          <li>Identity: {compliance.error ? "Unavailable" : compliance.data?.identity_status ?? "Not submitted"} <Link className="text-accent" href="/contributor/verification">Manage verification →</Link></li>
          <li>Tax: {compliance.error ? "Unavailable" : compliance.data?.tax_status ?? "Not submitted"}</li>
          <li>Payout details: {payout.error ? "Unavailable" : payout.data?.status ?? "Not submitted"} · <Link className="text-accent" href="/contributor/payouts">Payout details and withdrawal history →</Link></li>
        </ul>
      </section>

      <section aria-labelledby="assets" className="mt-8">
        <h2 id="assets" className="mb-3 font-medium">Your assets</h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(["uploading", "in_review", "approved", "rejected"] as const).map((s) => (
            <div key={s} className="rounded-md border border-line p-4"><dt><StatusBadge value={s} /></dt><dd className="mt-2 text-2xl font-semibold">{byStatus.get(s) ?? 0}</dd></div>
          ))}
        </dl>
        <div className="mt-6 flex gap-3">
          <Link href="/contributor/upload" className={cn(buttonVariants())}>Upload files</Link>
          <Link href="/contributor/assets" className={cn(buttonVariants({ variant: "outline" }))}>Manage assets</Link>
        </div>
        <p className="mt-6 text-sm text-navy-500">Track your <Link className="text-accent" href="/contributor/earnings">royalty levels, licence sales and earnings →</Link></p>
      </section>
    </ContributorShell>
  );
}

