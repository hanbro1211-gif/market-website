import Link from "next/link";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Asset moderation" };
export default async function ModerationPage({searchParams}: {searchParams: Promise<{page?: string}>}) {
  await requireRole(["admin", "moderator"]);
  const {page} = await searchParams;
  const n = Math.min(10000, Math.max(1, Math.floor(Number(page) || 1)));
  const db = await createClient();
  const {data,error,count} = await db.from("assets").select("id,media_type,original_filename,submitted_at,asset_metadata(title)", {count:"exact"}).eq("status","in_review").order("submitted_at").order("id").range((n-1)*24,n*24-1);
  return <main className="mx-auto max-w-5xl px-4 py-10">
    <Link className="text-sm text-accent" href="/admin">← Admin overview</Link>
    <h1 className="mt-4 text-2xl font-semibold">Asset moderation</h1>
    {error ? <p role="alert" className="mt-4 text-red-700">The review queue is temporarily unavailable.</p> : <>
      <p className="my-4 text-sm text-navy-500">{count ?? 0} awaiting review</p>
      <ul className="divide-y divide-line rounded-md border border-line">{(data ?? []).map(a => {
        const meta=Array.isArray(a.asset_metadata)?a.asset_metadata[0]:a.asset_metadata;
        return <li key={a.id}><Link href={`/admin/moderation/${a.id}`} className="flex items-center justify-between gap-4 p-4 hover:bg-gray-50"><div><p className="font-medium">{meta?.title ?? a.original_filename}</p><p className="text-sm text-navy-500">{a.media_type} · {a.submitted_at ? new Date(a.submitted_at).toLocaleString("en") : "Submission date unavailable"}</p></div><span className="text-accent text-sm">Review →</span></Link></li>;
      })}</ul>
      <div className="mt-4 flex gap-4 text-sm text-accent">{n>1&&<Link href={`?page=${n-1}`}>Previous</Link>}{n*24<(count??0)&&<Link href={`?page=${n+1}`}>Next</Link>}</div>
    </>}
  </main>;
}
