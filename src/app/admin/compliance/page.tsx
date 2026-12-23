import Link from "next/link";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { Flash } from "@/components/flash";
import { Button } from "@/components/ui/button";
import { reviewCompliance } from "./actions";
export const metadata={title:"Contributor compliance"};
export default async function CompliancePage({searchParams}:{searchParams:Promise<{notice?:string;error?:string;page?:string}>}){
  await requireRole(["admin"]);
  const {notice,error,page}=await searchParams;
  const n=Math.min(10000,Math.max(1,Math.floor(Number(page)||1)));
  const db=await createClient();
  const r=await db.from("contributor_compliance").select("contributor_id,tax_country,entity_type,identity_status,tax_status,identity_feedback,tax_feedback,submitted_at",{count:"exact"}).order("submitted_at",{ascending:false}).order("contributor_id").range((n-1)*20,n*20-1);
  return <main className="mx-auto max-w-5xl px-4 py-10">
    <Link href="/admin" className="text-sm text-accent">← Admin overview</Link><h1 className="my-4 text-2xl font-semibold">Identity and tax verification</h1>
    <Flash error={error} notice={notice}/>
    <p className="mb-6 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm">No automated provider is configured. Verify only after completing the required checks with an approved external service or compliant process. Use an opaque case reference, never an ID number or tax identifier. This workflow does not calculate withholding or file taxes.</p>
    {r.error?<p role="alert">Verification queue unavailable.</p>:<>
      <p className="mb-3 text-sm text-navy-500">{r.count??0} requests</p>
      <div className="space-y-4">{(r.data??[]).map(c=><section key={c.contributor_id} className="rounded-md border border-line p-4">
        <p className="font-medium break-all">Contributor {c.contributor_id}</p><p className="mt-1 text-sm">{c.tax_country} · {c.entity_type} · submitted {new Date(c.submitted_at).toLocaleDateString("en")}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">{(["identity","tax"] as const).map(kind=><form key={kind} className="space-y-3 rounded-md border border-line p-3">
          <h2 className="font-medium capitalize">{kind}: {kind==="identity"?c.identity_status:c.tax_status}</h2>
          <label className="block text-sm">External case reference<input name="reference" maxLength={120} className="mt-1 block w-full rounded border border-line p-2"/></label>
          <label className="block text-sm">Feedback (required for rejection)<textarea name="note" maxLength={500} className="mt-1 block w-full rounded border border-line p-2"/></label>
          <div className="flex gap-2"><Button size="sm" formAction={reviewCompliance.bind(null,c.contributor_id,kind,"verified")}>Confirm verified</Button><Button size="sm" variant="outline" formAction={reviewCompliance.bind(null,c.contributor_id,kind,"rejected")}>Reject</Button></div>
        </form>)}</div>
      </section>)}</div>
      <div className="mt-4 flex gap-4 text-accent text-sm">{n>1&&<Link href={`?page=${n-1}`}>Previous</Link>}{n*20<(r.count??0)&&<Link href={`?page=${n+1}`}>Next</Link>}</div>
    </>}
  </main>;
}
