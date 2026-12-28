import Link from "next/link";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Asset moderation" };
export default async function ModerationPage({searchParams}: {searchParams: Promise<{page?: string}>}) {
  await requireRole(["admin", "moderator"]);
  const {page} = await searchParams;
  const n = Math.min(10000, Math.max(1, Math.floor(Number(page) || 1)));
  const db = await createClient();
  const [{data,error,count},{data:processing,error:processingError}] = await Promise.all([
    db.from("assets").select("id,media_type,original_filename,created_at,asset_metadata(title)", {count:"exact"}).eq("status","in_review").order("created_at").order("id").range((n-1)*24,n*24-1),
    db.from("assets").select("id,media_type,original_filename,created_at,processing_status,processing_error,asset_metadata(title),asset_uploads(scan_status,status)").eq("status","uploading").in("processing_status",["pending","blocked","running","failed"]).order("created_at").limit(100)
  ]);
  return <main className="mx-auto max-w-5xl px-4 py-10">
    <Link className="text-sm text-accent" href="/admin">← Admin overview</Link>
    <h1 className="mt-4 text-2xl font-semibold">Asset moderation</h1>
    <section className="mt-6">
      <h2 className="text-lg font-semibold">Awaiting processing</h2>
      <p className="my-2 text-sm text-navy-500">Private uploads are shown here while scanning and preview generation are pending. They cannot be approved or published until processing succeeds and the contributor submits them for review.</p>
      {processingError ? <p role="alert" className="text-red-700">Processing uploads are temporarily unavailable.</p> : (processing??[]).length===0 ? <p className="rounded-md border border-line p-4 text-sm">No uploads are waiting for processing.</p> : <ul className="divide-y divide-line rounded-md border border-line">{(processing??[]).map(a => {
        const meta=Array.isArray(a.asset_metadata)?a.asset_metadata[0]:a.asset_metadata;
        const upload=Array.isArray(a.asset_uploads)?a.asset_uploads[0]:a.asset_uploads;
        return <li key={a.id}><Link href={`/admin/moderation/${a.id}`} className="flex items-center justify-between gap-4 p-4 hover:bg-gray-50"><div><p className="font-medium">{meta?.title ?? a.original_filename}</p><p className="text-sm text-navy-500">{a.media_type} · Processing: {a.processing_status} · Scan: {upload?.scan_status??"unknown"}</p>{a.processing_error&&<p className="mt-1 text-sm text-red-700">{a.processing_error}</p>}</div><span className="text-accent text-sm">View status →</span></Link></li>;
      })}</ul>}
    </section>
    <section className="mt-10">
      <h2 className="text-lg font-semibold">Submitted for review</h2>
      {error ? <p role="alert" className="mt-4 text-red-700">The review queue is temporarily unavailable.</p> : <>
        <p className="my-4 text-sm text-navy-500">{count ?? 0} awaiting review</p>
        <ul className="divide-y divide-line rounded-md border border-line">{(data ?? []).map(a => {
          const meta=Array.isArray(a.asset_metadata)?a.asset_metadata[0]:a.asset_metadata;
          return <li key={a.id}><Link href={`/admin/moderation/${a.id}`} className="flex items-center justify-between gap-4 p-4 hover:bg-gray-50"><div><p className="font-medium">{meta?.title ?? a.original_filename}</p><p className="text-sm text-navy-500">{a.media_type} · {a.created_at ? new Date(a.created_at).toLocaleString("en") : "Submission date unavailable"}</p></div><span className="text-accent text-sm">Review →</span></Link></li>;
        })}</ul>
        <div className="mt-4 flex gap-4 text-sm text-accent">{n>1&&<Link href={`?page=${n-1}`}>Previous</Link>}{n*24<(count??0)&&<Link href={`?page=${n+1}`}>Next</Link>}</div>
      </>}
    </section>
  </main>;
}
