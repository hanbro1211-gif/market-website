import { ContributorShell } from "@/components/contributor/shell";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Flash } from "@/components/flash";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { submitCompliance } from "./actions";
export const metadata={title:"Identity and tax verification"};
export default async function VerificationPage({searchParams}:{searchParams:Promise<{notice?:string;error?:string}>}){
  const {user}=await requireRole(["contributor"]);
  const {notice,error}=await searchParams;
  const db=await createClient();
  const r=await db.from("contributor_compliance").select("tax_country,entity_type,identity_status,tax_status,identity_feedback,tax_feedback,submitted_at").eq("contributor_id",user.id).maybeSingle();
  const c=r.data;
  return <ContributorShell>
    <h1 className="mb-4 text-2xl font-semibold">Identity and tax verification</h1>
    <Flash error={error} notice={notice}/>
    {r.error?<p role="alert">Verification is temporarily unavailable.</p>:<>
      <div className="mb-6 grid max-w-2xl gap-4 sm:grid-cols-2">
        <section className="rounded-md border border-line p-4"><h2 className="text-sm text-navy-500">Identity (KYC)</h2><p className="mt-2 text-xl font-medium capitalize">{c?.identity_status??"Not submitted"}</p>{c?.identity_feedback&&<p className="mt-2 text-sm">{c.identity_feedback}</p>}</section>
        <section className="rounded-md border border-line p-4"><h2 className="text-sm text-navy-500">Tax verification</h2><p className="mt-2 text-xl font-medium capitalize">{c?.tax_status??"Not submitted"}</p>{c?.tax_feedback&&<p className="mt-2 text-sm">{c.tax_feedback}</p>}</section>
      </div>
      <p className="mb-4 max-w-2xl text-sm text-navy-500">Both checks and verified payout details are required before withdrawals. Automated verification is not connected. Our team must complete identity and tax checks through an approved external process. Do not submit passport images, national ID numbers, tax IDs, bank credentials or other sensitive documents here.</p>
      <form action={submitCompliance} className="max-w-md space-y-4 rounded-md border border-line p-4">
        <Field id="country" label="Tax residence (two-letter country code)" placeholder="e.g. PK" defaultValue={c?.tax_country??""} maxLength={2} minLength={2} required/>
        <label className="block text-sm font-medium">Account type<select name="entity" className="mt-1 w-full rounded-md border border-line p-2" defaultValue={c?.entity_type??"individual"}><option value="individual">Individual</option><option value="business">Business</option></select></label>
        {c&&<p className="text-xs text-navy-500">Resubmitting resets both verification checks.</p>}
        <label className="flex gap-2 text-sm"><input type="checkbox" required/>I confirm these details are accurate.</label>
        <Button type="submit">{c?"Update verification request":"Request verification"}</Button>
      </form>
    </>}
  </ContributorShell>;
}
