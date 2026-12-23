import { ContributorShell } from "@/components/contributor/shell";
import { ProfileForm } from "@/components/contributor/profile-form";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Contributor profile" };

export default async function SettingsPage() {
  const { user } = await requireRole(["contributor"]);
  const supabase = await createClient();
  const { data: p } = await supabase.from("contributor_profiles").select("bio, country_code, portfolio_url, terms_accepted_at").eq("user_id", user.id).maybeSingle();
  return (
    <ContributorShell>
      <h1 className="mb-6 text-2xl font-semibold">Profile settings</h1>
      <ProfileForm bio={p?.bio ?? ""} country={p?.country_code ?? ""} portfolio={p?.portfolio_url ?? ""} termsAccepted={Boolean(p?.terms_accepted_at)} />
    </ContributorShell>
  );
}
